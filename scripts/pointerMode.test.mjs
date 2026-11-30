import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { modeFor } from "../src/lib/pointerMode.js";

const css = readFileSync(new URL("../src/styles-pointer.css", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const metro = readFileSync(new URL("../src/lib/metronome.jsx", import.meta.url), "utf8");

test("Maus schaltet in den Maus-Modus, Finger/Stift zurück, Unbekanntes ändert nichts", () => {
  assert.equal(modeFor("mouse", "touch"), "mouse");
  assert.equal(modeFor("touch", "mouse"), "touch");
  assert.equal(modeFor("pen", "mouse"), "touch");
  assert.equal(modeFor("", "mouse"), "mouse");
  assert.equal(modeFor(undefined, "touch"), "touch");
});

test("Markieren nur im Maus-Modus gesperrt, Eingabefelder bleiben markierbar", () => {
  assert.match(css, /html\.sf-mouse body \{[^}]*user-select:\s*none/s);
  assert.doesNotMatch(css.replace(/html\.sf-mouse[^{]*\{[^}]*\}/gs, ""), /user-select/); // keine Regel ohne sf-mouse
  assert.match(css, /html\.sf-mouse textarea,[^{]*\{[^}]*user-select:\s*text/s);
  assert.match(css, /html\.sf-mouse input,/);
});

test("Wird beim Start installiert und eingebunden", () => {
  assert.match(main, /import "\.\/styles-pointer\.css";/);
  assert.match(main, /installPointerMode\(\);/);
});

test("SpinDial: Maus-Greifen verhindert Markieren, Touch bleibt wie bisher", () => {
  assert.match(metro, /if \(e\.pointerType === "mouse"\) e\.preventDefault\(\);\s*e\.currentTarget\.setPointerCapture/);
});
