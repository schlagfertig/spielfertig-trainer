import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SIG, TIME_SIGS, accentAt, beatsPerBar, gridPerBeat, mixBar, readSig, MID_BOOST, SOFT } from "../src/lib/timeSig.js";
import { createMixClock, DEFAULT_MIX } from "../src/lib/clickMix.js";
import { EN } from "../src/lib/en.js";
import { EN2 } from "../src/lib/en2.js";

// Muster im Raster des einfachen Takts: bei 6/8 Achtel-Raster (3 Schritte je Schlag), sonst Schläge
const SYM = { strong: "S", mid: "m", weak: ".", soft: "s" };
const pattern = (sig, n, eighths = false) => Array.from({ length: n }, (_, i) => SYM[accentAt(sig, i, eighths)] || ".").join("");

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
  assert.equal(beatsPerBar("6/8"), 2);
  assert.equal(gridPerBeat("6/8"), 3);
  assert.equal(gridPerBeat("4/4"), 1);
  // Wie bisher `beatN % 4 === 0`
  for (let i = 0; i < 20; i++) assert.equal(accentAt("4/4", i) === "strong", i % 4 === 0);
  assert.equal(accentAt("3/4", -3), "strong");
});

test("6/8 punktiert: ohne „Achtel dazu“ nur 1 (stark) und 4 (mittel), mit „Achtel dazu“ die Achtel 2, 3, 5, 6 leiser", () => {
  assert.equal(pattern("6/8", 12, false), "S..m..S..m..");
  assert.equal(pattern("6/8", 12, true), "SssmssSssmss");
  // 2/4, 3/4, 4/4: „Achtel dazu“ ändert nichts
  for (const sig of ["2/4", "3/4", "4/4"]) assert.equal(pattern(sig, 12, true), pattern(sig, 12, false));
  assert.ok(SOFT < 0.78 && SOFT > 0.2);
});

test("Taktart: Takt im Mix-Raster (16tel, 4 Schritte pro Klick)", () => {
  assert.deepEqual(mixBar("4/4"), { barSteps: 16, midStep: -1, eighths: false });
  assert.deepEqual(mixBar("2/4"), { barSteps: 8, midStep: -1, eighths: false });
  assert.deepEqual(mixBar("3/4"), { barSteps: 12, midStep: -1, eighths: false });
  assert.deepEqual(mixBar("6/8"), { barSteps: 8, midStep: 4, eighths: false });
  assert.deepEqual(mixBar("6/8", true), { barSteps: 8, midStep: 4, eighths: true });
  assert.deepEqual(mixBar("4/4", true), { barSteps: 16, midStep: -1, eighths: false });
});

// Mix-Uhr mit Fake-Audio: welche Ebenen laufen auf welchem 16tel-Schritt?
function runMix(sig, steps = 48, mix = { ...DEFAULT_MIX }, eighths = false) {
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
  clock.fill(ctx, steps * 0.25 - 0.001, bpm, mix, (t) => quarters.push(t), mixBar(sig, eighths));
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
  assert.deepEqual(strong("6/8", 48), [0, 8, 16, 24, 32, 40]);
});

test("Mix-Uhr: 6/8 – Schlag = punktiertes Viertel, mittlere Betonung auf dem 2. Schlag (Vier), Puls je Schlag", () => {
  const { calls, quarters } = runMix("6/8", 24);
  assert.equal(quarters.length, 6); // 6 Schläge in 24 Sechzehnteln = 3 Takte
  const q = 0.36 * 0.75 * 0.8;
  const at = (step) => calls.filter((c) => Math.round((c.t - 0.001) / 0.25) === step).map((c) => c.v);
  assert.ok(at(4).some((v) => Math.abs(v - q * MID_BOOST) < 1e-6), "mittlere Betonung auf der Vier");
  assert.ok(at(8).some((v) => Math.abs(v - q) < 1e-6), "neuer Takt: Viertel-Ebene normal");
  assert.equal(MID_BOOST > 1 && MID_BOOST <= 1.5, true);
  const r = runMix("4/4", 16);
  assert.ok(!r.calls.some((c) => Math.abs(c.v - q * MID_BOOST) < 1e-6));
});

// Zeiten aller Klicks (in Schlägen) und ihre Lautstärke
function mixEvents(sig, eighths, mix, steps = 24) {
  const { calls } = runMix(sig, steps, mix, eighths);
  const out = [];
  for (const c of calls) {
    const b = (c.t - 0.001); // Sekunden; Schlag = 1 s
    const l = out.find((e) => Math.abs(e.b - b) < 0.002);
    if (l) l.v = Math.max(l.v, c.v); else out.push({ b, v: c.v });
  }
  return out.sort((a, b) => a.b - b.b);
}

test("Mix-Uhr: 6/8 „Achtel dazu“ spielt die Achtel auf den Triolen-Positionen, ohne Doppel mit der Triolen-Ebene", () => {
  const base = { ...DEFAULT_MIX };
  const off = mixEvents("6/8", false, base);
  const on = mixEvents("6/8", true, base);
  const times = (ev) => ev.map((e) => Math.round(e.b * 3) / 3);
  assert.deepEqual([...new Set(times(off))], [0, 1, 2, 3, 4, 5]); // nur die Schläge (1 und 4)
  assert.deepEqual([...new Set(times(on))], [0, 1 / 3, 2 / 3, 1, 4 / 3, 5 / 3, 2, 7 / 3, 8 / 3, 3, 10 / 3, 11 / 3, 4, 13 / 3, 14 / 3, 5, 16 / 3, 17 / 3].map((x) => Math.round(x * 3) / 3));
  const soft = on.filter((e) => Math.abs(e.b * 3 - Math.round(e.b * 3)) < 0.002 && Math.round(e.b * 3) % 3 !== 0);
  assert.ok(soft.length > 0 && soft.every((e) => e.v < 0.36 * 0.75 * 0.8), "Achtel leiser als der Schlag");
  // Triolen-Ebene an + „Achtel dazu“: keine doppelten Klicks
  const tri = { ...DEFAULT_MIX, triplet: 60 };
  const both = mixEvents("6/8", true, tri);
  const triOnly = mixEvents("6/8", false, tri);
  assert.equal(both.length, triOnly.length);
  const keys = both.map((e) => Math.round(e.b * 300));
  assert.equal(new Set(keys).size, keys.length);
});

test("Taktart: Texte auf Englisch (British)", () => {
  const E = { ...EN, ...EN2 };
  assert.equal(E["sig|Takt"], "Time signature");
  assert.equal(E["6/8: Das Tempo zählt punktierte Viertel (1 und 4)."], "6/8: the tempo counts dotted crotchets (1 and 4).");
  assert.equal(E["Achtel dazu"], "Add quavers");
  assert.equal(EN["Takt"], "Bar"); // bestehende Übersetzung bleibt
});

// Spitzenwert des ersten Oszillators je Klang: beat 0.48*a, quarter 0.36*a
const peakOf = (voice, amp) => (voice === "beat" ? 0.48 : 0.36) * Math.min(1, amp);

test("6/8 mit „Achtel dazu“: drei klar getrennte Stufen 1 > 4 > Achtel (einfacher Takt)", async () => {
  const { MID_ACCENT } = await import("../src/lib/timeSig.js");
  const p1 = peakOf("beat", 1);                    // Eins: betonter Klang, voll
  const p4 = peakOf("beat", MID_ACCENT);           // Vier: betonter Klang, etwas leiser
  const ps = peakOf("quarter", 0.78 * SOFT);       // Achtel 2, 3, 5, 6
  assert.ok(p1 > p4 * 1.15, `1 deutlich über 4: ${p1} / ${p4}`);
  assert.ok(p4 > ps * 2.2, `4 deutlich über den Achteln: ${p4} / ${ps}`);
  // ohne Schalter bleibt die Vier wie bisher (Viertel-Klang, leicht angehoben)
  assert.ok(Math.abs(peakOf("quarter", 0.78 * MID_BOOST) - 0.351) < 0.001);
});

test("6/8 mit „Achtel dazu“: Mix-Uhr spielt die Vier mit dem betonten Klang, ohne Doppel", async () => {
  const { MID_ACCENT } = await import("../src/lib/timeSig.js");
  const mix = { ...DEFAULT_MIX };
  const on = mixEvents("6/8", true, mix, 24);
  const q = 0.75 * 0.8;
  const at = (b) => on.filter((e) => Math.abs(e.b - b) < 0.01).map((e) => e.v);
  // Vier = 2. Schlag jedes Takts (1 s je Schlag): betonter Klang 0.48 * quarterGain * MID_ACCENT
  const four = 0.48 * q * MID_ACCENT;
  assert.ok(at(1).some((v) => Math.abs(v - four) < 1e-6), "Vier betont " + at(1));
  assert.ok(at(3).some((v) => Math.abs(v - four) < 1e-6));
  // Eins: BEAT-Ebene 0.48*beatGain plus Viertel-Ebene
  const one = Math.max(...at(0));
  const soft = Math.max(...at(1 / 3));
  assert.ok(one > four * 1.15, `1 über 4: ${one} / ${four}`);
  assert.ok(four > soft * 2.2, `4 über Achtel: ${four} / ${soft}`);
  // ohne „Achtel dazu“: Vier wie bisher (Viertel-Klang × MID_BOOST)
  const off = mixEvents("6/8", false, mix, 24);
  assert.ok(off.filter((e) => Math.abs(e.b - 1) < 0.01).some((e) => Math.abs(e.v - 0.36 * q * MID_BOOST) < 1e-6));
  // keine doppelten Ereignisse
  const keys = on.map((e) => Math.round(e.b * 300));
  assert.equal(new Set(keys).size, keys.length);
});
