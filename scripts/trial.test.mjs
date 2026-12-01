import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FULL_PRODUCT_ID, SUB_PRODUCT_ID, TRIAL_DAYS, TRIAL_PRODUCT_ID, startAppTrial, trialUnlockValid,
} from "../src/lib/demo.js";
import {
  buyTrial, canStartTrial, entitlementDetail, entitlementFromPurchases, hadSubscription, hadTrialProduct,
  ownsActiveTrial, trialActive, trialOfferFromPurchases, trialStartMs, trialUntil, trialUntilMs,
  transactionGrantsTrial,
} from "../src/lib/iap.js";
import { accessStatus } from "../src/lib/accessText.js";
import { trialDaysLeft, trialLengthLabel, trialRemainingLine, trialStartCopy } from "../src/lib/trialText.js";
import { EN2 } from "../src/lib/en2.js";

const NOW = Date.parse("2026-12-01T10:00:00Z");
const startIso = "2026-11-22T10:00:00Z"; // 9 days before NOW
const START = Date.parse(startIso);
const UNTIL = START + TRIAL_DAYS * 864e5; // 2026-12-06T10:00:00Z
const trialTx = (extra = {}) => ({
  transactionId: "t1",
  productIdentifier: TRIAL_PRODUCT_ID,
  purchaseDate: startIso,
  ...extra,
});
const subTx = (extra = {}) => ({
  transactionId: "s1",
  productIdentifier: SUB_PRODUCT_ID,
  expirationDate: "2027-11-17T12:00:00Z",
  isActive: true,
  ...extra,
});
const fullTx = { productIdentifier: FULL_PRODUCT_ID, transactionId: "f1" };

test("Produkt-ID und Dauer nur an einer Stelle", () => {
  assert.equal(TRIAL_PRODUCT_ID, "de.schlagfertig.control.trial14");
  assert.equal(TRIAL_DAYS, 14);
  const srcDir = new URL("../src/", import.meta.url);
  const demo = readFileSync(new URL("../src/lib/demo.js", import.meta.url), "utf8");
  assert.equal((demo.match(/de\.schlagfertig\.control\.trial14/g) || []).length, 1);
  for (const f of ["../src/lib/iap.js", "../src/lib/Paywall.jsx", "../src/lib/Access.jsx", "../src/lib/trialText.js", "../src/App.jsx"]) {
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /control\.trial14/);
  }
});

test("Testphase: Start- und Enddatum aus dem Beleg", () => {
  assert.equal(trialStartMs(trialTx()), START);
  assert.equal(trialStartMs(trialTx({ originalPurchaseDate: "2026-11-20T10:00:00Z" })), Date.parse("2026-11-20T10:00:00Z"));
  assert.equal(trialUntilMs(trialTx()), UNTIL);
  assert.equal(trialStartMs({ productIdentifier: TRIAL_PRODUCT_ID }), null);
  assert.equal(trialUntilMs({ productIdentifier: TRIAL_PRODUCT_ID }), null);
});

test("Testphase aktiv, abgelaufen, widerrufen", () => {
  assert.equal(trialActive(trialTx(), NOW), true);
  assert.equal(ownsActiveTrial([trialTx()], NOW), true);
  assert.equal(trialUntil([trialTx()], NOW), UNTIL);
  assert.equal(transactionGrantsTrial(trialTx(), NOW), true);
  // genau am Ende nicht mehr
  assert.equal(trialActive(trialTx(), UNTIL), false);
  assert.equal(trialActive(trialTx({ purchaseDate: "2026-11-01T10:00:00Z" }), NOW), false);
  assert.equal(trialActive(trialTx({ revocationDate: "2026-11-23T00:00:00Z" }), NOW), false);
  assert.equal(trialActive(trialTx({ purchaseState: "2" }), NOW), false);
  assert.equal(transactionGrantsTrial({ productIdentifier: FULL_PRODUCT_ID, purchaseDate: startIso }, NOW), false);
  assert.equal(transactionGrantsTrial(null, NOW), false);
});

test("Freischaltung: Vollversion vor Abo vor Testphase", () => {
  assert.deepEqual(entitlementFromPurchases([trialTx()], NOW), { owned: true, via: "trial", until: UNTIL });
  assert.equal(entitlementFromPurchases([trialTx({ purchaseDate: "2026-11-01T10:00:00Z" })], NOW).owned, false);
  assert.equal(entitlementFromPurchases([subTx(), trialTx()], NOW).via, "sub");
  assert.equal(entitlementFromPurchases([fullTx, subTx(), trialTx()], NOW).via, "full");
  assert.deepEqual(entitlementDetail([trialTx()], NOW), { via: "trial", until: UNTIL, started: START });
});

test("Keine zweite Testphase nach Vollversion, Abo oder bereits genutzter Phase", () => {
  assert.equal(canStartTrial([]), true);
  assert.equal(canStartTrial(null), true);
  assert.equal(canStartTrial([trialTx()]), false);
  assert.equal(canStartTrial([trialTx({ purchaseDate: "2026-11-01T10:00:00Z" })]), false);
  assert.equal(hadTrialProduct([trialTx({ purchaseDate: "2026-11-01T10:00:00Z" })]), true);
  assert.equal(canStartTrial([fullTx]), false);
  assert.equal(canStartTrial([subTx()]), false);
  assert.equal(hadSubscription([subTx({ isActive: false, expirationDate: "2026-01-01T00:00:00Z", isTrialPeriod: true })]), true);
  assert.equal(canStartTrial([subTx({ isActive: false, expirationDate: "2026-01-01T00:00:00Z", isTrialPeriod: true })]), false);
  assert.deepEqual(trialOfferFromPurchases([]), { eligible: true, used: false });
  assert.deepEqual(trialOfferFromPurchases([trialTx()]), { eligible: false, used: true });
  assert.deepEqual(trialOfferFromPurchases([subTx()]), { eligible: false, used: false });
});

test("trialUnlockValid: nach Ablauf nicht mehr frei, ohne Datum nicht frei", () => {
  assert.equal(trialUnlockValid("full", { via: "full" }, NOW), true);
  assert.equal(trialUnlockValid("sub", { via: "sub", until: UNTIL }, NOW), true);
  assert.equal(trialUnlockValid("trial", { via: "trial", until: UNTIL }, NOW), true);
  assert.equal(trialUnlockValid("trial", { via: "trial", until: NOW }, NOW), false);
  assert.equal(trialUnlockValid("trial", { via: "trial", until: START }, NOW), false);
  assert.equal(trialUnlockValid("trial", null, NOW), false);
});

test("Texte: Dauer, Resttage, Aufklärung DE und britisches EN", () => {
  assert.equal(trialLengthLabel("de"), "14 Tage");
  assert.equal(trialLengthLabel("en"), "14 days");
  assert.equal(trialDaysLeft(UNTIL, NOW), 5);
  assert.equal(trialRemainingLine(UNTIL, "de", NOW), "Noch 5 Tage gratis");
  assert.equal(trialRemainingLine(UNTIL, "en", NOW), "5 days of your free trial left");
  assert.equal(trialRemainingLine(NOW + 12 * 3600 * 1000, "de", NOW), "Letzter Tag gratis");
  assert.equal(trialRemainingLine(NOW, "en", NOW), "Your free trial has ended.");
  const de = trialStartCopy("de", "12,99 €", "4,99 €");
  assert.match(de.lead, /14 Tage/);
  assert.match(de.lead, /endet von selbst/);
  assert.match(de.lead, /kein Abo/);
  assert.match(de.after, /12,99 €/);
  assert.match(de.after, /4,99 €/);
  assert.equal(de.startLabel, "Testphase starten");
  const en = trialStartCopy("en", "€12.99", "€4.99");
  assert.match(en.lead, /14 days/);
  assert.match(en.lead, /ends on its own/);
  assert.match(en.lead, /No subscription/);
  assert.match(en.after, /€12\.99/);
  assert.match(en.after, /€4\.99/);
  assert.equal(en.startLabel, "Start free trial");
  const joined = `${de.lead} ${de.after} ${de.legal} ${en.lead} ${en.after} ${en.legal}`;
  assert.doesNotMatch(joined, /\bcanceled\b/);
  assert.doesNotMatch(joined, /\bpractice\b/i);
});

test("Mein Zugang: eigene Testphase und Kostenlose Version", () => {
  const running = accessStatus({ unlocked: true, source: "trial", info: { via: "trial", until: UNTIL }, lang: "de", now: NOW });
  assert.equal(running.kind, "appTrial");
  assert.equal(running.title, "Gratis-Testphase");
  assert.equal(running.lines[0], "Noch 5 Tage gratis");
  assert.match(running.lines.join(" "), /6\.12\.2026/);
  const en = accessStatus({ unlocked: true, info: { via: "trial", until: UNTIL }, lang: "en", now: NOW });
  assert.equal(en.title, "Free trial");
  assert.match(en.lines.join(" "), /6 Dec 2026/);
  const free = accessStatus({ unlocked: false, lang: "de" });
  assert.equal(free.title, "Kostenlose Version");
  assert.equal(accessStatus({ unlocked: false, lang: "en" }).title, "Free version");
  const ended = accessStatus({ unlocked: false, lang: "de", trialUsed: true });
  assert.match(ended.lines[0], /beendet/);
  // Apples Intro am Abo bleibt ein eigener Status
  const apple = accessStatus({ unlocked: true, info: { via: "sub", until: UNTIL, trial: true, willCancel: false }, lang: "de" });
  assert.equal(apple.kind, "trial");
  assert.match(apple.title, /Jahresabo/);
});

test("Ohne native Hülle kein Start der Testphase", async () => {
  assert.deepEqual(await startAppTrial(), { ok: false, reason: "not-native", productId: TRIAL_PRODUCT_ID });
  assert.deepEqual(await buyTrial(), { ok: false, reason: "not-native", productId: TRIAL_PRODUCT_ID });
});

test("Verdrahtung: Kaufseite und Mein Zugang zeigen die Testphase, ohne fest eingebaute Dauer", () => {
  const paywall = readFileSync(new URL("../src/lib/Paywall.jsx", import.meta.url), "utf8");
  const access = readFileSync(new URL("../src/lib/Access.jsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(paywall, /startAppTrial/);
  assert.match(paywall, /trialStartCopy/);
  assert.match(paywall, /viaTrial/);
  assert.match(access, /startAppTrial/);
  assert.match(access, /kind === "appTrial"/);
  assert.match(app, /<Access[\s\S]*sub=\{storeSub\.product\}/);
  const noComments = (code) => code.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/.*$/, "")).join("\n");
  for (const code of [paywall, access]) {
    assert.doesNotMatch(noComments(code), /14 Tage|14 days|4,99|4\.99/);
  }
  assert.equal(EN2["Diese Testphase kannst du nur einmal nutzen."], "This free trial can only be used once.");
  assert.doesNotMatch(EN2["Diese Testphase kannst du nur einmal nutzen."], /\bcanceled\b/);
});
