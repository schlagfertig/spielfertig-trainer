// Taktart im Click-Trainer: 2/4, 3/4, 4/4 (Standard) und 6/8.
// Ein „Klick“ ist bei 2/4, 3/4 und 4/4 ein Viertel, bei 6/8 ein Achtel (das Tempo zählt dann Achtel).
// Betonung: Eins stark; bei 6/8 zusätzlich die Vier etwas leiser als die Eins, aber lauter als die anderen.
export const TIME_SIGS = [
  { id: "2/4", clicks: 2, mid: -1 },
  { id: "3/4", clicks: 3, mid: -1 },
  { id: "4/4", clicks: 4, mid: -1 },
  { id: "6/8", clicks: 6, mid: 3 },
];
export const DEFAULT_SIG = "4/4";

export function readSig(v) {
  return TIME_SIGS.some((s) => s.id === v) ? v : DEFAULT_SIG;
}

export function sigInfo(id) {
  return TIME_SIGS.find((s) => s.id === id) || TIME_SIGS.find((s) => s.id === DEFAULT_SIG);
}

// Klicks pro Takt
export function clicksPerBar(id) {
  return sigInfo(id).clicks;
}

// Stärke des n-ten Klicks (0 = Eins des Takts): "strong" | "mid" | "weak"
export function accentAt(id, n) {
  const s = sigInfo(id);
  const k = ((Math.floor(n) % s.clicks) + s.clicks) % s.clicks;
  if (k === 0) return "strong";
  return k === s.mid ? "mid" : "weak";
}

// Für den Mix-Takt (16tel-Raster, 4 Schritte pro Klick): Länge des Takts und Schritt der mittleren Betonung (-1 = keine)
export function mixBar(id) {
  const s = sigInfo(id);
  return { barSteps: s.clicks * 4, midStep: s.mid < 0 ? -1 : s.mid * 4 };
}

// Mittlere Betonung: dezent lauter als ein normaler Klick (Faktor auf die Ebenen-Lautstärke)
export const MID_BOOST = 1.25;
