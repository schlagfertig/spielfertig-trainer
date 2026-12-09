// „Neu in Schlagfertig“: Versionsregel, Highlights, ein Start-Popup pro App-Start (Priorität).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideWhatsNew, minorKey, pickHighlights } from "../src/lib/whatsNew.js";
import { HIGHLIGHTS } from "../src/lib/changelog.js";
import { APP_VERSION } from "../src/lib/version.js";

const H = { "1.1": {}, "2.0": {} };

test("Version: package.json = APP_VERSION, Highlights für die aktuelle Minor-Version auf DE und EN", () => {
  assert.equal(JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version, APP_VERSION);
  const h14 = HIGHLIGHTS["1.4"];
  assert.ok(h14, "HIGHLIGHTS 1.4 fehlt");
  for (const l of ["de", "en"]) {
    assert.ok(h14[l].title && h14[l].lines.length && h14[l].go && h14[l].later, l);
  }
  assert.equal(h14.de.title, "Neu in Schlagfertig 1.4 🥁");
  assert.equal(h14.en.title, "New in Schlagfertig 1.4 🥁");
  assert.equal(h14.de.lines[0], "📓 Journal: Tagebuch, Hausaufgaben und Karteikasten - alles für dein Üben an einem Ort.");
  assert.equal(h14.en.lines[0], "📓 Journal: diary, homework and card box - everything for your practice in one place.");
  assert.equal(h14.de.go, "Zum Journal");
  assert.equal(h14.en.go, "Go to Journal");
  assert.equal(h14.action, "diary");
  assert.equal(h14.preset, undefined);

  const h = HIGHLIGHTS["1.5"];
  assert.ok(h, "HIGHLIGHTS 1.5 fehlt");
  assert.equal(h.native, true);
  assert.equal(h.action, undefined);
  for (const l of ["de", "en"]) {
    assert.ok(h[l].title && h[l].lines.length === 5 && h[l].go && h[l].later, l);
  }
  assert.equal(h.de.title, "Neu in Schlagfertig 1.5 🥁");
  assert.equal(h.en.title, "New in Schlagfertig 1.5 🥁");
  assert.equal(h.de.lines[0], "💳 Jahresabo: 14 Tage gratis, danach 4,99 € im Jahr. Die einmalige Vollversion gibt es weiter.");
  assert.equal(h.en.lines[0], "💳 Yearly subscription: 14 days free, then €4.99 a year. The one-off full version stays available.");
  assert.equal(h.de.go, "Alles klar");
  assert.equal(h.en.go, "Got it");
  assert.match(h.de.lines.join("\n"), /Mein Zugang/);
  assert.match(h.en.lines.join("\n"), /My access/);
  assert.match(h.de.lines.join("\n"), /Zufall/);
  assert.match(h.en.lines.join("\n"), /Random/);
  assert.match(h.de.lines.join("\n"), /Hand Control/);
  assert.match(h.en.lines.join("\n"), /Hand Control/);

  const h16 = HIGHLIGHTS["1.6"];
  assert.ok(h16, "HIGHLIGHTS 1.6 fehlt");
  assert.equal(h16.native, true);
  assert.equal(h16.action, undefined);
  for (const l of ["de", "en"]) {
    assert.ok(h16[l].title && h16[l].lines.length === 3 && h16[l].go && h16[l].later, l);
  }
  assert.equal(h16.de.title, "Neu in Schlagfertig 1.6 🥁");
  assert.equal(h16.en.title, "New in Schlagfertig 1.6 🥁");
  assert.match(h16.de.lines.join("\n"), /neue iOS/);
  assert.match(h16.en.lines.join("\n"), /latest iOS/);
  assert.match(h16.de.lines.join("\n"), /Kopfzeile/);
  assert.match(h16.en.lines.join("\n"), /header/);
  assert.match(h16.de.lines.join("\n"), /Tempo-Zahlen/);
  assert.match(h16.en.lines.join("\n"), /tempo figures/);
  assert.equal(h16.de.go, "Alles klar");
  assert.equal(h16.en.go, "Got it");
});

test("1.5 und 1.6 nur im Store- oder Native-Build, 1.4 bleibt überall", () => {
  const web = pickHighlights(HIGHLIGHTS, false);
  const nat = pickHighlights(HIGHLIGHTS, true);
  assert.ok(web["1.4"] && nat["1.4"]);
  assert.equal(web["1.5"], undefined);
  assert.ok(nat["1.5"]);
  assert.equal(web["1.6"], undefined);
  assert.ok(nat["1.6"]);
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.4.0", current: "1.5.0", highlights: web }), { show: false, record: "1.5.0" });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.4.0", current: "1.5.0", highlights: nat }), { show: true, record: null });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.5.0", current: "1.6.0", highlights: web }), { show: false, record: "1.6.0" });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.5.0", current: "1.6.0", highlights: nat }), { show: true, record: null });
});

test("minorKey", () => {
  assert.equal(minorKey("1.1.0"), "1.1");
  assert.equal(minorKey("10.02.3"), "10.2");
  assert.equal(minorKey("x"), "");
});

test("nur bei Minor/Major, nicht bei Patch, nicht beim ersten Start", () => {
  assert.deepEqual(decideWhatsNew({ lastSeen: "", current: "1.1.0", highlights: H }), { show: false, record: "1.1.0" });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.0.2", current: "1.1.0", highlights: H }), { show: true, record: null });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.1.0", current: "1.1.1", highlights: H }), { show: false, record: "1.1.1" });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.1.0", current: "1.1.0", highlights: H }), { show: false, record: null });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.9.4", current: "2.0.0", highlights: H }), { show: true, record: null });
  assert.deepEqual(decideWhatsNew({ lastSeen: "1.1.0", current: "1.2.0", highlights: H }), { show: false, record: "1.2.0" }); // ohne Highlights still
});

// Start-Popup mit nachgebautem Browser-Speicher
function fakeBrowser(store, search = "") {
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  globalThis.localStorage = ls;
  globalThis.window = { location: { search }, dispatchEvent() {}, addEventListener() {}, setTimeout };
  globalThis.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o?.detail; } };
}
let n = 0;
async function pick(store, search = "", opts) {
  fakeBrowser(store, search);
  if (opts?.native) globalThis.window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios" };
  const m = await import(`../src/lib/startModal.js?case=${n++}`);
  return { first: m.startModal(opts), again: m.startModal(opts), m };
}
const J = JSON.stringify;
// Ohne native Hülle bleibt 1.5 unsichtbar - wie im Web.
const WN = pickHighlights(HIGHLIGHTS, false)[minorKey(APP_VERSION)] ? "whatsnew" : null;

test("Start-Popup: Erfolg > Einwilligung > Neu; höchstens eins pro Start", async () => {
  // Update von 1.0 (Begrüßung schon gesehen), Einwilligung noch offen → erst Einwilligung, Neu beim nächsten Start
  const s = { "sf.v1.welcomeSeen": J({ seen: true }) };
  let r = await pick(s);
  assert.equal(r.first, "consent");
  assert.equal(r.again, "consent"); // gleiche Entscheidung, kein zweites Popup
  s["sf.v1.feedback"] = J({ consent: false });
  r = await pick(s);
  assert.equal(r.first, WN);
  r.m.markWhatsNewSeen();
  assert.equal((await pick(s)).first, null);
  // nicht gezeigter Erfolg geht vor
  s["sf.v1.feedback"] = J({ consent: true, thanks: { num: "SF-1234", shown: false } });
  s["sf.v1.lastVersion"] = J({ v: "1.0.2" });
  assert.equal((await pick(s)).first, "achievement");
  // Testhaken ?whatsnew=1
  assert.equal((await pick(s, "?whatsnew=1")).first, "whatsnew");
  // nicht auf der Startseite geöffnet → nichts
  assert.equal((await pick(s, "", { onHome: false })).first, null);
});

test("allererster Start: kein „Neu“-Popup, Version wird nur gemerkt", async () => {
  const s = { "sf.v1.feedback": J({ consent: false }) };
  const r = await pick(s);
  assert.equal(r.first, null);
  assert.equal(JSON.parse(s["sf.v1.lastVersion"]).v, APP_VERSION);
});

test("Erfolg mitten in der Sitzung: danach kein Start-Popup", async () => {
  fakeBrowser({ "sf.v1.welcomeSeen": J({ seen: true }) });
  const m = await import(`../src/lib/startModal.js?case=${n++}`);
  m.takeForAchievement();
  assert.equal(m.startModal(), null);
});

test("1.6 Neu-Popup nur mit nativer Hülle, nach Update von 1.5", async () => {
  const base = {
    "sf.v1.welcomeSeen": J({ seen: true }),
    "sf.v1.feedback": J({ consent: false }),
    "sf.v1.lastVersion": J({ v: "1.5.0" }),
  };
  const web = { ...base };
  const curWeb = pickHighlights(HIGHLIGHTS, false)[minorKey(APP_VERSION)];
  if (curWeb) {
    // Seit 1.7 gibt es auch im Web einen „Neu“-Eintrag (Songablauf).
    assert.equal((await pick(web)).first, "whatsnew");
  } else {
    assert.equal((await pick(web)).first, null);
    assert.equal(JSON.parse(web["sf.v1.lastVersion"]).v, APP_VERSION); // im Web nur merken, nicht zeigen
    assert.equal((await pick({ ...base })).m.currentHighlights(), null);
  }

  const nat = { ...base };
  const r = await pick(nat, "", { native: true });
  const cur = HIGHLIGHTS[minorKey(APP_VERSION)];
  if (cur) {
    assert.equal(r.first, "whatsnew");
    assert.equal(r.m.currentHighlights()?.de.title, `Neu in Schlagfertig ${minorKey(APP_VERSION)} 🥁`);
    assert.equal(JSON.parse(nat["sf.v1.lastVersion"] || "null")?.v, "1.5.0"); // erst merken, wenn das Popup gezeigt wurde
  } else {
    // Minor ohne eigenen „Neu“-Eintrag (z. B. 1.7): kein Popup, Version wird still gemerkt
    assert.equal(r.first, null);
    assert.equal(r.m.currentHighlights(), null);
  }
});
