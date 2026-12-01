// Texte für die eigene 14-Tage-Testphase (nicht Apples Einführungsangebot am Jahresabo).
// Dauer kommt aus TRIAL_DAYS, Preise aus dem schon geprüften Store-Text. Reine Funktionen, testbar ohne Browser.

import { TRIAL_DAYS, fallbackPrice } from "./demo.js";
import { periodLabel } from "./subscriptionText.js";

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function trialDate(ms, lang = "de") {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return "";
  return lang === "en"
    ? `${d.getDate()} ${MONTHS_EN[d.getMonth()]} ${d.getFullYear()}`
    : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

export function trialLengthLabel(lang = "de") {
  return periodLabel({ n: TRIAL_DAYS, unit: "day" }, lang);
}

export function trialDaysLeft(until, now = Date.now()) {
  if (!Number.isFinite(until) || until <= now) return 0;
  return Math.ceil((until - now) / (24 * 60 * 60 * 1000));
}

export function trialRemainingLine(until, lang = "de", now = Date.now()) {
  const en = lang === "en";
  if (!Number.isFinite(until) || until <= now) {
    return en ? "Your free trial has ended." : "Deine Testphase ist beendet.";
  }
  const n = trialDaysLeft(until, now);
  if (n <= 1) return en ? "Last day of your free trial" : "Letzter Tag gratis";
  return en ? `${n} days of your free trial left` : `Noch ${n} Tage gratis`;
}

export function trialStartCopy(lang = "de", price = null, subPrice = null) {
  const en = lang === "en";
  const len = trialLengthLabel(lang);
  const full = (typeof price === "string" && price.trim()) || fallbackPrice(lang);
  const yearly = typeof subPrice === "string" && subPrice.trim() ? subPrice.trim() : "";
  const after = yearly
    ? (en
      ? `After that the free version returns. You can buy the full version (${full}, one-off) or start the annual subscription (${yearly} per year) at any time.`
      : `Danach ist wieder die kostenlose Version da. Du kannst jederzeit die Vollversion kaufen (${full}, einmalig) oder das Jahresabo abschließen (${yearly} pro Jahr).`)
    : (en
      ? `After that the free version returns. You can buy the full version (${full}, one-off) or start the annual subscription at any time. Apple shows the subscription price before you confirm.`
      : `Danach ist wieder die kostenlose Version da. Du kannst jederzeit die Vollversion kaufen (${full}, einmalig) oder das Jahresabo abschließen. Den Abo-Preis zeigt Apple vor der Bestätigung.`);
  return {
    title: en ? "Try the full app free" : "Die volle App gratis testen",
    lead: en
      ? `The full app is free for ${len}. The trial then ends on its own. No subscription and no charge.`
      : `${len} lang ist die volle App frei. Die Testphase endet von selbst. Es entsteht kein Abo und keine Zahlung.`,
    after,
    legal: en
      ? `You start the free trial with “Start free trial”. It ends on its own after the stated period and does not renew.`
      : `Die kostenlose Testphase startest du über „Testphase starten“. Sie endet von selbst nach der angegebenen Dauer und verlängert sich nicht.`,
    startLabel: en ? "Start free trial" : "Testphase starten",
    ended: en
      ? "Your free trial has ended. The free version stays; everything else unlocks with the full version or the annual subscription."
      : "Deine Testphase ist beendet. Die kostenlose Version bleibt, alles andere schaltest du mit der Vollversion oder dem Jahresabo frei.",
    ineligible: en
      ? "This free trial can only be used once."
      : "Diese Testphase kannst du nur einmal nutzen.",
  };
}

export function trialActiveCopy({ until, lang = "de", now = Date.now() }) {
  const en = lang === "en";
  const date = Number.isFinite(until) ? trialDate(until, lang) : "";
  const lines = [trialRemainingLine(until, lang, now)];
  if (date) lines.push(en ? `Your trial runs until ${date}.` : `Deine Testphase läuft bis ${date}.`);
  lines.push(en
    ? "After that the free version returns. You can buy the full version or start the annual subscription at any time."
    : "Danach ist wieder die kostenlose Version da. Du kannst jederzeit die Vollversion kaufen oder das Jahresabo abschließen.");
  return {
    title: en ? "Free trial" : "Gratis-Testphase",
    remaining: trialRemainingLine(until, lang, now),
    lines,
  };
}
