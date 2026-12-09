// Metronom aus dem Songablauf: Tempo-Übernahme, Grenzen 30–260, Knopf nur mit Tempo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { METRO_MAX, METRO_MIN, songMetroTempo } from "../src/lib/songMetro.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Metronom-Grenzen 30–260", () => {
  assert.equal(METRO_MIN, 30);
  assert.equal(METRO_MAX, 260);
});

test("Song-Tempo im Bereich wird übernommen", () => {
  assert.deepEqual(songMetroTempo(120), { bpm: 120, clamped: null });
  assert.deepEqual(songMetroTempo(30), { bpm: 30, clamped: null });
  assert.deepEqual(songMetroTempo(260), { bpm: 260, clamped: null });
  assert.deepEqual(songMetroTempo("96"), { bpm: 96, clamped: null });
});

test("Song-Tempo außerhalb wird auf die Grenze gestellt (mit Hinweis)", () => {
  assert.deepEqual(songMetroTempo(300), { bpm: 260, clamped: "high" });
  assert.deepEqual(songMetroTempo(400), { bpm: 260, clamped: "high" });
  assert.deepEqual(songMetroTempo(20), { bpm: 30, clamped: "low" });
  assert.deepEqual(songMetroTempo(29), { bpm: 30, clamped: "low" });
});

test("ohne Tempo kein Metronom-Knopf", () => {
  for (const v of [null, undefined, "", "abc", 0, -5, NaN, {}]) assert.equal(songMetroTempo(v), null, String(v));
});

test("Knopf im Editor neben dem Tempo und in der Gesamtansicht, nicht in der Import-Vorschau", () => {
  const src = read("../src/lib/Songablauf.jsx");
  assert.match(src, /className="sg-bpm-row"[\s\S]{0,300}<SongMetroButton bpm=\{song\.bpm\}/);
  assert.match(src, /<Overview song=\{song\} onMetro=\{/);
  assert.match(src, /\{onMetro \? <SongMetroButton/);
  // Import-Vorschau nutzt <Overview song={song} /> ohne onMetro
  assert.match(src, /<Overview song=\{song\} \/>/);
  const metro = read("../src/lib/SongMetronome.jsx");
  assert.match(metro, /if \(!songMetroTempo\(bpm\)\) return null;/);
});

test("Metronom-Fenster nutzt das Rad des Logo-Metronoms und ändert den Click-Trainer nicht", () => {
  const metro = read("../src/lib/SongMetronome.jsx");
  assert.match(metro, /import \{ MetronomeDial \} from "\.\/metronome\.jsx"/);
  assert.doesNotMatch(metro, /saveSession|startBpm/);
  const logo = read("../src/lib/LogoMetronome.jsx");
  assert.match(logo, /sf\.v1\.logoFound/); // Easter Egg unverändert
});

test("Hinweis-Texte auf Englisch vorhanden", () => {
  const en2 = read("../src/lib/en2.js");
  assert.match(en2, /"Metronom geht bis \{max\} BPM – auf \{max\} gestellt": "The metronome goes up to[ \u00a0]\{max\}[ \u00a0]BPM – set to[ \u00a0]\{max\}"/);
  assert.match(en2, /"Metronom geht ab \{min\} BPM – auf \{min\} gestellt": "The metronome starts at[ \u00a0]\{min\}[ \u00a0]BPM – set to[ \u00a0]\{min\}"/);
});
