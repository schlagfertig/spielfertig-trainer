import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXPLORER_MQ, isExplorer, EXPLORER_ITEMS } from "../src/lib/explorer.js";

test("Explorer nur auf großen Querformat-Bildschirmen", () => {
  assert.equal(EXPLORER_MQ, "(orientation: landscape) and (min-width: 1024px) and (min-height: 600px)");
  assert.equal(isExplorer(1440, 900), true);   // Mac
  assert.equal(isExplorer(1920, 1080), true);  // Mac groß
  assert.equal(isExplorer(1180, 820), true);   // iPad quer
  assert.equal(isExplorer(1366, 1024), true);  // iPad Pro quer
  assert.equal(isExplorer(820, 1180), false);  // iPad hochkant: wie bisher
  assert.equal(isExplorer(390, 844), false);   // iPhone
  assert.equal(isExplorer(844, 390), false);   // iPhone quer
  assert.equal(isExplorer(932, 430), false);   // iPhone quer groß
});

test("Seitenleiste: alle Bereiche der Startseite, Heute zuerst, keine doppelt", () => {
  const ids = EXPLORER_ITEMS.map((x) => x.id);
  assert.equal(ids[0], "home");
  for (const id of ["rudiments", "dice", "click", "pyramid", "stick", "rhythm", "diary", "archive", "lexicon"]) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length);
});

test("Übergang: Gleiten aus der Leiste (ohne Filter) mit Fallback für reduzierte Bewegung, Logo-Metronom in der Leiste", () => {
  const css = readFileSync(new URL("../src/styles-explorer.css", import.meta.url), "utf8");
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(css, /@keyframes sfxSlideIn/);
  assert.doesNotMatch(css, /sfxGenie/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /backdrop-filter: blur/);
  assert.match(app, /className="sfx-side"[\s\S]*<LogoMetronome \/>/);
});

test("Fertigstellung: Zurück aus, Vollbild über <body>, Zeilen in Hand Control, zwei Rudiments", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles-explorer.css", import.meta.url), "utf8");
  const fs = readFileSync(new URL("../src/lib/FullScreen.jsx", import.meta.url), "utf8");
  const arch = readFileSync(new URL("../src/embedded/Archive.jsx", import.meta.url), "utf8");
  const stick = readFileSync(new URL("../src/embedded/StickControl.jsx", import.meta.url), "utf8");
  const rud = readFileSync(new URL("../src/embedded/RudimentTrainer.jsx", import.meta.url), "utf8");
  assert.match(app, /explorer \? null : \(\s*<button className="ghost top-back"/);
  assert.match(fs, /createPortal\(/);
  assert.match(arch, /<FullScreen><FullView/);
  assert.match(arch, /<FullScreen><PreviewDialog/);
  assert.match(rud, /<FullScreen><PrintDialog/);
  assert.match(stick, /className=\{swapFade \? "stick-rows hc-swap-out" : "stick-rows"\}/);
  assert.match(stick, /"stick-row now"/);
  assert.match(css, /\.stick-row\.now \{[^}]*rgba\(92, 200, 184, 0\.16\)/);
  assert.match(stick, /box\.scrollTo\(/);
  assert.match(rud, /"staff-card rud-card2"/);
  assert.match(rud, /svgId="rud-pair"/);
  // Easter Egg: Leiste ändert ihre Höhe nicht mehr
  assert.doesNotMatch(css, /logo-metro\.open \{ min-height/);
  assert.match(css, /\.sfx-portal \{ position: relative; z-index: 90; \}/);
});

test("Hand Control Vollbild: Knopf, Esc, Leiste gleitet weg, größere Zeilen", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles-explorer.css", import.meta.url), "utf8");
  const fs = readFileSync(new URL("../src/lib/FullScreen.jsx", import.meta.url), "utf8");
  assert.match(app, /sfx-full-btn/);
  assert.match(app, /e\.key !== "Escape"/);
  assert.match(app, /wide=\{explorer && hcFull\}/);
  assert.match(fs, /export function FullScreenIcon/);
  assert.match(css, /\.sfx\.sf-hc-full \.sfx-side/);
  assert.match(css, /\.sfx\.sf-hc-full \.sfx-stage \{ left: 0; \}/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.sfx\.sf-hc-full \.stick-wrap\.hc-rows \.stick-row svg/);
});

test("Hand Control ohne Zahlenleiste, Rudiments-Schritte nur am Mac", () => {
  const stick = readFileSync(new URL("../src/embedded/StickControl.jsx", import.meta.url), "utf8");
  const rud = readFileSync(new URL("../src/embedded/RudimentTrainer.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles-explorer.css", import.meta.url), "utf8");
  assert.doesNotMatch(stick, /<NavScrub/);
  assert.match(stick, /PracticeClip inline/);
  assert.match(stick, /const rows = true;/);
  assert.match(rud, /useMac/);
  assert.match(rud, /"Vorheriges Rudiment"/);
  assert.match(rud, /mac \? null : \(\s*<NavScrub/);
  assert.match(css, /html\.sf-mac \.page\.tool\.view-rudiments/);
});

test("Hand Control Fokus-Modus: größere aktuelle Kachel, abgestufte nächste, kein stray )}", () => {
  const stick = readFileSync(new URL("../src/embedded/StickControl.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles-explorer.css", import.meta.url), "utf8");
  assert.match(stick, /hc-focus/);
  assert.match(stick, /focus-0/);
  assert.match(stick, /rowLetterSize/);
  assert.match(css, /\.stick-wrap\.hc-focus \.stick-row\.focus-0/);
  assert.match(css, /filter: blur/);
  const list = stick.slice(stick.indexOf("stick-rows"), stick.indexOf("stick-done"));
  assert.doesNotMatch(list, /\n\s*\)}\s*\n/);
});

test("Hand Control letzter Durchgang: Takt gleitet nach oben, Wechsel blendet die Liste", () => {
  const stick = readFileSync(new URL("../src/embedded/StickControl.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles-explorer.css", import.meta.url), "utf8");
  assert.match(stick, /scheduleExerciseSwap/);
  assert.match(stick, /hc-takt/);
  assert.match(stick, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.hc-takt\.is-up/);
  assert.match(css, /translateY\(-0\.85em\)/);
  assert.match(css, /\.stick-rows\.hc-swap-out/);
  assert.match(css, /prefers-reduced-motion: reduce[^{]*\{[^}]*\.hc-takt/);
});
