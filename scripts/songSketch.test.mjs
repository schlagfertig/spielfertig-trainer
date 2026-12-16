// Songablauf: Skizze pro Teil (Entwurf) – Speichern, Laden, Bereinigen.
import test from "node:test";
import assert from "node:assert/strict";
import { decodeStrokes, encodeStrokes, normalizeSketch, thinStroke, ERASE_TOLERANCE, eraseStrokes, popUndo, pushUndo, strokeHit } from "../src/lib/songSketch.js";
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

// ---------- Rückgängig + Radierer (Schritt 1) ----------

test("Radierer: Treffer auf einem Strich, daneben nicht (Toleranz)", () => {
  const line = [[0, 0], [100, 0]];
  assert.equal(strokeHit(line, [50, 0]), true);
  assert.equal(strokeHit(line, [50, ERASE_TOLERANCE - 1]), true);
  assert.equal(strokeHit(line, [50, ERASE_TOLERANCE + 2]), false);
  assert.equal(strokeHit(line, [130, 0]), false); // hinter dem Ende
  assert.equal(strokeHit([[10, 10]], [16, 16]), true); // einzelner Punkt
  assert.equal(strokeHit([[10, 10]], [40, 40]), false);
});

test("Radierer: schnelles Wischen quer über einen Strich trifft ihn trotzdem", () => {
  const line = [[50, 0], [50, 100]];
  assert.equal(strokeHit(line, [0, 50], [100, 50]), true); // Weg kreuzt den Strich, kein Ereignis genau darauf
  assert.equal(strokeHit(line, [0, 50], [20, 50]), false);
});

test("Radierer: entfernt ganze getroffene Striche, lässt die anderen unverändert", () => {
  const a = [[0, 0], [100, 0]];
  const b = [[0, 60], [100, 60]];
  const c = [[0, 5], [100, 5]];
  const strokes = [a, b, c];
  const out = eraseStrokes(strokes, [40, 0], [60, 0]);
  assert.deepEqual(out, [b]);
  assert.equal(strokes.length, 3); // Original bleibt (für Rückgängig)
  assert.equal(eraseStrokes(strokes, [40, 30], [60, 30]), strokes); // nichts getroffen: gleiche Liste
});

test("Rückgängig-Verlauf: letzter Schritt zuerst zurück, leer ergibt nichts", () => {
  let stack = [];
  assert.equal(popUndo(stack).strokes, null);
  const s0 = [];
  const s1 = [[[0, 0], [1, 1]]];
  stack = pushUndo(stack, s0);
  stack = pushUndo(stack, s1);
  let res = popUndo(stack);
  assert.equal(res.strokes, s1);
  res = popUndo(res.stack);
  assert.equal(res.strokes, s0);
  assert.equal(res.stack.length, 0);
  assert.equal(popUndo(res.stack).strokes, null);
  let big = [];
  for (let i = 0; i < 150; i += 1) big = pushUndo(big, [i]);
  assert.equal(big.length, 100);
  assert.deepEqual(big[0], [50]);
});
