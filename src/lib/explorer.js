import { useEffect, useState } from "react";

// „Explorer“ für große Bildschirme (Mac-Fenster, iPad quer): links eine feste Seitenleiste
// mit Logo und allen Bereichen, rechts die geöffnete Übung. iPhone (hoch/quer) und
// iPad hochkant bleiben bei der gewohnten Startseite.
export const EXPLORER_MQ = "(orientation: landscape) and (min-width: 1024px) and (min-height: 600px)";

export function isExplorer(w, h) {
  const width = Number(w);
  const height = Number(h);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  return width > height && width >= 1024 && height >= 600;
}

export function useExplorer() {
  const [on, setOn] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(EXPLORER_MQ).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(EXPLORER_MQ);
    if (!mq) return undefined;
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);
  return on;
}

// Reihenfolge wie die Kacheln auf der Startseite. „home“ = Heute (Einstieg + Tagesquest).
export const EXPLORER_ITEMS = [
  { id: "home", title: "Heute", icon: "first", group: "Start" },
  { id: "rudiments", title: "Rudiments", icon: "rudiments", group: "Üben" },
  { id: "dice", title: "Rudiment-Würfel", icon: "dice", group: "Üben" },
  { id: "click", title: "Click-Trainer", icon: "click", group: "Üben" },
  { id: "pyramid", title: "Rhythmuspyramide", icon: "pyramid", group: "Üben" },
  { id: "stick", title: "Hand Control", icon: "stick", group: "Üben" },
  { id: "rhythm", title: "Eigene Grooves", icon: "rhythm", group: "Üben" },
  { id: "diary", title: "Journal", icon: "diary", group: "Mein Üben" },
  { id: "archive", title: "Noten", icon: "archive", group: "Mein Üben" },
  { id: "lexicon", title: "Lexikon", icon: "lexicon", group: "Mein Üben" },
];

// Genie-/Trichter-Ursprung: Mitte des angeklickten Eintrags, relativ zur Inhaltsfläche.
export function genieOrigin(stage, side, id) {
  if (!stage || !side) return;
  const el = side.querySelector(`[data-sfx="${id}"]`) || side.querySelector('[data-sfx="home"]');
  if (!el) return;
  const s = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  stage.style.setProperty("--gx", `${Math.round(r.left + r.width * 0.6 - s.left)}px`);
  stage.style.setProperty("--gy", `${Math.round(r.top + r.height / 2 - s.top)}px`);
}
