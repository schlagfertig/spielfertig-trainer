// Startseite anpassen: Reihenfolge der Kacheln und „Kurzansicht“ (nur Symbol + Titel, zwei pro Zeile).
// Gespeichert wird nur auf dem Gerät (localStorage, Schlüssel „sf.v1.homeLayout“, Version 1).
// Rein rechnerisch gehalten (ohne React), damit es sich testen lässt.
import { loadSession, saveSession } from "./session.js";

export const HOME_LAYOUT_KEY = "homeLayout";
export const HOME_LAYOUT_VERSION = 1;

// Standard-Reihenfolge wie bisher auf der Startseite.
export const HOME_TILE_IDS = [
  "rudiments", "dice", "click", "pyramid", "stick", "diary", "lexicon", "rhythm", "archive", "songs",
];

// Gespeicherte Reihenfolge säubern: unbekannte oder doppelte Einträge fallen weg,
// fehlende (neue) Kacheln kommen an ihrer Standard-Stelle dazu (hinter der Standard-Vorgängerin).
export function normalizeOrder(saved, known = HOME_TILE_IDS) {
  const out = [];
  if (Array.isArray(saved)) {
    for (const id of saved) if (typeof id === "string" && known.includes(id) && !out.includes(id)) out.push(id);
  }
  known.forEach((id, i) => {
    if (out.includes(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j -= 1) {
      const p = out.indexOf(known[j]);
      if (p >= 0) { at = p + 1; break; }
    }
    out.splice(at, 0, id);
  });
  return out;
}

export function parseHomeLayout(raw) {
  const ok = !!raw && typeof raw === "object" && !Array.isArray(raw) && raw.v === HOME_LAYOUT_VERSION;
  return {
    order: normalizeOrder(ok ? raw.order : null),
    compact: ok && raw.compact === true,
  };
}

export function loadHomeLayout() {
  return parseHomeLayout(loadSession(HOME_LAYOUT_KEY, null));
}

export function saveHomeLayout(layout) {
  const order = normalizeOrder(layout?.order);
  saveSession(HOME_LAYOUT_KEY, { v: HOME_LAYOUT_VERSION, order, compact: layout?.compact === true });
}

export function isDefaultOrder(order) {
  const o = normalizeOrder(order);
  return o.every((id, i) => id === HOME_TILE_IDS[i]);
}

// Eine Kachel um eine Stelle nach vorn (dir = -1) oder hinten (dir = +1) schieben.
// Unsichtbare Kacheln (z. B. Songablauf ohne Freigabe) werden übersprungen, behalten aber ihren Platz.
export function moveTile(order, id, dir, visible = () => true) {
  const o = normalizeOrder(order);
  const i = o.indexOf(id);
  if (i < 0 || (dir !== -1 && dir !== 1)) return o;
  let j = i + dir;
  while (j >= 0 && j < o.length && !visible(o[j])) j += dir;
  if (j < 0 || j >= o.length) return o;
  const next = o.slice();
  next[i] = o[j];
  next[j] = id;
  return next;
}
