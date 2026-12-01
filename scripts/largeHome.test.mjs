import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles-large.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");

test("styles-large.css wird nach styles-pointer.css geladen", () => {
  const a = main.indexOf('import "./styles-pointer.css"');
  const b = main.indexOf('import "./styles-large.css"');
  assert.ok(a >= 0 && b > a);
});

test("Große Startseite: jede Media-Query erst ab 768 px Breite (iPhone unverändert)", () => {
  const mqs = [...css.matchAll(/@media([^{]+)\{/g)].map((m) => m[1]);
  assert.ok(mqs.length >= 2);
  for (const q of mqs) {
    const w = Number((q.match(/min-width:\s*(\d+)px/) || [])[1] || 0);
    assert.ok(w >= 768, `zu klein: ${q}`);
  }
  assert.match(css, /\(orientation: landscape\) and \(min-width: 1024px\) and \(min-height: 600px\)/);
  assert.match(css, /\(orientation: portrait\) and \(min-width: 768px\) and \(min-height: 900px\)/);
});

test("Kachel-Raster: feste Mindestbreite, Kacheln wachsen nicht mit (feste Titelgröße)", () => {
  assert.match(css, /repeat\(auto-fill, minmax\(320px, 1fr\)\)/);
  assert.match(css, /\.home-menu > \.cards \{ display: contents; \}/);
  assert.doesNotMatch(css, /\dvw/);
});

test("Nur die Startseite: keine Übungs-/Werkbank-Regeln in Schritt 1", () => {
  assert.doesNotMatch(css, /sf-land|sf-dial|view-click|view-rudiments|ct-/);
});
