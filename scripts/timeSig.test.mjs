import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SIG, TIME_SIGS, accentAt, clicksPerBar, mixBar, readSig, MID_BOOST } from "../src/lib/timeSig.js";
import { createMixClock, DEFAULT_MIX } from "../src/lib/clickMix.js";
import { EN } from "../src/lib/en.js";
import { EN2 } from "../src/lib/en2.js";

const pattern = (sig, n) => Array.from({ length: n }, (_, i) => ({ strong: "S", mid: "m", weak: "." })[accentAt(sig, i)]).join("");

test("Taktart: Standard 4/4, ungültige Werte fallen auf 4/4", () => {
  assert.equal(DEFAULT_SIG, "4/4");
  assert.deepEqual(TIME_SIGS.map((s) => s.id), ["2/4", "3/4", "4/4", "6/8"]);
  for (const v of [undefined, null, "", "5/4", "44", 4, {}]) assert.equal(readSig(v), "4/4");
  for (const s of TIME_SIGS) assert.equal(readSig(s.id), s.id);
});

test("Taktart: Betonung pro Takt (Eins stark, 6/8 zusätzlich mittel auf der Vier)", () => {
  assert.equal(pattern("4/4", 8), "S...S...");
  assert.equal(pattern("2/4", 6), "S.S.S.");
  assert.equal(pattern("3/4", 7), "S..S..S");
  assert.equal(pattern("6/8", 12), "S..m..S..m..");
  assert.equal(clicksPerBar("6/8"), 6);
  // Wie bisher `beatN % 4 === 0`
  for (let i = 0; i < 20; i++) assert.equal(accentAt("4/4", i) === "strong", i % 4 === 0);
  assert.equal(accentAt("3/4", -3), "strong");
});

test("Taktart: Takt im Mix-Raster (16tel, 4 Schritte pro Klick)", () => {
  assert.deepEqual(mixBar("4/4"), { barSteps: 16, midStep: -1 });
  assert.deepEqual(mixBar("2/4"), { barSteps: 8, midStep: -1 });
  assert.deepEqual(mixBar("3/4"), { barSteps: 12, midStep: -1 });
  assert.deepEqual(mixBar("6/8"), { barSteps: 24, midStep: 12 });
});

// Mix-Uhr mit Fake-Audio: welche Ebenen laufen auf welchem 16tel-Schritt?
function runMix(sig, steps = 48, mix = { ...DEFAULT_MIX }) {
  const calls = [];
  const ctx = {
    currentTime: 0,
    createOscillator: () => ({ frequency: { setValueAtTime() {} }, connect() {}, start() {}, stop() {} }),
    createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime(v, t) { calls.push({ t, v }); } }, connect() {} }),
    destination: {},
  };
  const clock = createMixClock();
  clock.reset(0);
  const bpm = 60; // Klick = 1 s, 16tel = 0,25 s
  const quarters = [];
  clock.fill(ctx, steps * 0.25 - 0.001, bpm, mix, (t) => quarters.push(t), mixBar(sig));
  return { calls, quarters };
}

test("Mix-Uhr: Eins-Betonung (BEAT-Ebene) je Takt, 4/4 wie bisher", () => {
  const strong = (sig, steps) => {
    const { calls } = runMix(sig, steps);
    // BEAT-Ebene: Spitzenwert 0.48 * Ebene; Viertel-Ebene: 0.36 * Ebene -> unterscheidbar am Wert
    const beatPeak = 0.48 * 0.85 * 0.8;
    return [...new Set(calls.filter((c) => Math.abs(c.v - beatPeak) < 1e-6).map((c) => Math.round((c.t - 0.001) / 0.25)))];
  };
  assert.deepEqual(strong("4/4", 48), [0, 16, 32]);
  assert.deepEqual(strong("2/4", 48), [0, 8, 16, 24, 32, 40]);
  assert.deepEqual(strong("3/4", 48), [0, 12, 24, 36]);
  assert.deepEqual(strong("6/8", 48), [0, 24]);
});

test("Mix-Uhr: 6/8 hat auf der Vier einen dezent lauteren Viertel-Klick", () => {
  const { calls, quarters } = runMix("6/8", 24);
  assert.equal(quarters.length, 6); // jeder Klick = ein Puls
  const q = 0.36 * 0.75 * 0.8;
  const at = (step) => calls.filter((c) => Math.round((c.t - 0.001) / 0.25) === step).map((c) => c.v);
  assert.ok(at(4).some((v) => Math.abs(v - q) < 1e-6), "normaler Klick");
  assert.ok(at(12).some((v) => Math.abs(v - q * MID_BOOST) < 1e-6), "mittlere Betonung auf der Vier");
  assert.equal(MID_BOOST > 1 && MID_BOOST <= 1.5, true);
  // 4/4: keine mittlere Betonung
  const r = runMix("4/4", 16);
  assert.ok(!r.calls.some((c) => Math.abs(c.v - q * MID_BOOST) < 1e-6));
});

test("Taktart: Texte auf Englisch (British)", () => {
  const E = { ...EN, ...EN2 };
  assert.equal(E["sig|Takt"], "Time signature");
  assert.equal(E["6/8: Das Tempo zählt Achtel."], "6/8: the tempo counts eighth notes.");
  assert.equal(EN["Takt"], "Bar"); // bestehende Übersetzung bleibt
});
