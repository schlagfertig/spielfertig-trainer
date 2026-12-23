import { createElement, use } from "react";

// Übungen werden erst geladen, wenn man sie öffnet (kleinerer Start). Alle Dateien liegen weiterhin
// lokal in der App bzw. unter /assets/ im Web - nichts wird von außen nachgeladen.
// Jeder Lader läuft nur einmal; Vorladen (Fingerdruck, Maus-Hover) und späteres Öffnen teilen sich denselben Aufruf.
const LOADERS = {
  rudiments: () => import("../embedded/RudimentTrainer.jsx"),
  click: () => import("../embedded/ClickTrainer.jsx"),
  pyramid: () => import("../embedded/PyramidTrainer.jsx"),
  stick: () => import("../embedded/StickControl.jsx"),
  archive: () => import("../embedded/Archive.jsx"),
  lexicon: () => import("../embedded/Lexicon.jsx"),
  rhythm: () => import("../embedded/RhythmArchive.jsx"),
  first: () => import("./FirstLesson.jsx"),
  nostick: () => import("./NoStick.jsx"),
  dice: () => import("./EtudeDice.jsx"),
  legal: () => import("./Legal.jsx"),
  songs: () => import("./Songablauf.jsx"),
  account: () => import("./CloudAccount.jsx"),
};

// Ansicht -> Lader (Impressum und Datenschutz teilen sich eine Datei).
const KEY = { impressum: "legal", datenschutz: "legal" };
const keyOf = (view) => KEY[view] || view;

const pending = new Map();
const mods = new Map(); // fertig geladene Dateien
const done = { has: (key) => mods.has(key) };

function load(key) {
  let p = pending.get(key);
  if (!p) {
    p = LOADERS[key]().then(
      (mod) => { mods.set(key, mod); return mod; },
      (err) => { pending.delete(key); throw err; }, // nächster Versuch lädt neu
    );
    pending.set(key, p);
  }
  return p;
}

// Wie React.lazy, nur ohne dessen Umweg: Ist die Datei schon geladen (Normalfall, weil beim Öffnen darauf gewartet wird),
// wird die Übung im selben Zug gezeichnet - sonst würde React.lazy auch dann einen Frame lang den leeren Platzhalter zeigen.
function lazyOf(key) {
  function LazyView(props) {
    const mod = mods.get(key) || use(load(key));
    return createElement(mod.default, props);
  }
  LazyView.displayName = `Lazy(${key})`;
  return LazyView;
}

export const RudimentTrainer = lazyOf("rudiments");
export const ClickTrainer = lazyOf("click");
export const PyramidTrainer = lazyOf("pyramid");
export const StickControl = lazyOf("stick");
export const Archive = lazyOf("archive");
export const Lexicon = lazyOf("lexicon");
export const RhythmArchive = lazyOf("rhythm");
export const FirstLesson = lazyOf("first");
export const NoStick = lazyOf("nostick");
export const EtudeDice = lazyOf("dice");
export const Legal = lazyOf("legal");
export const Songablauf = lazyOf("songs");
export const CloudAccount = lazyOf("account");

// Ansicht schon beim Antippen / Überfahren vorladen (Fehler hier ignorieren: beim Öffnen wird es erneut versucht).
export function preloadView(view) {
  const key = keyOf(view);
  if (!LOADERS[key] || done.has(key)) return;
  load(key).catch(() => {});
}

export function viewIsReady(view) {
  const key = keyOf(view);
  return !LOADERS[key] || done.has(key);
}

// Führt ready() aus, sobald die Ansicht geladen ist - sofort, wenn sie schon da ist (der Normalfall,
// auch in der App, wo alles lokal liegt). So blitzt beim Öffnen kein Platzhalter auf: die alte
// Ansicht bleibt stehen, bis die neue fertig ist. Nach maxWaitMs wird trotzdem gewechselt
// (dann steht ein leerer, dunkler Platzhalter statt des Inhalts, bis die Datei da ist).
// Schlägt das Laden fehl (z. B. alter Tab nach einem Update), einmal neu laden statt in einer leeren Ansicht zu hängen.
export function whenViewReady(view, ready, maxWaitMs = 1500) {
  if (viewIsReady(view)) { ready(); return; }
  let fired = false;
  const fire = () => { if (!fired) { fired = true; ready(); } };
  const timer = window.setTimeout(fire, maxWaitMs);
  load(keyOf(view)).then(
    () => { window.clearTimeout(timer); fire(); },
    () => { window.clearTimeout(timer); reloadOnce(); },
  );
}

function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem("sf.chunkReload") || 0);
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem("sf.chunkReload", String(Date.now()));
    window.location.reload();
  } catch { /* ignore */ }
}
