import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHANGELOG, HIGHLIGHTS } from "../src/lib/changelog.js";
import { NEWS_MEDIA } from "../src/lib/newsMedia.js";
import { EN2 } from "../src/lib/en2.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Startseite-Film: Dateien für Deutsch und Englisch sind echte WebP, klein, der Film ist animiert", async () => {
  const { newsMediaFiles } = await import("./newsMediaAssets.mjs");
  const files = Object.fromEntries(newsMediaFiles().map((f) => [f.name, f.data]));
  const m = NEWS_MEDIA.home;
  for (const l of ["de", "en"]) {
    const film = files[`${m.file}-${l}.webp`];
    const still = files[`${m.file}-${l}-still.webp`];
    for (const [n, d] of [["Film", film], ["Standbild", still]]) {
      assert.ok(d, `${l} ${n} fehlt`);
      assert.equal(d.subarray(0, 4).toString(), "RIFF", `${l} ${n}`);
      assert.equal(d.subarray(8, 12).toString(), "WEBP", `${l} ${n}`);
      assert.ok(d.length > 1000 && d.length < 300 * 1024, `${l} ${n}: ${d.length} Byte`);
    }
    assert.ok(film.includes("ANIM"), `${l}: Film ist animiert`);
    assert.ok(!still.includes("ANIM"), `${l}: Standbild ist ein Einzelbild`);
  }
});

test("Startseite-Film: Alt-Text auf Deutsch und Englisch", () => {
  const m = NEWS_MEDIA.home;
  assert.ok(m.alt.length > 20);
  assert.ok(EN2[m.alt] && EN2[m.alt] !== m.alt, "englischer Alt-Text fehlt");
});

test("Startseite-Film: nur bei der Zeile „Startseite anpassen“ (Popup und Liste)", () => {
  const h = HIGHLIGHTS["1.7"];
  assert.deepEqual(Object.keys(h.media), ["4"]);
  for (const v of [h, h.store]) {
    for (const l of ["de", "en"]) assert.ok(v[l].lines[4].startsWith("🏠"), `${l}: Zeile 4 ist die Startseite`);
  }
  const mit = CHANGELOG.flatMap((d) => d.items).filter((it) => it.media);
  assert.equal(mit.length, 1);
  assert.equal(mit[0].media, "home");
  assert.match(mit[0].de, /^Startseite anpassen/);
});

test("Startseite-Film: lazy, ohne Autoplay-Tricks, Standbild bei „Bewegung reduzieren“", () => {
  const src = read("src/lib/NewsMedia.jsx");
  assert.match(src, /loading="lazy"/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(src, /^import .*\.webp/m, "Datei darf nicht ins App-Paket");
});

test("Popup-Logik bleibt unberührt: whatsNew.js ohne Bezug zum Film", () => {
  assert.doesNotMatch(read("src/lib/whatsNew.js"), /media|NewsMedia/);
});
