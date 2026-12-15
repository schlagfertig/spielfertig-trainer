// Songablauf: Skizze pro Teil (Entwurf) – Speichern, Laden, Bereinigen.
import test from "node:test";
import assert from "node:assert/strict";
import { decodeStrokes, encodeStrokes, normalizeSketch, thinStroke } from "../src/lib/songSketch.js";
import { duplicatePart, normalizeSongs, setSketch } from "../src/lib/songs.js";

const song = () => ({ id: "s", title: "T", artist: "", created: 1, updated: 1, parts: [
  { id: "a", type: "verse", name: "", bars: 8, text: "", drums: "" },
  { id: "b", type: "chorus", name: "", bars: 4, text: "x", drums: "" },
] });

test("Striche werden kompakt gespeichert und wieder eingepasst", () => {
  const sk = encodeStrokes([[[0, 0], [50, 25], [100, 50]], [[10, 10]]], 100, 50);
  assert.deepEqual(sk, { r: 0.5, s: [[0, 0, 500, 500, 1000, 1000], [100, 200]] });
  const back = decodeStrokes(sk, 200, 100);
  assert.deepEqual(back[0][2].map(Math.round), [200, 100]);
  // andere Form: Seitenverhältnis bleibt, mittig eingepasst
  const sq = decodeStrokes(sk, 100, 100);
  assert.deepEqual(sq[0][0].map(Math.round), [0, 25]);
});

test("Ungültige Skizzen werden verworfen", () => {
  assert.equal(normalizeSketch(null), null);
  assert.equal(normalizeSketch({ r: 1, s: [] }), null);
  assert.equal(normalizeSketch({ r: 1, s: [[1, 2, 3]] }), null);
  assert.equal(normalizeSketch({ r: 1, s: [[1, 2000]] }), null);
  assert.equal(normalizeSketch({ r: 1, s: [["1", 2]] }), null);
  assert.deepEqual(normalizeSketch({ r: 1, s: [[1, 2], [5]] }), { r: 1, s: [[1, 2]] });
});

test("Ausdünnen behält Anfang, Ende und Ecken", () => {
  assert.deepEqual(thinStroke([0, 0, 1, 0, 2, 0, 100, 0, 100, 1, 100, 50]), [0, 0, 100, 0, 100, 50]);
});

test("Skizze hängt am Teil, übersteht Speichern/Laden, Duplizieren und lässt sich löschen", () => {
  const sk = { r: 1, s: [[0, 0, 10, 10]] };
  let s = setSketch(song(), "b", sk, 5);
  assert.deepEqual(s.parts[1].sketch, sk);
  assert.equal(s.parts[0].sketch, undefined);
  const loaded = normalizeSongs(JSON.parse(JSON.stringify({ songs: [s] })));
  assert.deepEqual(loaded[0].parts[1].sketch, sk);
  assert.equal("sketch" in loaded[0].parts[0], false);
  const d = duplicatePart(s, "b");
  assert.deepEqual(d.part.sketch, sk);
  s = setSketch(s, "b", null);
  assert.equal("sketch" in s.parts[1], false);
});

test("Kaputte gespeicherte Skizze stört den Song nicht", () => {
  const raw = { songs: [{ id: "s", parts: [{ id: "a", type: "verse", bars: 4, sketch: { s: "kaputt" } }] }] };
  const [s] = normalizeSongs(raw);
  assert.equal(s.parts.length, 1);
  assert.equal("sketch" in s.parts[0], false);
});

test("Vorschau wird auf die Striche zugeschnitten, Seitenverhältnis bleibt", async () => {
  const { sketchCropBox } = await import("../src/lib/songSketch.js");
  // Hochformat-Fläche (r = 2), Striche nur in der Mitte
  const box = sketchCropBox({ r: 2, s: [[300, 450, 700, 550]] });
  assert.deepEqual(box, { x: 260, y: 860, w: 480, h: 280 });
  // Einzelner Punkt: Mindestgröße
  const dot = sketchCropBox({ r: 1, s: [[500, 500]] });
  assert.equal(dot.w, 250);
  assert.equal(dot.h, 120);
});
