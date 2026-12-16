// Songablauf teilen: ein Song wird kompakt in einen Link gepackt (ohne Server, ohne Konto).
// Der Link hat die Form <App-Adresse>#sf-song=<Nutzlast>. Alles nach dem # bleibt im Browser und geht nie an einen Server.
// Nutzlast = "z" + base64url(deflate-raw(JSON)) oder, wenn das Gerät nicht komprimieren kann, "r" + base64url(JSON).
// Beim Empfang wird alles geprüft und bereinigt (Größe, Typen, Längen), bevor ein neuer Song daraus wird.
import { MAX_TITLE, newId, normalizeSongs, parseBpm, PART_TYPES } from "./songs.js";
import { normalizeSketch } from "./songSketch.js";

export const SHARE_PARAM = "sf-song";
export const SHARE_VERSION = 1;
export const SHARE_BASE = "https://spielfertig-trainer.vercel.app/";
export const MAX_SHARE_PARTS = 100; // mehr Teile als Songs je brauchen
export const MAX_LINK = 6000; // längere Links gehen in Messengern gern kaputt
export const MAX_PAYLOAD = 9000; // Zeichen der Nutzlast beim Empfang
export const MAX_JSON_BYTES = 60000; // nach dem Entpacken (Schutz vor „Zip-Bomben“)

const TYPE_IDS = PART_TYPES.map((p) => p.id);

export class ShareError extends Error {
  constructor(code) { super(code); this.name = "ShareError"; this.code = code; } // bad | big | newer | support
}

// ---- base64url ----
export function toB64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromB64url(str) {
  if (!/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) throw new ShareError("bad");
  const b64 = str.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

// ---- Komprimieren (wo das Gerät es kann) ----
async function readAll(stream, limit) {
  const reader = stream.getReader();
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) { reader.cancel().catch(() => {}); throw new ShareError("big"); }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

const canZip = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function" && typeof Blob === "function";
const zip = (bytes) => readAll(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw")), MAX_JSON_BYTES);
const unzip = (bytes) => readAll(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")), MAX_JSON_BYTES);

// ---- Song <-> kompaktes Array ----
// [Version, Titel, Interpret, [[Typ, Takte, Text, Drums, Name(nur „Eigener Teil“)], ...], BPM?]
// Das optionale 5. Element ist das Tempo (ganze Zahl 20–400) und fehlt, wenn keins eingetragen ist. Die Version bleibt 1:
// ältere Apps lesen nur die ersten vier Elemente und übersehen das Tempo einfach.
// opts.drums = false: Drum-Notizen nicht mitschicken. opts.sketches = true: Skizzen mitschicken.
// Die Skizze steht als 6. Eintrag der Zeile (Index 5); ist der Teil kein „Eigener Teil“, wird der Name (Index 4) als "" aufgefüllt.
// Ältere Apps lesen nur die ersten fünf Einträge und übersehen die Skizze einfach. Die Version bleibt 1.
export function packSong(song, opts = {}) {
  const withDrums = opts.drums !== false;
  const withSketches = opts.sketches === true;
  const parts = (song?.parts || []).map((p) => {
    const row = [p.type, p.bars, p.text || "", withDrums ? (p.drums || "") : ""];
    if (p.type === "custom") row.push(p.name || "");
    while (row.length > 2 && row[row.length - 1] === "") row.pop();
    const sk = withSketches ? normalizeSketch(p.sketch) : null;
    if (sk) {
      while (row.length < 5) row.push("");
      // Notensystem (optional): als 3. Wert [st, ts, f] – nur wenn an. Ältere Apps lesen nur r und s.
      // Notenköpfe (optional): als 4. Wert im 3. Eintrag. Ältere Apps lesen nur r und s.
      // Kopf: [Art, x, y, Einrast-Position (-1 = frei), Nummer]. Balken (optional, 5. Wert): Listen von Kopfnummern.
      const heads = Array.isArray(sk.n) && sk.n.length ? sk.n.map((h) => [h.t === "cymbal" ? 1 : 0, h.x, h.y, Number.isInteger(h.p) ? h.p : -1, h.i]) : null;
      if (sk.st === 1 || heads) {
        const extra = [sk.st === 1 ? 1 : 0, sk.ts || "", sk.f || 0];
        if (heads) extra.push(heads);
        if (heads && Array.isArray(sk.b) && sk.b.length) extra.push(sk.b);
        row.push([sk.r, sk.s, extra]);
      } else row.push([sk.r, sk.s]);
    }
    return row;
  });
  const out = [SHARE_VERSION, song?.title || "", song?.artist || "", parts];
  const bpm = parseBpm(song?.bpm);
  if (bpm !== null) out.push(bpm);
  return out;
}

// Tempo aus dem Link: nur echte ganze Zahlen (kein Text, keine Kommazahl) von 20 bis 400, sonst ignorieren.
export function shareBpm(raw) {
  return typeof raw === "number" ? parseBpm(raw) : null;
}

// Steuer- und Richtungszeichen raus (Zeilenumbruch bleibt erlaubt), Länge begrenzt später normalizeSongs.
const clean = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").normalize("NFC") : "");

// Prüft und bereinigt entpackte Daten. Wirft ShareError, gibt sonst einen frischen Song mit neuen IDs zurück.
export function unpackSong(data, now = Date.now()) {
  if (!Array.isArray(data) || data.length < 4) throw new ShareError("bad");
  const [v, title, artist, rows] = data;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new ShareError("bad");
  if (v > SHARE_VERSION) throw new ShareError("newer");
  if (!Array.isArray(rows) || rows.length === 0) throw new ShareError("bad");
  if (rows.length > MAX_SHARE_PARTS) throw new ShareError("big");
  const parts = [];
  for (const r of rows) {
    if (!Array.isArray(r)) throw new ShareError("bad");
    const [type, bars, text, drums, name, sketch] = r;
    // Skizze (neu, optional): [r, s]; Ungültiges wird verworfen, der Song bleibt gültig.
    const extra = Array.isArray(sketch) && Array.isArray(sketch[2]) ? sketch[2] : null;
    const heads = extra && Array.isArray(extra[3]) ? extra[3].map((h) => (Array.isArray(h) ? { t: h[0] === 1 ? "cymbal" : "drum", x: h[1], y: h[2], p: h[3] === -1 ? null : h[3], i: h[4] } : null)) : null;
    const beams = heads && Array.isArray(extra[4]) ? extra[4] : null;
    const sk = Array.isArray(sketch) ? normalizeSketch({ r: sketch[0], s: sketch[1], ...(extra ? { st: extra[0], ts: extra[1], f: extra[2] } : {}), ...(heads ? { n: heads } : {}), ...(beams ? { b: beams } : {}) }) : null;
    const known = TYPE_IDS.includes(type);
    parts.push({ type: known ? type : "custom", bars, text: clean(text), drums: clean(drums), name: known && type !== "custom" ? "" : clean(name), ...(sk ? { sketch: sk } : {}) });
  }
  const bpm = data.length > 4 ? shareBpm(data[4]) : null;
  const [song] = normalizeSongs({ songs: [{ title: clean(title), artist: clean(artist), bpm, parts }] }, now);
  if (!song || song.parts.length === 0) throw new ShareError("bad");
  // Frische IDs: nichts aus dem Link darf eine vorhandene ID treffen.
  return { ...song, id: newId(now), parts: song.parts.map((p) => ({ ...p, id: newId(now) })), created: now, updated: now };
}

// ---- Link bauen und lesen ----
export async function encodeSong(song, opts = {}) {
  const json = new TextEncoder().encode(JSON.stringify(packSong(song, opts)));
  if (json.length > MAX_JSON_BYTES) throw new ShareError("big");
  let payload = `r${toB64url(json)}`;
  if (canZip()) {
    try {
      const z = `z${toB64url(await zip(json))}`;
      if (z.length < payload.length) payload = z;
    } catch { /* ohne Komprimierung weiter */ }
  }
  if (payload.length > MAX_PAYLOAD) throw new ShareError("big");
  return payload;
}

export async function decodePayload(payload) {
  const p = String(payload || "");
  if (p.length < 2 || p.length > MAX_PAYLOAD) throw new ShareError(p.length > MAX_PAYLOAD ? "big" : "bad");
  const kind = p[0];
  if (kind !== "z" && kind !== "r") throw new ShareError("bad");
  let bytes = fromB64url(p.slice(1));
  if (kind === "z") {
    if (!canZip()) throw new ShareError("support");
    try { bytes = await unzip(bytes); } catch (e) { throw e instanceof ShareError ? e : new ShareError("bad"); }
  } else if (bytes.length > MAX_JSON_BYTES) throw new ShareError("big");
  let data;
  try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { throw new ShareError("bad"); }
  return unpackSong(data);
}

export function shareBase() {
  try {
    const { protocol, origin, pathname } = window.location;
    if (protocol === "http:" || protocol === "https:") return `${origin}${pathname === "/" ? "/" : pathname}`;
  } catch { /* kein Fenster */ }
  return SHARE_BASE;
}

export const buildShareLink = (payload, base = shareBase()) => `${base}#${SHARE_PARAM}=${payload}`;

// Zieht die Nutzlast aus einem ganzen Link, einem #-Teil oder der nackten Nutzlast (Einfügen in der App).
export function extractPayload(input) {
  const s = String(input ?? "").trim();
  if (!s || s.length > MAX_LINK * 2) return null;
  const m = new RegExp(`${SHARE_PARAM}=([A-Za-z0-9_-]+)`).exec(s);
  if (m) return m[1];
  return /^[zr][A-Za-z0-9_-]{3,}$/.test(s) ? s : null;
}

// ---- Eingang beim App-Start / bei Hash-Wechsel ----
let pending = null;

// Liest den Link aus der Adresszeile, merkt die Nutzlast und räumt den #-Teil weg (Neuladen fragt nicht nochmal).
export function captureShareLink(loc = window.location) {
  const raw = extractHashPayload(loc.hash);
  if (raw === null) return false;
  pending = raw;
  try { window.history.replaceState(window.history.state, "", loc.pathname + loc.search); } catch { /* ignore */ }
  return true;
}

function extractHashPayload(hash) {
  const m = new RegExp(`^#${SHARE_PARAM}=([A-Za-z0-9_-]*)`).exec(hash || "");
  return m ? m[1] : null;
}

export const hasPendingShare = () => pending !== null;
export function takePendingShare() { const p = pending; pending = null; return p; }

// ---- Namen und Import ----
// Gleicher Titel (ohne Groß/Klein) bekommt „ (2)“, „ (3)“ … - nie etwas überschreiben.
export function uniqueTitle(title, songs) {
  const base = String(title || "").trim();
  if (!base) return "";
  const taken = new Set(songs.map((s) => String(s.title || "").trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 1000; n += 1) {
    const suffix = ` (${n})`;
    const cand = base.slice(0, MAX_TITLE - suffix.length).trimEnd() + suffix;
    if (!taken.has(cand.toLowerCase())) return cand;
  }
  return base;
}

// Fügt den Song als NEUEN Eintrag an. Gibt { songs, song } zurück; die Liste davor bleibt unverändert.
export function importSong(songs, incoming, now = Date.now()) {
  const song = { ...incoming, id: newId(now), title: uniqueTitle(incoming.title, songs), created: now, updated: now };
  return { songs: [...songs, song], song };
}

// Text für das Teilen-Blatt.
export function shareMessage(song, lang = "de") {
  const name = String(song?.title || "").trim() || (lang === "en" ? "Untitled" : "Ohne Titel");
  return lang === "en" ? `Song structure “${name}” in Schlagfertig` : `Songablauf „${name}“ in Schlagfertig`;
}
