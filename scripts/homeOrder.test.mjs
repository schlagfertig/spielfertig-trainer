import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME_TILE_IDS, isDefaultOrder, moveTile, normalizeOrder, parseHomeLayout } from "../src/lib/homeOrder.js";
import { EN } from "../src/lib/en.js";
import { EN2 } from "../src/lib/en2.js";

test("Startseite anpassen: ohne Speicherung Standard-Reihenfolge und Standardansicht", () => {
  for (const raw of [null, undefined, "x", 5, [], {}, { v: 2, order: ["archive"], compact: true }, { order: ["archive"] }]) {
    const l = parseHomeLayout(raw);
    assert.deepEqual(l.order, HOME_TILE_IDS);
    assert.equal(l.compact, false);
  }
});

test("Startseite anpassen: gespeicherte Reihenfolge und Kurzansicht werden gelesen", () => {
  const order = ["lexicon", ...HOME_TILE_IDS.filter((x) => x !== "lexicon")];
  const l = parseHomeLayout({ v: 1, order, compact: true });
  assert.deepEqual(l.order, order);
  assert.equal(l.compact, true);
  assert.equal(parseHomeLayout({ v: 1, order, compact: "ja" }).compact, false);
});

test("Startseite anpassen: unbekannte und doppelte Kacheln fallen weg", () => {
  const o = normalizeOrder(["archive", "gibt-es-nicht", 7, null, "archive", "click"]);
  assert.equal(new Set(o).size, o.length);
  assert.ok(o.every((id) => HOME_TILE_IDS.includes(id)));
  assert.equal(o.length, HOME_TILE_IDS.length);
  assert.ok(o.indexOf("archive") < o.indexOf("click"), "Reihenfolge der gespeicherten Kacheln bleibt");
});

test("Startseite anpassen: neue Kacheln kommen an ihrer Standard-Stelle dazu", () => {
  const known = ["a", "b", "c", "d"];
  // „c“ ist neu: steht im Standard hinter „b“
  assert.deepEqual(normalizeOrder(["d", "a", "b"], known), ["d", "a", "b", "c"]);
  // „c“ steht im Standard hinter „b“, auch wenn „b“ vorn steht
  assert.deepEqual(normalizeOrder(["b", "a", "d"], known), ["b", "c", "a", "d"]);
  // „a“ (ganz vorn im Standard) ist neu: vorn
  assert.deepEqual(normalizeOrder(["c", "b", "d"], known), ["a", "c", "b", "d"]);
  // alles neu: Standard
  assert.deepEqual(normalizeOrder([], known), known);
  // Songablauf (letzte Kachel) fehlt in alter Speicherung: hinter „Noten“
  const old = HOME_TILE_IDS.filter((x) => x !== "songs");
  assert.deepEqual(normalizeOrder(old), HOME_TILE_IDS);
});

test("Startseite anpassen: Kachel um eine Stelle schieben, an den Enden nichts", () => {
  const o = moveTile(HOME_TILE_IDS, "lexicon", -1);
  assert.equal(o.indexOf("lexicon"), HOME_TILE_IDS.indexOf("lexicon") - 1);
  assert.equal(o.length, HOME_TILE_IDS.length);
  assert.deepEqual(moveTile(HOME_TILE_IDS, "rudiments", -1), HOME_TILE_IDS);
  assert.deepEqual(moveTile(HOME_TILE_IDS, "songs", 1), HOME_TILE_IDS);
  assert.deepEqual(moveTile(HOME_TILE_IDS, "gibt-es-nicht", 1), HOME_TILE_IDS);
  assert.deepEqual(moveTile(HOME_TILE_IDS, "click", 0), HOME_TILE_IDS);
  assert.equal(isDefaultOrder(HOME_TILE_IDS), true);
  assert.equal(isDefaultOrder(o), false);
  assert.equal(isDefaultOrder(moveTile(o, "lexicon", 1)), true);
});

test("Startseite anpassen: unsichtbare Kacheln (z. B. Songablauf) werden übersprungen und behalten ihren Platz", () => {
  const vis = (id) => id !== "archive";
  // Songablauf (hinter dem unsichtbaren „Noten“) nach vorn: tauscht mit „Eigene Grooves“
  const o = moveTile(HOME_TILE_IDS, "songs", -1, vis);
  assert.equal(o.indexOf("songs"), HOME_TILE_IDS.indexOf("rhythm"));
  assert.equal(o.indexOf("rhythm"), HOME_TILE_IDS.length - 1);
  assert.equal(o.indexOf("archive"), HOME_TILE_IDS.indexOf("archive"));
});

test("Startseite anpassen: Texte auf Englisch (British)", () => {
  const E = { ...EN, ...EN2 };
  assert.equal(E["Anpassen"], "Customise");
  assert.equal(E["Kurzansicht"], "Compact view");
  assert.equal(E["Zurücksetzen"], "Reset to default");
  assert.equal(E["Fertig"], "Done");
  for (const k of ["Startseite anpassen", "Mit den Pfeilen schiebst du eine Kachel an eine andere Stelle.", "Nur Symbol und Titel, zwei Kacheln nebeneinander.", "{name} nach oben", "{name} nach unten", "{name} nach vorn", "{name} nach hinten"]) {
    assert.ok(E[k], k);
    assert.ok(!/ize|ization|color/.test(E[k]), E[k]);
  }
});
