import { isTestIgnoreFullActive } from "./storeEnv.js";
// Store-Freemium (Tom, 2026-10-24). Einmalig, kein Abo. Anzeige: der lokalisierte
// Store-String (priceString / localizedPrice). Ohne Produkt: fallbackPrice.
// Web und Test: DEMO_ON aus, volle App. Store-Build (CAPACITOR=1 → __SF_STORE__, wie feedbackClient.js)
// und native Hülle: DEMO_ON an, Sperren unten.
// Store-IAP hängt an purchaseFullVersion (@capgo/native-purchases, src/lib/iap.js).
// Einmal-Kauf, nicht verbrauchbar. Die Produkt-ID steht nur in FULL_PRODUCT_ID.
// Paket-ID bleibt de.schlagfertig.app. Dieselbe Produkt-ID für StoreKit 2 und Play Billing.
// Code aus der Stunde nur im Tester-Build (VITE_SF_TESTER_BUILD=1 → __SF_TESTER__).
// Im echten Store-Build gibt es den Code nicht (Apple Guideline 3.1.1).

/* global __SF_STORE__, __SF_TESTER__ */
function storeBuild() {
  try {
    return typeof __SF_STORE__ !== "undefined" && __SF_STORE__ === true;
  } catch {
    return false;
  }
}
function nativeShell() {
  try {
    return typeof window !== "undefined" && !!window.Capacitor?.isNativePlatform?.();
  } catch {
    return false;
  }
}
export function nativeApp() {
  return nativeShell();
}
// Jahresabo gibt es nur in der iOS-App (Android folgt später, dort gibt es das Produkt noch nicht).
export function iosApp() {
  try {
    return nativeShell() && window.Capacitor?.getPlatform?.() === "ios";
  } catch {
    return false;
  }
}

// Live-Check, nicht nur der einmalig gesetzte DEMO_ON-Wert (Tests, Neu-Popup).
export function demoOnNow() {
  return storeBuild() || nativeShell();
}
export const DEMO_ON = demoOnNow();
const KEY = "sf-unlocked";
export const DEMO_PRICE = "12,99 €";
// Web, offline, oder der Store liefert keinen brauchbaren Preis für dieses Storefront.
export function fallbackPrice(lang) {
  return lang === "en" ? "€12.99" : DEMO_PRICE;
}
export const PAYWALL_EVENT = "sf-paywall";
// Einmal-Kauf der vollen App (App Store Connect, nicht verbrauchbar). Nur diese eine Stelle.
export const FULL_PRODUCT_ID = "de.schlagfertig.control.full";
// Jahresabo (auto-renewable, Gruppe „Schlagfertig Vollzugang“).
// Vollversion ODER aktives Abo ODER eine laufende App-Testphase schaltet dasselbe frei.
// Preis und Abo-Dauer kommen aus dem Store. Eine Apple-Einführungsphase am Abo liest die App weiter,
// falls sie in App Store Connect noch steht; die eigene Testphase hängt am Produkt unten.
export const SUB_PRODUCT_ID = "de.schlagfertig.control.yearly";
// Kostenlose 14-Tage-Testphase (nicht verbrauchbar, Preis 0). Name in App Store Connect: „14-day Trial“ / „14-Tage-Testphase“.
export const TRIAL_PRODUCT_ID = "de.schlagfertig.control.trial14";
export const TRIAL_DAYS = 14;
// Apples Standard-Nutzungsbedingungen (EULA) für das Abo (App Review 3.1.2).
export const EULA_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
// Literal, damit der Store-Build das Code-Feld wegoptimiert (Guideline 3.1.1).
// true nur bei VITE_SF_TESTER_BUILD=1. Ohne das Flag (auch in node-Tests): false.
export const TESTER_UNLOCK = typeof __SF_TESTER__ !== "undefined" && __SF_TESTER__ === true;

// Frei bei Sperre: #1 Single Stroke Roll, #6 Double Stroke Open Roll,
// #16 Single Paradiddle, #20 Flam, #22 Flam Tap, #31 Drag.
export const FREE_RUDIMENTS = [1, 6, 16, 20, 22, 31];
export const FREE_RUDIMENT = FREE_RUDIMENTS[0];
export const FREE_STICK_MAX = 2; // Hand Control 1 und 2; 3–24 volle App
export const FREE_JOURNAL_N = 2; // Hausaufgaben und Karteikasten: die ersten zwei
// Pyramide: 4tel, 8tel, 16tel. Triole, Quintole, Sextole, Septole, 32tel = volle App.
export const FREE_PYRAMID_STAGES = ["q", "e", "s16"];
// Eigene Grooves: genau 1 Takt erstellen und üben. Mehr Takte und Speichern = volle App.
export const FREE_GROOVE_BARS = 1;

// Ansichten, die sich öffnen lassen. Innen kann trotzdem etwas gesperrt sein
// (NoClick, Rudiments außerhalb der sechs, schwerere Pyramiden-Stufen, Hand Control ab 3,
// Groove über 1 Takt, Speichern, …).
// Noten (archive) bleibt zu.
const FREE = new Set([
  "home", "first", "nostick", "click", "lexicon", "impressum", "datenschutz", "news", "zugang",
  "rudiments", "dice", "stick", "diary", "rhythm", "pyramid",
]);

// Ob eine gemerkte Testphase (Quelle „trial“) jetzt noch gilt. Rein, damit Tests ohne Store-Flag prüfen können.
export function trialUnlockValid(source, info, now = Date.now()) {
  if (source !== "trial") return true;
  const until = info && Number.isFinite(info.until) ? info.until : null;
  return until != null && until > now;
}

export function isUnlocked() {
  if (!DEMO_ON) return true;
  try {
    if (localStorage.getItem(KEY) !== "1") return false;
    // In der TestFlight-Sandbox darf der Schalter nur die Vollversion ausblenden.
    // Ohne erkannte Sandbox (Produktion, Web) gilt die Vorliebe nicht.
    if (isTestIgnoreFullActive() && unlockSource() !== "sub" && unlockSource() !== "trial") return false;
    if (!trialUnlockValid(unlockSource(), accessInfo())) return false;
    return true;
  } catch { return false; }
}

// Woher die Freischaltung kommt: "sub" (Jahresabo), "trial" (eigene 14-Tage-Testphase) oder "full" (Vollversion, eingelöster Code, älterer Stand ohne Eintrag).
// Abo und Testphase werden beim Zurückkehren in die App wieder zugesperrt, wenn sie abgelaufen sind. Die Vollversion bleibt offen.
const SRC_KEY = "sf-unlocked-src";
export function unlockSource() {
  try { return localStorage.getItem(SRC_KEY) || ""; } catch { return ""; }
}
// Details zum Zugang für „Mein Zugang“ (Abo-Ablauf, Verlängerung, Testphase). Kommt aus der letzten Store-Prüfung.
const ACCESS_KEY = "sf-access";
export function accessInfo() {
  try {
    const v = JSON.parse(localStorage.getItem(ACCESS_KEY) || "null");
    return v && typeof v === "object" ? v : null;
  } catch { return null; }
}
export function setAccessInfo(info) {
  try {
    if (info && typeof info === "object") localStorage.setItem(ACCESS_KEY, JSON.stringify(info));
    else localStorage.removeItem(ACCESS_KEY);
  } catch { /* ignore */ }
}

// Ob die eigene Testphase noch startbar ist bzw. schon genutzt wurde. Kommt aus der letzten Store-Prüfung.
const TRIAL_KEY = "sf-trial";
export function trialOffer() {
  try {
    const v = JSON.parse(localStorage.getItem(TRIAL_KEY) || "null");
    if (v && typeof v === "object") {
      return { eligible: v.eligible !== false, used: v.used === true };
    }
  } catch { /* ignore */ }
  return { eligible: true, used: false };
}
export function setTrialOffer(info) {
  try {
    if (info && typeof info === "object") localStorage.setItem(TRIAL_KEY, JSON.stringify({ eligible: info.eligible !== false, used: info.used === true }));
    else localStorage.removeItem(TRIAL_KEY);
  } catch { /* ignore */ }
}

export function setUnlockSource(src) {
  try {
    if (src) localStorage.setItem(SRC_KEY, src);
    else localStorage.removeItem(SRC_KEY);
  } catch { /* ignore */ }
}

// Echter Kauf und Wiederherstellen schreiben hierher (src/lib/iap.js).
// Der Code aus der Stunde schreibt das nur im Tester-Build.
export function setUnlocked(on) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else { localStorage.removeItem(KEY); localStorage.removeItem(SRC_KEY); localStorage.removeItem(ACCESS_KEY); }
  } catch { /* ignore */ }
}

export function freeView(view) {
  return FREE.has(view);
}

export function viewOpen(view, unlocked) {
  return !!unlocked || freeView(view);
}

export function canOpen(view) {
  if (!DEMO_ON) return true;
  return viewOpen(view, isUnlocked());
}

export function hourCodeMatches(code) {
  return String(code || "").trim().toLowerCase() === "sf-stunde";
}

// Im Store-Build immer false, auch wenn der Code stimmt (Guideline 3.1.1).
export function unlockCodeOk(code) {
  return TESTER_UNLOCK && hourCodeMatches(code);
}

// Haken für StoreKit (iOS) und Play Billing (Android). In der nativen Hülle öffnet das
// den System-Kaufdialog. Sonst kein Dialog und keine Freischaltung.
export async function purchaseFullVersion() {
  if (!nativeShell()) {
    return { ok: false, reason: "not-native", productId: FULL_PRODUCT_ID };
  }
  const { buyFullVersion } = await import("./iap.js");
  return buyFullVersion();
}

// Eigene 14-Tage-Testphase (nur iOS). Öffnet das kostenlose Store-Produkt, ohne Abo und ohne Verlängerung.
export async function startAppTrial() {
  if (!iosApp()) {
    return { ok: false, reason: "not-native", productId: TRIAL_PRODUCT_ID };
  }
  const { buyTrial } = await import("./iap.js");
  return buyTrial();
}

export function rudimentOpen(id, unlocked = isUnlocked()) {
  return !!unlocked || FREE_RUDIMENTS.includes(Number(id));
}

// Drucken nur für die sechs freien Rudiments. Andere Übungen und Notenblätter: volle App.
export function canPrintRudiment(id, unlocked = isUnlocked()) {
  return rudimentOpen(id, unlocked);
}

export function pyramidStageOpen(id, unlocked = isUnlocked()) {
  return !!unlocked || FREE_PYRAMID_STAGES.includes(id);
}

export function stickOpen(id, unlocked = isUnlocked()) {
  const n = Number(id);
  return !!unlocked || (n >= 1 && n <= FREE_STICK_MAX);
}

export function noClickOpen() {
  return isUnlocked();
}

// Genau ein Takt ist frei. 2–4 Takte gehören zur vollen App (Freischalt-Blatt, nicht still verwerfen).
export function grooveBarsOpen(n, unlocked = isUnlocked()) {
  const count = Number(n);
  return !!unlocked || (Number.isFinite(count) && count >= 1 && count <= FREE_GROOVE_BARS);
}

// Speichern, auch bei einem Takt, gehört zur vollen App.
export function grooveSaveOpen(unlocked = isUnlocked()) {
  return !!unlocked;
}

export function withinFreeCount(n, unlocked = isUnlocked()) {
  return !!unlocked || Number(n) < FREE_JOURNAL_N;
}

export function askUnlock() {
  if (isUnlocked()) return false;
  try { window.dispatchEvent(new CustomEvent(PAYWALL_EVENT)); } catch { /* ignore */ }
  return true;
}
