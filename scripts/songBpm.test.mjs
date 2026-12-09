import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newSong, addPart, setField, normalizeSongs, parseBpm, BPM_MIN, BPM_MAX } from "../src/lib/songs.js";
import { packSong, unpackSong, encodeSong, decodePayload, toB64url, SHARE_VERSION, shareBpm } from "../src/lib/songShare.js";

function sample(bpm) {
  let s = setField(setField(newSong(1), "title", "Lounge Act", 2), "artist", "Beispiel-Band", 2);
  for (const type of ["intro", "verse", "chorus", "outro"]) s = addPart(s, type, "", 3).song;
  return bpm === undefined ? s : setField(s, "bpm", bpm, 4);
}
const rawPayload = (data) => `r${toB64url(new TextEncoder().encode(JSON.stringify(data)))}`;

test("parseBpm: nur ganze Zahlen 20–400, leer und Unsinn ergeben null", () => {
  assert.equal(BPM_MIN, 20);
  assert.equal(BPM_MAX, 400);
  for (const ok of [20, 120, 400, "20", " 96 ", "400"]) assert.equal(parseBpm(ok), Number(String(ok).trim()), String(ok));
  for (const bad of [19, 401, 0, -120, 120.5, NaN, Infinity, "", "  ", "12.5", "1e2", "abc", "120bpm", null, undefined, true, {}, [120]]) {
    assert.equal(parseBpm(bad), null, JSON.stringify(bad));
  }
});

test("Speichern: Tempo wird gemerkt, gelöscht, und alte Songs ohne Tempo bleiben unverändert", () => {
  const s = sample(120);
  assert.equal(s.bpm, 120);
  const stored = JSON.parse(JSON.stringify({ songs: [s] }));
  assert.equal(normalizeSongs(stored)[0].bpm, 120);
  const cleared = setField(s, "bpm", "");
  assert.ok(!("bpm" in cleared), "leeres Feld entfernt das Tempo");
  const invalid = setField(s, "bpm", "999");
  assert.ok(!("bpm" in invalid));
  // Alter gespeicherter Song (vor dieser Änderung): kein bpm-Feld -> kein bpm-Feld danach
  const old = normalizeSongs({ songs: [{ id: "a", title: "Alt", artist: "", parts: [{ type: "verse", bars: 8 }], created: 1, updated: 1 }] });
  assert.ok(!("bpm" in old[0]));
  assert.equal(old[0].title, "Alt");
  // Kaputtes Tempo im Speicher wird ignoriert
  const broken = normalizeSongs({ songs: [{ id: "b", title: "X", bpm: "schnell", parts: [] }, { id: "c", title: "Y", bpm: 12, parts: [] }, { id: "d", title: "Z", bpm: "88", parts: [] }] });
  assert.ok(!("bpm" in broken[0]));
  assert.ok(!("bpm" in broken[1]));
  assert.equal(broken[2].bpm, 88);
});

test("Teilen: Format [1, Titel, Interpret, Teile, BPM] – BPM nur wenn eingetragen, Version bleibt 1", async () => {
  assert.equal(SHARE_VERSION, 1);
  const withBpm = packSong(sample(120));
  assert.equal(withBpm.length, 5);
  assert.equal(withBpm[0], 1);
  assert.equal(withBpm[4], 120);
  const without = packSong(sample());
  assert.equal(without.length, 4);
  const back = await decodePayload(await encodeSong(sample(96)));
  assert.equal(back.bpm, 96);
  const backNone = await decodePayload(await encodeSong(sample()));
  assert.ok(!("bpm" in backNone));
});

test("Import: nur ganze Zahlen 20–400 als 5. Element; alles andere wird ignoriert, der Song kommt trotzdem an", () => {
  const base = packSong(sample());
  for (const ok of [20, 120, 400]) assert.equal(unpackSong([...base, ok]).bpm, ok);
  for (const bad of [19, 401, 120.5, "120", null, true, [120], { bpm: 120 }]) {
    const s = unpackSong([...base, bad]);
    assert.ok(!("bpm" in s), JSON.stringify(bad));
    assert.equal(s.title, "Lounge Act");
    assert.equal(s.parts.length, 4);
  }
  assert.equal(shareBpm("120"), null, "Text zählt im Link nicht als Tempo");
});

test("Alte Links ohne Tempo lassen sich weiter importieren; neue Links mit Tempo liest ein alter Empfänger ohne Tempo", async () => {
  const oldLink = rawPayload([1, "Alter Song", "Band", [["verse", 8], ["chorus", 8]]]);
  const s = await decodePayload(oldLink);
  assert.equal(s.title, "Alter Song");
  assert.ok(!("bpm" in s));
  // Alter Empfänger (Stand vor dieser Änderung): liest nur die ersten vier Elemente, Version 1 bleibt gültig.
  const newData = packSong(sample(120));
  const [v, title, artist, rows] = newData;
  assert.equal(v, 1);
  assert.equal(title, "Lounge Act");
  assert.equal(artist, "Beispiel-Band");
  assert.equal(rows.length, 4);
  const src = readFileSync(new URL("../src/lib/songShare.js", import.meta.url), "utf8");
  assert.match(src, /data\.length < 4\) throw/, "mehr als vier Elemente sind erlaubt");
  assert.doesNotMatch(src, /data\.length [>!] ?4\) throw|data\.length !== 4/, "keine Ablehnung wegen zusätzlichem Element");
});
