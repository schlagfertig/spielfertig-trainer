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

// ---------- Notensystem (Schritt 2) ----------
import { DEFAULT_TIME_SIG, hasSketch, hasStaff, normalizeTimeSig, staffLayout, fitRect, frameToStored } from "../src/lib/songSketch.js";
import { packSong, unpackSong } from "../src/lib/songShare.js";

test("Taktart: Zähler 1–16, Nenner 2/4/8/16", () => {
  for (const v of ["4/4", "3/4", "6/8", "7/8", "5/4", "1/2", "16/16", " 7 / 8 "]) assert.ok(normalizeTimeSig(v), v);
  assert.equal(normalizeTimeSig(" 7 / 8 "), "7/8");
  for (const v of ["0/4", "17/4", "4/3", "4/1", "4/32", "abc", "4", "", 4, null, undefined, "4/4/4"]) assert.equal(normalizeTimeSig(v), null, String(v));
});

test("Notensystem: alte Skizzen ohne System bleiben unverändert", () => {
  const old = normalizeSketch({ r: 1.5, s: [[10, 20, 30, 40]] });
  assert.deepEqual(old, { r: 1.5, s: [[10, 20, 30, 40]] });
  assert.equal(hasStaff(old), false);
  assert.equal(hasSketch({ sketch: old }), true);
});

test("Notensystem: an/aus, Taktart und Bereich werden gespeichert und geprüft", () => {
  const sk = normalizeSketch({ r: 1, s: [[10, 20, 30, 40]], st: 1, ts: "7/8", f: [100, 0, 800, 1000] });
  assert.deepEqual(sk, { r: 1, s: [[10, 20, 30, 40]], st: 1, ts: "7/8", f: [100, 0, 800, 1000] });
  // ungültige Taktart fällt weg (Anzeige nimmt dann 4/4), ungültiger Bereich fällt weg
  const bad = normalizeSketch({ r: 1, s: [], st: 1, ts: "9/5", f: [0, 0, 10, 10] });
  assert.deepEqual(bad, { r: 1, s: [], st: 1 });
  assert.equal(staffLayout(bad).ts, null);
  assert.equal(DEFAULT_TIME_SIG, "4/4");
  // ohne System werden ts und f nicht gespeichert
  assert.deepEqual(normalizeSketch({ r: 1, s: [[1, 1]], ts: "3/4", f: [0, 0, 500, 500] }), { r: 1, s: [[1, 1]] });
  // nur System ohne Striche ist eine Skizze; ohne Striche und ohne System nicht
  assert.equal(hasSketch({ sketch: normalizeSketch({ r: 1, s: [], st: 1 }) }), true);
  assert.equal(normalizeSketch({ r: 1, s: [] }), null);
  // System aus: setSketch speichert ohne st
  const song = { id: "s", title: "T", artist: "", created: 1, updated: 1, parts: [{ id: "a", type: "verse", name: "", bars: 4, text: "", drums: "" }] };
  const withStaff = setSketch(song, "a", { r: 1, s: [], st: 1, ts: "6/8" });
  assert.equal(withStaff.parts[0].sketch.st, 1);
  assert.equal(setSketch(withStaff, "a", { r: 1, s: [[1, 2]] }).parts[0].sketch.st, undefined);
});

test("Notensystem: fünf Linien, mittig, Einrastpunkte auf Linien und Zwischenräumen", () => {
  const L = staffLayout({ r: 1, st: 1, ts: "7/8" });
  assert.equal(L.lines.length, 5);
  for (let i = 1; i < 5; i++) assert.ok(Math.abs(L.lines[i] - L.lines[i - 1] - L.gap) < 1e-9);
  assert.ok(Math.abs((L.lines[0] + L.lines[4]) / 2 - 500) < 1e-9, "mittig");
  assert.ok(L.x1 > 0 && L.x2 < 1000 && L.sigX > L.x1);
  assert.equal(L.snap.length, 11);
  for (const y of L.lines) assert.ok(L.snap.includes(y));
  assert.equal(L.ts, "7/8");
  // Bereich f: System liegt im Bereich
  const F = staffLayout({ r: 0.5, st: 1, f: [500, 0, 500, 1000] });
  assert.ok(F.x1 >= 500 && F.x2 <= 1000);
  // Einpassen wie bei den Strichen
  const m = fitRect(100, 200, 400, 200);
  assert.deepEqual(m, { x: 150, y: 0, w: 100, h: 200 });
  assert.equal(frameToStored({ x: 0, y: 0, w: 400, h: 200 }, 400, 200), null);
});

test("Teilen: Notensystem kommt mit, Version bleibt 1, alte Links ohne System gehen weiter", () => {
  const song = { title: "T", artist: "", parts: [
    { type: "verse", bars: 4, text: "", drums: "", sketch: { r: 1, s: [[10, 20, 30, 40]], st: 1, ts: "7/8", f: [100, 0, 800, 1000] } },
    { type: "chorus", bars: 4, text: "", drums: "", sketch: { r: 1, s: [[1, 2]] } },
    { type: "outro", bars: 2, text: "", drums: "", sketch: { r: 1, s: [], st: 1 } },
  ] };
  const packed = packSong(song, { sketches: true });
  assert.equal(packed[0], 1);
  assert.deepEqual(packed[3][0][5], [1, [[10, 20, 30, 40]], [1, "7/8", [100, 0, 800, 1000]]]);
  assert.deepEqual(packed[3][1][5], [1, [[1, 2]]]);
  const back = unpackSong(packed);
  assert.deepEqual(back.parts[0].sketch, song.parts[0].sketch);
  assert.deepEqual(back.parts[1].sketch, song.parts[1].sketch);
  assert.equal(back.parts[2].sketch.st, 1);
  // alte App liest nur r und s: Simulation
  const oldRead = normalizeSketch({ r: packed[3][0][5][0], s: packed[3][0][5][1] });
  assert.deepEqual(oldRead, { r: 1, s: [[10, 20, 30, 40]] });
  // ohne Skizzen im Link kein System
  assert.equal(packSong(song, { sketches: false })[3][0][5], undefined);
});

// ---------- Notenkopf-Stempel (Schritt 3) ----------
import { eraseHeads, hasHeads, headViewY, nearestSnap } from "../src/lib/songSketch.js";

test("Notenköpfe: gespeichert als Daten, Ungültiges fällt weg, alte Skizzen bleiben gleich", () => {
  const sk = normalizeSketch({ r: 0.5, s: [[10, 20, 30, 40]], st: 1, ts: "7/8", n: [
    { t: "drum", x: 200, y: 500, p: 4 },
    { t: "cymbal", x: 300, y: 100, p: null },
    { t: "x", x: 1, y: 1 },
    { t: "drum", x: 2000, y: 1 },
  ] });
  assert.deepEqual(sk.n, [{ t: "drum", x: 200, y: 500, p: 4 }, { t: "cymbal", x: 300, y: 100, p: null }]);
  assert.ok(hasHeads(sk));
  // nur Köpfe ohne Striche ist eine Skizze
  const only = normalizeSketch({ r: 1, s: [], n: [{ t: "drum", x: 5, y: 5, p: null }] });
  assert.equal(only.n.length, 1);
  assert.ok(hasSketch({ sketch: only }));
  // alte Skizze ohne Köpfe: kein n
  assert.equal("n" in normalizeSketch({ r: 1, s: [[1, 2]] }), false);
});

test("Notenköpfe: Einrasten auf Linie oder Zwischenraum", () => {
  const sk = { r: 0.5, st: 1 };
  const L = staffLayout(sk);
  assert.equal(L.snap.length, 11);
  // mittlere Linie
  const mid = nearestSnap(L, L.lines[2]);
  assert.equal(L.snap[mid], L.lines[2]);
  // knapp neben einem Zwischenraum
  const space = (L.lines[1] + L.lines[2]) / 2;
  assert.equal(L.snap[nearestSnap(L, space + L.gap * 0.2)], space);
  const hd = { t: "drum", x: 100, y: 0, p: mid };
  assert.equal(headViewY(sk, hd), L.lines[2]);
  // ohne System gilt die freie Höhe
  assert.equal(headViewY({ r: 0.5 }, { t: "drum", x: 1, y: 400, p: null }), 200);
});

test("Notenköpfe: Radierer trifft Köpfe in der Nähe", () => {
  const heads = [{ t: "drum", x: 100, y: 100, p: null }, { t: "cymbal", x: 300, y: 100, p: null }];
  const left = eraseHeads(heads, [104, 96], [104, 96], 20);
  assert.equal(left.length, 1);
  assert.equal(left[0].t, "cymbal");
  assert.equal(eraseHeads(heads, [200, 100], [200, 100], 20), heads);
  // Wischen von links nach rechts trifft beide
  assert.equal(eraseHeads(heads, [90, 100], [310, 100], 20).length, 0);
});

test("Teilen: Notenköpfe kommen mit, Version bleibt 1, ältere Apps lesen nur die Striche", () => {
  const song = { title: "T", artist: "", parts: [
    { type: "verse", bars: 4, text: "", drums: "", sketch: { r: 0.5, s: [[10, 20, 30, 40]], st: 1, ts: "7/8", n: [{ t: "drum", x: 200, y: 500, p: 4 }, { t: "cymbal", x: 300, y: 120, p: 1 }] } },
    { type: "chorus", bars: 4, text: "", drums: "", sketch: { r: 1, s: [], n: [{ t: "cymbal", x: 50, y: 60, p: null }] } },
  ] };
  const packed = packSong(song, { sketches: true });
  assert.equal(packed[0], 1);
  assert.deepEqual(packed[3][0][5][2][3], [[0, 200, 500, 4], [1, 300, 120, 1]]);
  const back = unpackSong(packed);
  assert.deepEqual(back.parts[0].sketch.n, song.parts[0].sketch.n);
  assert.deepEqual(back.parts[1].sketch.n, song.parts[1].sketch.n);
  const oldRead = normalizeSketch({ r: packed[3][0][5][0], s: packed[3][0][5][1] });
  assert.deepEqual(oldRead, { r: 0.5, s: [[10, 20, 30, 40]] });
});
