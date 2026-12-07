// Android (Google Play Billing): Abo, Angebote, Texte. iOS-Verhalten bleibt unverändert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FULL_PRODUCT_ID, SUB_BASE_PLAN_ID, SUB_PRODUCT_ID, SUB_TRIAL_OFFER_ID, androidApp, iosApp, storeKind, subsApp,
} from "../src/lib/demo.js";
import {
  androidSubProduct, entitlementFromPurchases, priceFromProducts, subscriptionActive, transactionGrantsSub, yearlyPurchaseOptions,
} from "../src/lib/iap.js";
import { readFreeTrial, subscriptionOffer, trialCancelHint } from "../src/lib/subscriptionText.js";
import { ensureBillingPermission, ensureMediaPermissions, ensurePreferTrialOffer } from "./storeNative.mjs";
import { EN2 } from "../src/lib/en2.js";

const PT = { INAPP: "inapp", SUBS: "subs" };

function withPlatform(platform, fn) {
  const had = Object.prototype.hasOwnProperty.call(globalThis, "window");
  const prev = globalThis.window;
  globalThis.window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => platform } };
  try { return fn(); } finally {
    if (had) globalThis.window = prev; else delete globalThis.window;
  }
}

// So liefert Play Billing (Plugin 7.19.3) ein Abo-Kauf bzw. getPurchases: ohne Ablaufdatum, ohne isActive.
const playSub = (state = "1") => ({
  productIdentifier: SUB_PRODUCT_ID, transactionId: "tok", purchaseToken: "tok", purchaseState: state, isAcknowledged: true, willCancel: null,
});

test("IDs für die Play Console", () => {
  assert.equal(SUB_BASE_PLAN_ID, "yearly");
  assert.equal(SUB_TRIAL_OFFER_ID, "trial-14d");
  assert.match(SUB_BASE_PLAN_ID, /^[a-z0-9][a-z0-9-]{0,62}$/);
  assert.match(SUB_TRIAL_OFFER_ID, /^[a-z0-9][a-z0-9-]{0,62}$/);
});

test("Plattform: Web, iOS, Android", () => {
  assert.equal(storeKind(), "");
  assert.equal(subsApp(), false);
  withPlatform("ios", () => {
    assert.equal(storeKind(), "ios"); assert.equal(iosApp(), true); assert.equal(androidApp(), false); assert.equal(subsApp(), true);
  });
  withPlatform("android", () => {
    assert.equal(storeKind(), "android"); assert.equal(iosApp(), false); assert.equal(androidApp(), true); assert.equal(subsApp(), true);
  });
});

test("Android: Play-Abo ohne Ablaufdatum gilt, solange Google es liefert; offen (2) nicht", () => {
  withPlatform("android", () => {
    assert.equal(subscriptionActive(playSub("1")), true);
    assert.equal(subscriptionActive(playSub("2")), false);
    assert.equal(transactionGrantsSub(playSub("1")), true);
    assert.deepEqual(entitlementFromPurchases([playSub("1")]), { owned: true, via: "sub", until: null });
    // Vollversion hat Vorrang.
    assert.equal(entitlementFromPurchases([playSub("1"), { productIdentifier: FULL_PRODUCT_ID, purchaseState: "1" }]).via, "full");
  });
});

test("iOS/Web unverändert: ohne Ablaufdatum und isActive schaltet ein Abo nichts frei", () => {
  assert.equal(subscriptionActive(playSub("1")), false);
  withPlatform("ios", () => {
    assert.equal(subscriptionActive(playSub("1")), false);
    assert.equal(subscriptionActive({ productIdentifier: SUB_PRODUCT_ID, isActive: true }), true);
  });
});

test("Android: Abo-Kauf mit Basis-Abo, iOS ohne", () => {
  withPlatform("android", () => {
    assert.deepEqual(yearlyPurchaseOptions(PT), {
      productIdentifier: SUB_PRODUCT_ID, productType: "subs", quantity: 1, isConsumable: false, planIdentifier: "yearly",
    });
  });
  withPlatform("ios", () => {
    assert.equal("planIdentifier" in yearlyPurchaseOptions(PT), false);
  });
});

test("Android: Abo-Produkt aus Basis-Abo und Gratis-Angebot", () => {
  const base = { planIdentifier: SUB_PRODUCT_ID, identifier: "yearly", offerId: null, price: 4.99, priceString: "4,99 €", currencyCode: "EUR", title: "Jahresabo" };
  const trial = { planIdentifier: SUB_PRODUCT_ID, identifier: "yearly", offerId: "trial-14d", price: 0, priceString: "Kostenlos", currencyCode: "EUR" };
  const p = androidSubProduct([trial, base]);
  assert.equal(p.identifier, SUB_PRODUCT_ID);
  assert.equal(p.priceString, "4,99 €");
  assert.deepEqual(p.introductoryPrice, { price: 0, androidFreeOffer: true });
  assert.equal(priceFromProducts([p], { countryCode: "DE" }, SUB_PRODUCT_ID), "4,99 €");
  // Nur Basis-Abo (Nutzer hatte die Testphase schon): kein Gratis-Text.
  assert.equal(androidSubProduct([base]).introductoryPrice, null);
  assert.equal(androidSubProduct([]), null);
  assert.equal(androidSubProduct([{ planIdentifier: "fremd", identifier: "x", price: 1, priceString: "1 €" }]), null);
  // Nur ein Gratis-Eintrag ohne Preis: kein Preis erfinden.
  assert.equal(androidSubProduct([trial]), null);
});

test("Android: Texte nennen Google Play statt Apple, ohne erfundene Tageszahl", () => {
  const product = { identifier: SUB_PRODUCT_ID, priceString: "4,99 €", subscriptionPeriod: { numberOfUnits: 1, unit: 3 }, introductoryPrice: { price: 0, androidFreeOffer: true } };
  assert.deepEqual(readFreeTrial(product, "de"), { period: null, label: "" });
  const de = subscriptionOffer(product, "de", "4,99 €", "android");
  assert.equal(de.trial, true);
  assert.equal(de.trialLine, "Gratis-Testphase, danach 4,99 € pro Jahr");
  assert.equal(de.buyLabel, "Gratis testen");
  assert.match(de.cancelHint, /Google Play \(Abos\)/);
  const en = subscriptionOffer(product, "en", "€4.99", "android");
  assert.equal(en.trialLine, "Free trial, then €4.99 per year");
  for (const o of [de, en, subscriptionOffer(null, "de", null, "android"), subscriptionOffer(null, "en", null, "android")]) {
    assert.doesNotMatch(`${o.priceLine} ${o.trialLine} ${o.cancelHint}`, /Apple/);
  }
  assert.match(trialCancelHint("en", "", "android"), /Google Play/);
  // iOS-Standard unverändert.
  assert.match(subscriptionOffer(null, "de").priceLine, /Apple/);
  assert.match(trialCancelHint("de", "14 Tage"), /Apple-ID/);
});

test("Kaufseite: Android-Pflichttexte ohne Apple-EULA, übersetzt", () => {
  const src = readFileSync(new URL("../src/lib/Paywall.jsx", import.meta.url), "utf8");
  const android = src.slice(src.indexOf('if (store === "android")'), src.indexOf("  return (\n    <div className=\"paywall-legal\">"));
  assert.ok(android.length > 100);
  assert.doesNotMatch(android, /EULA|Apple/);
  assert.match(android, /Google Play/);
  const keys = [...android.matchAll(/\bt\("([^"]+)"\)/g)].map((m) => m[1]);
  const access = readFileSync(new URL("../src/lib/Access.jsx", import.meta.url), "utf8");
  keys.push(...[...access.matchAll(/\bt\("([^"]*Google[^"]*)"\)/g)].map((m) => m[1]));
  const en1 = readFileSync(new URL("../src/lib/en.js", import.meta.url), "utf8");
  assert.deepEqual(keys.filter((k) => !(k in EN2) && !en1.includes(`"${k}"`)), []);
});

test("Android-Manifest: Billing, Kamera und Mikrofon (Clip)", () => {
  const xml = '<?xml version="1.0"?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n</manifest>\n';
  const out = ensureMediaPermissions(ensureBillingPermission(xml));
  assert.match(out, /android\.permission\.CAMERA/);
  assert.match(out, /android\.permission\.RECORD_AUDIO/);
  assert.match(out, /android\.permission\.MODIFY_AUDIO_SETTINGS/);
  assert.match(out, /android\.hardware\.camera" android:required="false"/);
  assert.match(out, /com\.android\.vending\.BILLING/);
  assert.equal(ensureMediaPermissions(out), out);
});

test("Plugin 7.19.3: Gratis-Test-Angebot wird beim Abo bevorzugt", () => {
  const path = new URL("../node_modules/@capgo/native-purchases/android/src/main/java/ee/forgr/nativepurchases/NativePurchasesPlugin.java", import.meta.url);
  let java;
  try { java = readFileSync(path, "utf8"); } catch { return; } // ohne node_modules nichts zu prüfen
  const once = ensurePreferTrialOffer(java);
  assert.notEqual(once, null, "Anker im Plugin gefunden");
  assert.match(once, /getOfferId\(\) != null/);
  assert.equal(ensurePreferTrialOffer(once), once);
  assert.equal(ensurePreferTrialOffer("nichts"), null);
  const wf = readFileSync(new URL("../.github/workflows/android-aab.yml", import.meta.url), "utf8");
  assert.match(wf, /storeNative\.mjs android/);
  assert.match(wf, /require\('\.\/package\.json'\)\.version/);
});
