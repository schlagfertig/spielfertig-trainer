import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PART_TYPES, QUICK_BARS, DEFAULT_BARS, MAX_BARS, parseBars, clampBars, newSong, addPart, updatePart, nudgeBars, movePart, duplicatePart, removePart, totalBars, hasNotes, normalizeSongs, removeSong, sortSongs, setField, partLabel, barsShort, partAbbrevs, customAbbr } from "../src/lib/songs.js";
import { EN2 } from "../src/lib/en2.js";
import { EN } from "../src/lib/en.js";
import { canOpen, viewOpen, freeView } from "../src/lib/demo.js";

test("Bausteine: alle elf, Schnelltasten 4/8/10/16", () => {
  assert.deepEqual(PART_TYPES.map((p) => p.id), ["intro", "verse", "pre", "chorus", "post", "bridge", "inst", "solo", "break", "outro", "custom"]);
  assert.deepEqual(QUICK_BARS, [4, 8, 10, 16]);
});

test("Baustein antippen hängt hinten an, Standard 8 Takte", () => {
  let s = newSong(1);
  s = addPart(s, "intro", "", 2).song;
  s = addPart(s, "verse", "", 3).song;
  s = addPart(s, "custom", "Break 2", 4).song;
  assert.deepEqual(s.parts.map((p) => p.type), ["intro", "verse", "custom"]);
  assert.ok(s.parts.every((p) => p.bars === DEFAULT_BARS));
  assert.equal(s.parts[2].name, "Break 2");
  assert.equal(s.parts[0].name, "", "Standardteile haben keinen eigenen Namen");
  assert.equal(totalBars(s), 24);
});

test("Taktzahl: freie Eingabe nur ganze Zahlen >= 1", () => {
  assert.equal(parseBars("12"), 12);
  assert.equal(parseBars(" 7 "), 7);
  assert.equal(parseBars("0"), null);
  assert.equal(parseBars(""), null);
  assert.equal(parseBars("-3"), null);
  assert.equal(parseBars("4.5"), null);
  assert.equal(parseBars("abc"), null);
  assert.equal(parseBars(String(MAX_BARS + 1)), null);
  assert.equal(clampBars(0), 1);
  assert.equal(clampBars(5000), MAX_BARS);
  assert.equal(clampBars("x"), DEFAULT_BARS);
});

test("Taktzahl ändern: Schnelltaste, + / −, freie Zahl; nie unter 1", () => {
  let s = addPart(newSong(1), "verse", "", 2).song;
  const id = s.parts[0].id;
  s = updatePart(s, id, { bars: 16 }, 3);
  assert.equal(s.parts[0].bars, 16);
  s = nudgeBars(s, id, +1, 4);
  assert.equal(s.parts[0].bars, 17);
  s = updatePart(s, id, { bars: 6 }, 5);
  s = nudgeBars(s, id, -1, 6);
  assert.equal(s.parts[0].bars, 5);
  s = updatePart(s, id, { bars: 1 }, 7);
  s = nudgeBars(s, id, -1, 8);
  assert.equal(s.parts[0].bars, 1);
  s = updatePart(s, id, { bars: 11 }, 9);
  assert.equal(s.parts[0].bars, 11);
});

test("Notizen: Text/Lyrics und Drums; Name nur bei „Eigener Teil“", () => {
  let s = addPart(newSong(1), "verse", "", 2).song;
  let c = addPart(s, "custom", "", 3);
  s = c.song;
  s = updatePart(s, s.parts[0].id, { text: "instrumental", drums: "Ride", name: "X" }, 4);
  assert.equal(s.parts[0].text, "instrumental");
  assert.equal(s.parts[0].drums, "Ride");
  assert.equal(s.parts[0].name, "");
  s = updatePart(s, c.part.id, { name: "Rap" }, 5);
  assert.equal(s.parts[1].name, "Rap");
  assert.ok(hasNotes(s.parts[0]));
  assert.ok(!hasNotes(s.parts[1]));
});

test("Verschieben, Duplizieren (hinter dem Original), Löschen", () => {
  let s = newSong(1);
  for (const t of ["intro", "verse", "chorus"]) s = addPart(s, t, "", 2).song;
  const [a, b, c] = s.parts.map((p) => p.id);
  s = movePart(s, c, -1, 3);
  assert.deepEqual(s.parts.map((p) => p.type), ["intro", "chorus", "verse"]);
  assert.equal(movePart(s, a, -1, 4).parts[0].id, a, "oberster Teil bleibt oben");
  assert.equal(movePart(s, b, +1, 4).parts[2].id, b, "unterster Teil bleibt unten");
  s = updatePart(s, b, { text: "Zeile", drums: "Ride", bars: 10 }, 5);
  const d = duplicatePart(s, b, 6);
  s = d.song;
  assert.deepEqual(s.parts.map((p) => p.type), ["intro", "chorus", "verse", "verse"]);
  const i = s.parts.findIndex((p) => p.id === b);
  assert.equal(s.parts[i + 1].id, d.part.id);
  assert.notEqual(d.part.id, b);
  assert.equal(s.parts[i + 1].text, "Zeile");
  assert.equal(s.parts[i + 1].bars, 10);
  s = removePart(s, b, 7);
  assert.ok(!s.parts.some((p) => p.id === b));
  assert.equal(s.parts.length, 3);
});

test("Laden: kaputte Daten werden aufgeräumt, nichts stürzt ab", () => {
  assert.deepEqual(normalizeSongs(null), []);
  assert.deepEqual(normalizeSongs({ songs: "x" }), []);
  const out = normalizeSongs({ songs: [null, 5, { id: "a", title: "T", artist: 7, parts: [null, { type: "verse", bars: "x", text: 3 }, { type: "nix", name: "Rap", bars: 12 }] }, { id: "a" }] }, 100);
  assert.equal(out.length, 2);
  assert.equal(out[0].title, "T");
  assert.equal(out[0].artist, "");
  assert.equal(out[0].parts.length, 2);
  assert.equal(out[0].parts[0].bars, DEFAULT_BARS);
  assert.equal(out[0].parts[0].text, "");
  assert.equal(out[0].parts[1].type, "custom");
  assert.equal(out[0].parts[1].name, "Rap");
  assert.notEqual(out[0].id, out[1].id, "doppelte IDs werden getrennt");
});

test("Songs: Titel/Interpret, löschen, neueste zuerst", () => {
  let a = setField(newSong(1), "title", "Lounge Act", 10);
  a = setField(a, "artist", "Nirvana", 11);
  const b = setField(newSong(2), "title", "B", 50);
  assert.equal(a.title, "Lounge Act");
  assert.equal(a.artist, "Nirvana");
  assert.deepEqual(sortSongs([a, b]).map((s) => s.title), ["B", "Lounge Act"]);
  assert.deepEqual(removeSong([a, b], a.id).map((s) => s.title), ["B"]);
});

test("Vollversion: Songablauf ist keine Gratis-Ansicht", () => {
  assert.equal(freeView("songs"), false);
  assert.equal(viewOpen("songs", false), false);
  assert.equal(viewOpen("songs", true), true);
  assert.equal(canOpen("songs"), true, "im Web (Demo aus) offen; Sperre greift nur im Store-Build");
});

test("Englische Texte für alle Bausteine und Beschriftungen", () => {
  const all = { ...EN, ...EN2 };
  for (const p of PART_TYPES) assert.ok(partLabel(p.id));
  for (const k of ["Songablauf", "Neuer Song", "Meine Songs", "Interpret", "Text / Lyrics", "C-Teil / Bridge", "Strophe", "Refrain", "Eigener Teil", "Eigener", "Gesamtansicht"]) {
    assert.ok(all[k], `EN fehlt: ${k}`);
  }
});

test("Gesamtansicht: kompakte Taktangabe wie auf dem Blatt (4T / 4 bars)", () => {
  assert.equal(barsShort(4, "de"), "4T");
  assert.equal(barsShort(10, "de"), "10T");
  assert.equal(barsShort(1, "de"), "1T");
  assert.equal(barsShort(1, "en"), "1 bar");
  assert.equal(barsShort(16, "en"), "16 bars");
  assert.equal(barsShort("8", "de"), "8T");
});

test("Lounge Act: 12 Teile, 90 Takte, Reihenfolge wie auf dem Blatt", () => {
  let s = setField(setField(newSong(1), "title", "Lounge Act", 2), "artist", "Nirvana", 3);
  const add = (type, name, bars, drums, now) => {
    const r = addPart(s, type, name, now);
    s = updatePart(r.song, r.part.id, { bars, drums }, now + 1);
  };
  add("intro", "", 4, "Bass, no drums", 10);
  add("inst", "", 4, "open HH", 12);
  add("verse", "", 10, "", 14);
  add("chorus", "", 8, "", 16);
  add("post", "", 4, "Crash auf 1 alle 2 Takte", 18);
  add("verse", "", 10, "", 20);
  add("chorus", "", 8, "", 22);
  add("post", "", 4, "", 24);
  add("inst", "", 4, "Ride", 26);
  add("bridge", "", 10, "wie Verse mit Ride", 28);
  add("chorus", "", 16, "", 30);
  add("custom", "Postchorus/Outro", 8, "", 32);
  assert.equal(s.parts.length, 12);
  assert.equal(totalBars(s), 90);
  assert.deepEqual(s.parts.map((p) => barsShort(p.bars, "de")), ["4T", "4T", "10T", "8T", "4T", "10T", "8T", "4T", "4T", "10T", "16T", "8T"]);
  assert.equal(s.parts[11].name, "Postchorus/Outro");
  assert.equal(s.parts[4].drums, "Crash auf 1 alle 2 Takte");
});

test("Kürzel: Strophe und Refrain immer nummeriert, andere ohne Zahl", () => {
  assert.equal(customAbbr("Postchorus/Outro"), "POST");
  assert.equal(customAbbr(""), "EIGN");
  assert.equal(customAbbr("", "en"), "CUST");
  const types = (ids) => ids.map((id) => (typeof id === "string" ? { type: id, name: "" } : id));
  // Einziger Verse und Refrain trotzdem S1 / CH1
  assert.deepEqual(partAbbrevs(types(["verse", "chorus"]), "de"), ["S1", "CH1"]);
  assert.deepEqual(partAbbrevs(types(["verse", "chorus"]), "en"), ["V1", "CH1"]);
  assert.deepEqual(partAbbrevs(types(["intro", "inst", "pre", "post", "bridge", "solo", "break", "outro"]), "de"),
    ["IN", "INST", "PRE", "POST", "C", "SOLO", "BRK", "OUT"]);
  assert.equal(partAbbrevs(types(["bridge"]), "en")[0], "BR");
});

test("Lounge Act: Kürzel DE und EN in der Blatt-Reihenfolge", () => {
  let s = setField(setField(newSong(1), "title", "Lounge Act", 2), "artist", "Nirvana", 3);
  const add = (type, name, bars, drums, now) => {
    const r = addPart(s, type, name, now);
    s = updatePart(r.song, r.part.id, { bars, drums }, now + 1);
  };
  add("intro", "", 4, "Bass, no drums", 10);
  add("inst", "", 4, "open HH", 12);
  add("verse", "", 10, "", 14);
  add("chorus", "", 8, "", 16);
  add("post", "", 4, "Crash auf 1 alle 2 Takte", 18);
  add("verse", "", 10, "", 20);
  add("chorus", "", 8, "", 22);
  add("post", "", 4, "", 24);
  add("inst", "", 4, "Ride", 26);
  add("bridge", "", 10, "wie Verse mit Ride", 28);
  add("chorus", "", 16, "", 30);
  add("custom", "Postchorus/Outro", 8, "", 32);
  assert.deepEqual(partAbbrevs(s.parts, "de"), ["IN", "INST", "S1", "CH1", "POST", "S2", "CH2", "POST", "INST", "C", "CH3", "POST"]);
  assert.deepEqual(partAbbrevs(s.parts, "en"), ["IN", "INST", "V1", "CH1", "POST", "V2", "CH2", "POST", "INST", "BR", "CH3", "POST"]);
});

test("iOS/Store: Songablauf-Kachel immer sichtbar (ohne Labs), Web nur mit Labs; Paywall bleibt", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  // Startseite und Explorer: sichtbar bei Labs ODER Store/Native (demoOnNow).
  assert.match(app, /\.\.\.\(labsOn\(\) \|\| demoOnNow\(\) \? \[/);
  assert.match(app, /labsOn\(\) \|\| demoOnNow\(\) \? LABS_ITEMS\(EXPLORER_ITEMS\) : EXPLORER_ITEMS/);
  // In der App kein Labs-Kicker, im Web bleibt „Labs · Song“.
  assert.match(app, /demoOnNow\(\) \? "Song" : "Labs · Song"/);
  // Öffnen bleibt über canOpen/cta gesperrt (Gratis sieht „Volle App“ und die Paywall).
  assert.match(app, /onClick: \(\) => go\("songs"\)/);
  assert.match(app, /go: cta\("songs"\)/);
});
