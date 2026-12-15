// Songablauf (Labs): Logik ohne DOM, damit node --test sie direkt laden kann.
// Ein Song = Titel, Interpret und eine Liste von Teilen (Intro, Strophe, ...) mit Taktzahl und zwei Notizfeldern.
// Gespeichert wird lokal auf dem Gerät (sf.v1.songs), wie das Journal - kein Server.

import { normalizeSketch } from "./songSketch.js";

export const SONGS_KEY = "songs";
export const DEFAULT_BARS = 8;
export const MAX_BARS = 999;
export const QUICK_BARS = [4, 8, 10, 16];
export const MAX_FIELD = 500;
export const MAX_TITLE = 80;
export const BPM_MIN = 20;
export const BPM_MAX = 400;

// Bausteine in der Reihenfolge der Leiste. label ist der deutsche Text (Schlüssel für t()).
export const PART_TYPES = [
  { id: "intro", label: "Intro" },
  { id: "verse", label: "Strophe" },
  { id: "pre", label: "Pre-Chorus" },
  { id: "chorus", label: "Refrain" },
  { id: "post", label: "Post-Chorus" },
  { id: "bridge", label: "C-Teil / Bridge" },
  { id: "inst", label: "Instrumental" },
  { id: "solo", label: "Solo" },
  { id: "break", label: "Break" },
  { id: "outro", label: "Outro" },
  { id: "custom", label: "Eigener Teil" },
];

export const partLabel = (type) => PART_TYPES.find((p) => p.id === type)?.label || "Eigener Teil";

let seq = 0;
export function newId(now = Date.now()) {
  seq += 1;
  return `${now.toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

// Taktzahl aus Eingabe: nur ganze Zahlen >= 1 (bis MAX_BARS). Alles andere: null.
export function parseBars(raw) {
  const s = String(raw ?? "").trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_BARS ? n : null;
}

// Tempo (BPM) eines Songs, optional. Nur ganze Zahlen von 20 bis 400; alles andere gilt als „nicht eingetragen“ (null).
// Zahlen als Zahl oder als Text aus dem Eingabefeld sind erlaubt („120“).
export function parseBpm(raw) {
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= BPM_MIN && raw <= BPM_MAX ? raw : null;
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= BPM_MIN && n <= BPM_MAX ? n : null;
}

export function clampBars(n) {
  const x = Math.round(Number(n));
  if (!Number.isFinite(x)) return DEFAULT_BARS;
  return Math.min(MAX_BARS, Math.max(1, x));
}

export function newPart(type = "custom", name = "", now = Date.now()) {
  const known = PART_TYPES.some((p) => p.id === type);
  return { id: newId(now), type: known ? type : "custom", name: known && type !== "custom" ? "" : text(name, 60), bars: DEFAULT_BARS, text: "", drums: "" };
}

export function newSong(now = Date.now()) {
  return { id: newId(now), title: "", artist: "", parts: [], created: now, updated: now };
}

function normPart(p, now) {
  if (!p || typeof p !== "object") return null;
  const type = PART_TYPES.some((x) => x.id === p.type) ? p.type : "custom";
  const out = {
    id: typeof p.id === "string" && p.id ? p.id : newId(now),
    type,
    name: type === "custom" ? text(p.name, 60) : "",
    bars: parseBars(p.bars) ?? DEFAULT_BARS,
    text: text(p.text, MAX_FIELD),
    drums: text(p.drums, MAX_FIELD),
  };
  // Skizze nur, wenn vorhanden und gültig – Teile ohne Skizze bleiben unverändert.
  const sketch = normalizeSketch(p.sketch);
  if (sketch) out.sketch = sketch;
  return out;
}

export function normalizeSongs(raw, now = Date.now()) {
  const list = Array.isArray(raw?.songs) ? raw.songs : [];
  const seen = new Set();
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== "object") continue;
    let id = typeof s.id === "string" && s.id ? s.id : newId(now);
    if (seen.has(id)) id = newId(now);
    seen.add(id);
    const parts = (Array.isArray(s.parts) ? s.parts : []).map((p) => normPart(p, now)).filter(Boolean);
    const entry = {
      id,
      title: text(s.title, MAX_TITLE),
      artist: text(s.artist, MAX_TITLE),
      parts,
      created: Number(s.created) || now,
      updated: Number(s.updated) || now,
    };
    // Tempo nur, wenn gültig eingetragen – alte gespeicherte Songs ohne Tempo bleiben unverändert.
    const bpm = parseBpm(s.bpm);
    if (bpm !== null) entry.bpm = bpm;
    out.push(entry);
  }
  return out;
}

const touch = (song, patch, now) => ({ ...song, ...patch, updated: now });

export function setField(song, field, value, now = Date.now()) {
  if (field === "title") return touch(song, { title: text(value, MAX_TITLE) }, now);
  if (field === "artist") return touch(song, { artist: text(value, MAX_TITLE) }, now);
  if (field === "bpm") {
    const next = touch(song, {}, now);
    const bpm = parseBpm(value);
    if (bpm === null) delete next.bpm;
    else next.bpm = bpm;
    return next;
  }
  return song;
}

export function addPart(song, type, name = "", now = Date.now()) {
  const part = newPart(type, name, now);
  return { song: touch(song, { parts: [...song.parts, part] }, now), part };
}

export function updatePart(song, id, patch, now = Date.now()) {
  const parts = song.parts.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p };
    if ("bars" in patch) next.bars = clampBars(patch.bars);
    if ("text" in patch) next.text = text(patch.text, MAX_FIELD);
    if ("drums" in patch) next.drums = text(patch.drums, MAX_FIELD);
    if ("name" in patch && p.type === "custom") next.name = text(patch.name, 60);
    return next;
  });
  return touch(song, { parts }, now);
}

// Skizze eines Teils setzen (Objekt) oder entfernen (null).
export function setSketch(song, id, sketch, now = Date.now()) {
  const clean = normalizeSketch(sketch);
  const parts = song.parts.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p };
    if (clean) next.sketch = clean; else delete next.sketch;
    return next;
  });
  return touch(song, { parts }, now);
}

export function nudgeBars(song, id, delta, now = Date.now()) {
  const p = song.parts.find((x) => x.id === id);
  if (!p) return song;
  return updatePart(song, id, { bars: p.bars + delta }, now);
}

export function movePart(song, id, dir, now = Date.now()) {
  const i = song.parts.findIndex((p) => p.id === id);
  const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= song.parts.length) return song;
  const parts = song.parts.slice();
  [parts[i], parts[j]] = [parts[j], parts[i]];
  return touch(song, { parts }, now);
}

// Kopie direkt hinter dem Original (z. B. „wie Strophe, aber mit Ride“).
export function duplicatePart(song, id, now = Date.now()) {
  const i = song.parts.findIndex((p) => p.id === id);
  if (i < 0) return { song, part: null };
  const copy = { ...song.parts[i], id: newId(now) };
  const parts = song.parts.slice();
  parts.splice(i + 1, 0, copy);
  return { song: touch(song, { parts }, now), part: copy };
}

export function removePart(song, id, now = Date.now()) {
  return touch(song, { parts: song.parts.filter((p) => p.id !== id) }, now);
}

export function totalBars(song) {
  return (song?.parts || []).reduce((n, p) => n + (Number(p.bars) || 0), 0);
}

export function hasNotes(part) {
  return !!(part && (String(part.text).trim() || String(part.drums).trim()));
}

export function removeSong(list, id) {
  return list.filter((s) => s.id !== id);
}

export function sortSongs(list) {
  return list.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
}

// Kompakt wie auf dem handschriftlichen Blatt: „4T“ (DE) bzw. „4 bars“ (EN).
export function barsShort(n, lang = "de") {
  const x = Math.max(0, Math.round(Number(n)) || 0);
  if (lang === "en") return x === 1 ? "1 bar" : `${x} bars`;
  return `${x}T`;
}

// Kurzformen für die Gesamtansicht auf schmalen Screens (Hochformat).
// Strophe und Refrain immer nummeriert (S1/V1, CH1), auch wenn es nur einen gibt. Andere Typen ohne Zahl.
const STEM = { intro: "IN", pre: "PRE", post: "POST", inst: "INST", solo: "SOLO", break: "BRK", outro: "OUT" };

export function customAbbr(name, lang = "de") {
  const raw = String(name || "").trim();
  if (!raw) return lang === "en" ? "CUST" : "EIGN";
  const compact = raw.replace(/[^\p{L}\p{N}]+/gu, "");
  return Array.from(compact || raw).slice(0, 4).join("").toUpperCase();
}

export function partAbbrev(part, indexAmongType, lang = "de") {
  const type = part?.type;
  const en = lang === "en";
  if (type === "verse") return `${en ? "V" : "S"}${indexAmongType}`;
  if (type === "chorus") return `CH${indexAmongType}`;
  if (type === "bridge") return en ? "BR" : "C";
  if (type === "custom") return customAbbr(part.name, lang);
  return STEM[type] || customAbbr(part?.name, lang);
}

export function partAbbrevs(parts, lang = "de") {
  const n = { verse: 0, chorus: 0 };
  return (parts || []).map((p) => {
    if (p.type === "verse" || p.type === "chorus") n[p.type] += 1;
    return partAbbrev(p, n[p.type] || 0, lang);
  });
}
