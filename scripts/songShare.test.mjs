import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newSong, addPart, updatePart, setField, MAX_FIELD, MAX_TITLE } from "../src/lib/songs.js";
import {
  ShareError, packSong, unpackSong, encodeSong, decodePayload, buildShareLink, extractPayload, captureShareLink, hasPendingShare, takePendingShare,
  uniqueTitle, importSong, shareMessage, toB64url, fromB64url, MAX_LINK, MAX_PAYLOAD, MAX_SHARE_PARTS, SHARE_BASE, SHARE_PARAM,
} from "../src/lib/songShare.js";
import { EN2 } from "../src/lib/en2.js";
import { EN } from "../src/lib/en.js";

function sample() {
  let s = setField(setField(newSong(1), "title", "Lounge Act", 2), "artist", "Beispiel-Band", 2);
  for (const [type, name] of [["intro", ""], ["verse", ""], ["chorus", ""], ["custom", "Break 2"], ["outro", ""]]) s = addPart(s, type, name, 3).song;
  s = updatePart(s, s.parts[0].id, { bars: 4, drums: "Ride, Crash auf 1", text: "Zeile „mit“ Umlauten äöü 🥁" }, 4);
  s = updatePart(s, s.parts[3].id, { bars: 12 }, 4);
  return s;
}
const strip = (s) => ({ title: s.title, artist: s.artist, parts: s.parts.map(({ type, name, bars, text, drums }) => ({ type, name, bars, text, drums })) });
const bad = async (payload, code) => assert.rejects(() => decodePayload(payload), (e) => e instanceof ShareError && e.code === code, `${payload.slice(0, 20)} -> ${code}`);
const rawPayload = (data) => `r${toB64url(new TextEncoder().encode(JSON.stringify(data)))}`;

test("Hin und zurück: Titel, Interpret, Teile, Takte, Notizen und Umlaute bleiben gleich", async () => {
  const s = sample();
  const payload = await encodeSong(s);
  assert.match(payload, /^[zr][A-Za-z0-9_-]+$/);
  const back = await decodePayload(payload);
  assert.deepEqual(strip(back), strip(s));
  assert.notEqual(back.id, s.id, "neue Song-ID");
  assert.ok(back.parts.every((p, i) => p.id && p.id !== s.parts[i].id), "neue Teile-IDs");
});

test("Link: Nutzlast steht hinter #, nie in Pfad oder Suche (geht nicht an den Server)", async () => {
  const url = buildShareLink(await encodeSong(sample()), "https://spielfertig-trainer.vercel.app/");
  const u = new URL(url);
  assert.equal(u.search, "");
  assert.ok(u.hash.startsWith(`#${SHARE_PARAM}=`));
  assert.ok(url.length < MAX_LINK);
  assert.equal(extractPayload(url), u.hash.slice(SHARE_PARAM.length + 2));
});

test("Kompakt: ein Song mit zehn Teilen bleibt weit unter dem Linklimit", async () => {
  let s = setField(newSong(1), "title", "Lang", 2);
  for (let i = 0; i < 10; i += 1) { s = addPart(s, i % 2 ? "chorus" : "verse", "", 3).song; s = updatePart(s, s.parts[i].id, { text: "Eine Textzeile für diesen Teil", drums: "Groove mit offener Hi-Hat, Fill am Ende" }, 4); }
  const url = buildShareLink(await encodeSong(s), SHARE_BASE);
  assert.ok(url.length < 1500, `Link ${url.length} Zeichen`);
});

test("Einfügen: ganzer Link, #-Teil, nackte Nutzlast, mit Leerzeichen und Text drumherum", async () => {
  const p = await encodeSong(sample());
  assert.equal(extractPayload(buildShareLink(p)), p);
  assert.equal(extractPayload(`#${SHARE_PARAM}=${p}`), p);
  assert.equal(extractPayload(`  ${p}  `), p);
  assert.equal(extractPayload(`Schau mal: ${buildShareLink(p)} viel Spaß!`), p);
  assert.equal(extractPayload(""), null);
  assert.equal(extractPayload("hallo welt"), null);
  assert.equal(extractPayload(null), null);
  assert.equal(extractPayload("x".repeat(MAX_LINK * 2 + 1)), null);
});

test("Ungültige Eingaben werden abgelehnt (kein Absturz)", async () => {
  await bad("", "bad");
  await bad("q", "bad");
  await bad("xAAAA", "bad");
  await bad("r!!!!", "bad");
  await bad("rA", "bad");
  await bad("rbm90IGpzb24", "bad"); // „not json“
  await bad("zAAAAAAAA", "bad"); // kein gültiger Deflate-Strom
  await bad(rawPayload({ a: 1 }), "bad");
  await bad(rawPayload([1, "T", "A", []]), "bad");
  await bad(rawPayload([1, "T", "A", "kein Array"]), "bad");
  await bad(rawPayload([1, "T", "A", ["nope"]]), "bad");
  await bad(rawPayload("text"), "bad");
  await bad(rawPayload([0, "T", "A", [["intro", 4]]]), "bad");
  await bad(rawPayload([1.5, "T", "A", [["intro", 4]]]), "bad");
});

test("Zu groß: zu viele Teile, zu lange Nutzlast, entpackt zu groß", async () => {
  await bad(rawPayload([1, "T", "A", Array.from({ length: MAX_SHARE_PARTS + 1 }, () => ["intro", 4])]), "big");
  await bad(`r${"A".repeat(MAX_PAYLOAD + 1)}`, "big");
  // „Zip-Bombe“: kleine Nutzlast, die riesig entpackt
  const { deflateRawSync } = await import("node:zlib");
  const bomb = `z${toB64url(deflateRawSync(Buffer.alloc(5_000_000, 0x20)))}`;
  assert.ok(bomb.length < MAX_PAYLOAD, `Bombe ${bomb.length} Zeichen`);
  await bad(bomb, "big");
});

test("Neuere Version wird freundlich abgelehnt", async () => {
  await bad(rawPayload([2, "T", "A", [["intro", 4]]]), "newer");
});

test("Bereinigen: unbekannte Typen, falsche Takte, Längen, Steuerzeichen, Fremdfelder", () => {
  const long = "x".repeat(5000);
  const s = unpackSong([1, `Ti\u0000tel\u202E${long}`, 42, [
    ["gibtsnicht", "abc", "Text\u0007mit Steuerzeichen\nZweite Zeile", { evil: 1 }, "Eigenname"],
    ["verse", 100000, long, long, "wird ignoriert"],
    ["intro", 0],
    ["custom", 8, "", "", "N".repeat(200)],
    ["solo", -4],
  ], { __proto__: { x: 1 }, extra: "ignoriert" }], 5);
  assert.equal(s.title.length, MAX_TITLE);
  assert.ok(!/[\u0000\u202E]/.test(s.title));
  assert.equal(s.artist, "");
  assert.equal(s.parts[0].type, "custom");
  assert.equal(s.parts[0].name, "Eigenname");
  assert.equal(s.parts[0].bars, 8, "ungültige Taktzahl -> Standard 8");
  assert.equal(s.parts[0].text, "Textmit Steuerzeichen\nZweite Zeile", "Zeilenumbruch bleibt, Steuerzeichen weg");
  assert.equal(s.parts[0].drums, "");
  assert.equal(s.parts[1].type, "verse");
  assert.equal(s.parts[1].name, "");
  assert.equal(s.parts[1].bars, 8);
  assert.equal(s.parts[1].text.length, MAX_FIELD);
  assert.equal(s.parts[1].drums.length, MAX_FIELD);
  assert.equal(s.parts[3].name.length, 60);
  assert.equal(s.parts[4].bars, 8);
  assert.deepEqual(Object.keys(s).sort(), ["artist", "created", "id", "parts", "title", "updated"]);
  assert.deepEqual(Object.keys(s.parts[0]).sort(), ["bars", "drums", "id", "name", "text", "type"]);
});

test("Namen: bei gleichem Titel Zusatz (2), (3) … - Groß/Klein egal, Länge bleibt im Limit", () => {
  const list = [{ title: "Lounge Act" }];
  assert.equal(uniqueTitle("Lounge Act", []), "Lounge Act");
  assert.equal(uniqueTitle("Anderer", list), "Anderer");
  assert.equal(uniqueTitle("Lounge Act", list), "Lounge Act (2)");
  assert.equal(uniqueTitle("  lounge act ", list), "lounge act (2)");
  assert.equal(uniqueTitle("Lounge Act", [...list, { title: "Lounge Act (2)" }]), "Lounge Act (3)");
  assert.equal(uniqueTitle("", list), "", "ohne Titel bleibt ohne Titel");
  const full = "y".repeat(MAX_TITLE);
  const u = uniqueTitle(full, [{ title: full }]);
  assert.ok(u.length <= MAX_TITLE && u.endsWith(" (2)"));
});

test("Import: neuer Eintrag, vorhandene Songs bleiben unverändert, nichts wird überschrieben", async () => {
  const mine = sample();
  const before = JSON.stringify(mine);
  const incoming = await decodePayload(await encodeSong(mine));
  const r = importSong([mine], incoming, 99);
  assert.equal(r.songs.length, 2);
  assert.equal(JSON.stringify(r.songs[0]), before, "vorhandener Song unverändert");
  assert.equal(r.song.title, "Lounge Act (2)");
  assert.notEqual(r.song.id, mine.id);
  assert.deepEqual(r.song.parts.map((p) => p.type), mine.parts.map((p) => p.type));
  const again = importSong(r.songs, incoming, 100);
  assert.equal(again.song.title, "Lounge Act (3)");
  assert.equal(new Set(again.songs.map((s) => s.id)).size, 3, "alle IDs verschieden");
});

test("Adresszeile: #sf-song= wird gemerkt und weggeräumt; andere Hashes bleiben unberührt", async () => {
  const calls = [];
  globalThis.window = { history: { state: null, replaceState: (...a) => calls.push(a) } };
  try {
    const p = await encodeSong(sample());
    assert.equal(captureShareLink({ hash: "#etwas-anderes", pathname: "/", search: "" }), false);
    assert.equal(captureShareLink({ hash: "", pathname: "/", search: "" }), false);
    assert.equal(hasPendingShare(), false);
    assert.equal(captureShareLink({ hash: `#${SHARE_PARAM}=${p}`, pathname: "/", search: "?labs=1" }), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][2], "/?labs=1", "Hash weg, Rest der Adresse bleibt");
    assert.equal(hasPendingShare(), true);
    assert.equal(takePendingShare(), p);
    assert.equal(takePendingShare(), null, "nur einmal");
  } finally { delete globalThis.window; }
});

test("Teilen-Text: Titel in Anführungszeichen, DE und EN", () => {
  assert.equal(shareMessage({ title: "Lounge Act" }, "de"), "Songablauf „Lounge Act“ in Schlagfertig");
  assert.equal(shareMessage({ title: "Lounge Act" }, "en"), "Song structure “Lounge Act” in Schlagfertig");
  assert.equal(shareMessage({ title: " " }, "de"), "Songablauf „Ohne Titel“ in Schlagfertig");
});

test("base64url: alle Bytewerte hin und zurück, ohne +, / und =", () => {
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  const s = toB64url(all);
  assert.ok(!/[+/=]/.test(s));
  assert.deepEqual(fromB64url(s), all);
  assert.throws(() => fromB64url("ab+c"), ShareError);
});

test("packSong: kompakt, Name nur bei Eigener Teil, leere Felder am Ende entfallen", () => {
  const p = packSong(sample());
  assert.equal(p[0], 1);
  assert.deepEqual(p[3][1], ["verse", 8]);
  assert.deepEqual(p[3][3], ["custom", 12, "", "", "Break 2"]);
});

test("Texte: jeder deutsche Text im neuen Teilen/Import-Code hat eine englische Fassung", () => {
  const all = { ...EN, ...EN2 };
  const files = ["../src/lib/Songablauf.jsx", "../src/lib/ShareLinkEntry.jsx"];
  const missing = [];
  const same = new Set(["Drums", "Tempo (BPM)"]); // in beiden Sprachen gleich
  for (const f of files) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    for (const m of src.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)) if (!all[m[1]] && !same.has(m[1])) missing.push(m[1]);
    for (const m of src.matchAll(/^\s+(?:bad|big|newer|support): "((?:[^"\\]|\\.)*)"/gm)) if (!all[m[1]]) missing.push(m[1]);
  }
  assert.deepEqual(missing, []);
});

test("iOS-App: geteilter Link folgt der Sichtbarkeit der Songablauf-Kachel (Labs oder Store-App; Vollversion regelt canOpen)", () => {
  const src = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const uses = [...src.matchAll(/<ShareLinkEntry [^>]*available=\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(uses.length, 3);
  for (const u of uses) assert.equal(u, "labsOn() || demoOnNow()");
});

// ---- Schalter beim Teilen: Skizzen und Drum-Notizen (Entwurf) ----
import { setSketch } from "../src/lib/songs.js";
function withSketch() {
  let s = sample();
  s = setSketch(s, s.parts[1].id, { r: 1.5, s: [[100, 200, 300, 400], [500, 500]] });
  s = setSketch(s, s.parts[3].id, { r: 0.8, s: [[10, 20, 30, 40]] });
  return s;
}

test("Teilen ohne Optionen bleibt wie bisher (keine Skizzen im Link)", () => {
  const s = withSketch();
  assert.deepEqual(packSong(s), packSong(s, {}));
  assert.ok(packSong(s)[3].every((r) => r.length <= 5));
});

test("Teilen mit Skizzen: Skizzen kommen als 6. Eintrag mit, auch bei „Eigener Teil“", async () => {
  const s = withSketch();
  const packed = packSong(s, { sketches: true });
  assert.deepEqual(packed[3][1][5], [1.5, [[100, 200, 300, 400], [500, 500]]]);
  assert.equal(packed[3][3][4], "Break 2");
  assert.deepEqual(packed[3][3][5], [0.8, [[10, 20, 30, 40]]]);
  const back = await decodePayload(await encodeSong(s, { sketches: true }));
  assert.deepEqual(back.parts[1].sketch, { r: 1.5, s: [[100, 200, 300, 400], [500, 500]] });
  assert.deepEqual(back.parts[3].sketch, { r: 0.8, s: [[10, 20, 30, 40]] });
  assert.equal(back.parts[3].name, "Break 2");
  assert.equal("sketch" in back.parts[0], false);
});

test("Teilen ohne Drum-Notizen: Drums fehlen beim Empfänger, Texte bleiben", async () => {
  const s = withSketch();
  const back = await decodePayload(await encodeSong(s, { drums: false, sketches: true }));
  assert.ok(back.parts.every((p) => p.drums === ""));
  assert.equal(back.parts[0].text, s.parts[0].text);
  assert.ok(back.parts[1].sketch);
});

test("Teilen ohne Skizzen und ohne Drum-Notizen", async () => {
  const back = await decodePayload(await encodeSong(withSketch(), { drums: false, sketches: false }));
  assert.ok(back.parts.every((p) => p.drums === "" && !("sketch" in p)));
});

test("Kaputte Skizze im Link stört den Import nicht", () => {
  const data = packSong(sample());
  data[3][1].push("", "kaputt");
  const back = unpackSong(data);
  assert.equal("sketch" in back.parts[1], false);
  data[3][1][5] = [1, [[5]]];
  assert.equal("sketch" in unpackSong(data).parts[1], false);
});

test("Alte Links ohne Skizze werden weiter gelesen", async () => {
  const old = rawPayload([1, "Alt", "", [["verse", 8, "Text", "Drums"], ["custom", 4, "", "", "Solo"]]]);
  const back = await decodePayload(old);
  assert.equal(back.parts[0].drums, "Drums");
  assert.equal(back.parts[1].name, "Solo");
});
