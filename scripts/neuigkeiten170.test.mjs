import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGELOG, CHANGELOG_LATEST, HIGHLIGHTS, newsText, pickNewsVariant } from "../src/lib/changelog.js";
import { decideWhatsNew } from "../src/lib/whatsNew.js";

const day = CHANGELOG.find((d) => d.date === "2026-12-09");

test("Neuigkeiten 1.7.0: Eintrag vom 09.12.2026 steht oben, sechs Punkte, DE und EN", () => {
  assert.equal(CHANGELOG.find((d) => d.date === "2026-12-09")?.date, "2026-12-09");
  assert.ok(CHANGELOG_LATEST >= "2026-12-09");
  assert.equal(day.items.length, 6);
  for (const it of day.items) for (const k of ["de", "en"]) assert.ok(it[k].trim().length > 20, k);
  const de = day.items.map((i) => i.de).join("\n");
  const en = day.items.map((i) => i.en).join("\n");
  assert.match(de, /Songablauf/); assert.match(de, /Gesamtansicht/); assert.match(de, /Songablauf-Link einfügen/); assert.match(de, /Schlagfertig Live/); assert.match(de, /BPM/); assert.match(de, /Metronom/); assert.match(de, /Startseite anpassen/); assert.match(de, /Kurzansicht/); assert.match(de, /Click-Trainer/); assert.match(de, /6\/8/);
  assert.match(en, /Song structure/); assert.match(en, /overview/); assert.match(en, /Paste a song structure link/); assert.match(en, /Schlagfertig Live/); assert.match(en, /BPM/); assert.match(en, /Metronome/); assert.match(en, /Customise your home screen/); assert.match(en, /Compact view/); assert.match(en, /Click Trainer/); assert.match(en, /dotted crotchets/);
});

test("Neuigkeiten: Store-Fassung nennt die Vollversion, Web-Fassung nicht", () => {
  const song = day.items[0];
  assert.ok(song.store, "Store-Fassung fehlt");
  assert.doesNotMatch(newsText(song, "de", false), /Vollversion/);
  assert.doesNotMatch(newsText(song, "en", false), /full version/);
  assert.match(newsText(song, "de", true), /Teil der Vollversion/);
  assert.match(newsText(song, "en", true), /part of the full version/);
  // Einträge ohne Store-Fassung sind überall gleich
  for (const it of day.items.slice(1)) {
    assert.equal(newsText(it, "de", true), it.de);
    assert.equal(newsText(it, "en", false), it.en);
  }
});

test("„Neu in Schlagfertig 1.7“: Popup-Inhalt DE/EN, Web öffnet Songablauf, Store sagt „Alles klar“", () => {
  const web = pickNewsVariant(HIGHLIGHTS, false)["1.7"];
  const store = pickNewsVariant(HIGHLIGHTS, true)["1.7"];
  assert.equal(web.de.title, "Neu in Schlagfertig 1.7 🥁");
  assert.equal(web.en.title, "New in Schlagfertig 1.7 🥁");
  assert.equal(web.de.lines.length, 6);
  assert.equal(web.en.lines.length, 6);
  assert.equal(web.action, "songs");
  assert.equal(web.de.go, "Zum Songablauf");
  assert.equal(web.en.go, "Go to Song structure");
  assert.doesNotMatch(web.de.lines.join(" "), /Vollversion/);
  assert.equal(store.action, null, "Store: kein Sprung zum Songablauf (Gratis sähe sonst die Kaufseite)");
  assert.equal(store.de.go, "Alles klar");
  assert.equal(store.en.go, "Got it");
  assert.match(store.de.lines[0], /gehört der Songablauf zur Vollversion/);
  assert.match(store.en.lines[0], /part of the full version/);
  assert.equal(store.de.lines[1], web.de.lines[1]);
  assert.equal(store.de.lines[2], web.de.lines[2]);
  assert.equal(store.de.lines[3], "🥁 Metronom: Ein Tipp im Song startet das Metronom gleich im Song-Tempo.");
  assert.equal(web.de.lines[3], store.de.lines[3]);
  assert.match(web.en.lines[3], /Metronome/);
  assert.equal(store.en.lines[3], web.en.lines[3]);
  assert.match(web.de.lines[4], /Startseite anpassen/); assert.match(web.en.lines[4], /Customise your home screen/);
  assert.equal(store.de.lines[4], web.de.lines[4]); assert.equal(store.en.lines[4], web.en.lines[4]);
  assert.match(web.de.lines[5], /Click-Trainer.*6\/8.*punktierte Viertel/); assert.match(web.en.lines[5], /time signature.*dotted crotchets/);
  assert.equal(store.de.lines[5], web.de.lines[5]); assert.equal(store.en.lines[5], web.en.lines[5]);
});

test("„Neu“-Popup 1.7 erscheint nach einem Update von 1.6, nicht beim ersten Start", () => {
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.6.2", current: "1.7.0", highlights: HIGHLIGHTS }), { show: true, record: null });
  assert.deepEqual(decideWhatsNew({ lastSeen: "", current: "1.7.0", highlights: HIGHLIGHTS }), { show: false, record: "1.7.0" });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.7.0", current: "1.7.0", highlights: HIGHLIGHTS }), { show: false, record: null });
});

test("Ältere Popup-Einträge bleiben unverändert", () => {
  assert.equal(HIGHLIGHTS["1.4"].de.go, "Zum Journal");
  assert.equal(pickNewsVariant(HIGHLIGHTS, true)["1.4"], HIGHLIGHTS["1.4"]);
});
