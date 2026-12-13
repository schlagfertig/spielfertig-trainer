// Taktart im Click-Trainer: 2/4, 3/4, 4/4 (Standard) und 6/8.
// Ein „Schlag“ ist der Puls, den das Tempo (BPM) zählt: bei 2/4, 3/4 und 4/4 ein Viertel,
// bei 6/8 ein punktiertes Viertel (1 und 4 des Takts).
// 6/8: Standard-Click = 2 Klicks pro Takt (Eins stark, Vier mittel). Mit „Achtel dazu“ kommen
// die Achtel 2, 3, 5 und 6 leiser dazwischen (3 Achtel pro Schlag).
export const TIME_SIGS = [
  { id: "2/4", beats: 2, div: 1 },
  { id: "3/4", beats: 3, div: 1 },
  { id: "4/4", beats: 4, div: 1 },
  { id: "6/8", beats: 2, div: 3 },
];
export const DEFAULT_SIG = "4/4";

export function readSig(v) {
  return TIME_SIGS.some((s) => s.id === v) ? v : DEFAULT_SIG;
}

export function sigInfo(id) {
  return TIME_SIGS.find((s) => s.id === id) || TIME_SIGS.find((s) => s.id === DEFAULT_SIG);
}

// Schläge pro Takt
export function beatsPerBar(id) {
  return sigInfo(id).beats;
}

// Teilt der Takt den Schlag in 3 (6/8: Achtel)? Nur dann gibt es „Achtel dazu“.
export function hasEighths(id) {
  return sigInfo(id).div === 3;
}

// Raster des einfachen Takts: bei 6/8 immer Drittel des Schlags (Achtel), sonst der Schlag selbst.
// Das Raster bleibt gleich, wenn „Achtel dazu“ an- oder ausgeschaltet wird – so bleibt der Puls genau.
export function gridPerBeat(id) {
  return sigInfo(id).div;
}

const mod = (n, m) => ((Math.floor(n) % m) + m) % m;

// Stärke des n-ten Rasterschritts (0 = Eins des Takts).
// eighths = „Achtel dazu“ (nur 6/8). Rückgabe: "strong" | "mid" | "weak" | "soft" | null (kein Klick)
export function accentAt(id, n, eighths = false) {
  const s = sigInfo(id);
  const per = gridPerBeat(id);
  const k = mod(n, s.beats * per);
  if (k % per !== 0) return eighths ? "soft" : null;
  const beat = Math.floor(k / per);
  if (beat === 0) return "strong";
  return s.id === "6/8" ? "mid" : "weak";
}

// Für den Mix-Takt (16tel-Raster, 4 Schritte pro Schlag): Taktlänge, Schritt der mittleren Betonung (-1 = keine),
// Achtel dazu (6/8)
export function mixBar(id, eighths = false) {
  const s = sigInfo(id);
  return {
    barSteps: s.beats * 4,
    midStep: s.id === "6/8" ? 4 : -1,
    eighths: !!eighths && hasEighths(id),
  };
}

// Mittlere Betonung (die Vier im 6/8): dezent lauter als ein normaler Klick
export const MID_BOOST = 1.25;
// Achtel 2, 3, 5, 6: leiser als 1 und 4 (Faktor auf die normale Klick-Lautstärke)
export const SOFT = 0.4;
// 6/8 mit „Achtel dazu“: die Vier bekommt den betonten Klang der Eins, etwas leiser als die Eins,
// damit drei Stufen klar hörbar sind: 1 am stärksten > 4 deutlich > Achtel leise.
export const MID_ACCENT = 0.85;
