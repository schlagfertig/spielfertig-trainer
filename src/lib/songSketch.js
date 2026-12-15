// Songablauf: Skizze pro Teil (Entwurf). Ein großes Malfeld, das Ergebnis wird klein neben dem Teil angezeigt.
// Gespeichert werden die Striche als Vektoren (nicht als Bild) im Teil selbst: part.sketch = { r, s }.
// r = Höhe/Breite der Zeichenfläche beim Speichern (Seitenverhältnis), s = Liste von Strichen,
// jeder Strich eine flache Liste [x0, y0, x1, y1, ...] mit ganzen Zahlen 0..1000 (Anteil der Breite bzw. Höhe).
// So bleibt eine Skizze klein (meist wenige KB) und lässt sich auf jeder Größe scharf zeichnen.

export const SK_MAX = 1000;
export const SK_MAX_STROKES = 300;
export const SK_MAX_POINTS = 6000; // Punkte insgesamt je Skizze
export const SK_MAX_CHARS = 60000; // Obergrenze für gespeicherte Skizzen (JSON-Zeichen)

const int = (v) => Number.isInteger(v) && v >= 0 && v <= SK_MAX;

// Prüft und bereinigt eine gespeicherte Skizze. Ungültiges wird verworfen (null = keine Skizze).
export function normalizeSketch(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.s)) return null;
  const r = typeof raw.r === "number" && Number.isFinite(raw.r) ? Math.min(4, Math.max(0.2, Math.round(raw.r * 1000) / 1000)) : 1;
  const s = [];
  let points = 0;
  for (const st of raw.s) {
    if (!Array.isArray(st) || st.length < 2 || st.length % 2 !== 0) continue;
    if (!st.every(int)) continue;
    points += st.length / 2;
    if (points > SK_MAX_POINTS || s.length >= SK_MAX_STROKES) break;
    s.push(st.slice());
  }
  if (!s.length) return null;
  const out = { r, s };
  return JSON.stringify(out).length > SK_MAX_CHARS ? null : out;
}

export const hasSketch = (part) => !!(part && part.sketch && Array.isArray(part.sketch.s) && part.sketch.s.length);

// Punkte eines Strichs ausdünnen: Punkte, die näher als minDist (in 0..1000-Einheiten) am letzten behaltenen liegen, fallen weg.
export function thinStroke(flat, minDist = 3) {
  if (flat.length <= 4) return flat.slice();
  const out = [flat[0], flat[1]];
  for (let i = 2; i < flat.length - 2; i += 2) {
    const dx = flat[i] - out[out.length - 2];
    const dy = flat[i + 1] - out[out.length - 2 + 1];
    if (dx * dx + dy * dy >= minDist * minDist) out.push(flat[i], flat[i + 1]);
  }
  out.push(flat[flat.length - 2], flat[flat.length - 1]);
  return out;
}

// Striche aus dem Malfeld (Pixel-Koordinaten) in die gespeicherte Form umrechnen.
export function encodeStrokes(strokes, width, height) {
  if (!(width > 0) || !(height > 0)) return null;
  const q = (v, size) => Math.min(SK_MAX, Math.max(0, Math.round((v / size) * SK_MAX)));
  const s = [];
  for (const st of strokes || []) {
    if (!st || !st.length) continue;
    const flat = [];
    for (const [x, y] of st) flat.push(q(x, width), q(y, height));
    s.push(thinStroke(flat));
  }
  return normalizeSketch({ r: height / width, s });
}

// Gespeicherte Skizze zurück in Pixel-Koordinaten für eine Fläche der Größe width x height.
// Die Skizze wird eingepasst (Seitenverhältnis bleibt), damit sie auch auf einer anders geformten Fläche stimmt.
export function decodeStrokes(sketch, width, height) {
  const sk = normalizeSketch(sketch);
  if (!sk) return [];
  const r = height / width;
  let w = width;
  let h = height;
  if (sk.r > r) w = height / sk.r; else h = width * sk.r;
  const ox = (width - w) / 2;
  const oy = (height - h) / 2;
  return sk.s.map((st) => {
    const pts = [];
    for (let i = 0; i < st.length; i += 2) pts.push([ox + (st[i] / SK_MAX) * w, oy + (st[i + 1] / SK_MAX) * h]);
    return pts;
  });
}

// SVG-Pfad für die kleine Vorschau (viewBox 0 0 1000 1000*r). Ein einzelner Punkt wird als kurzer Strich gezeichnet (Punkt).
export function sketchViewBox(sketch) {
  const r = sketch?.r || 1;
  return { w: SK_MAX, h: Math.round(SK_MAX * r) };
}

export function strokePath(st) {
  if (st.length === 2 || (st.length === 4 && st[0] === st[2] && st[1] === st[3])) return `M${st[0]} ${st[1]}l0.1 0`;
  let d = `M${st[0]} ${st[1]}`;
  for (let i = 2; i < st.length; i += 2) d += `L${st[i]} ${st[i + 1]}`;
  return d;
}

// viewBox der kleinen Vorschau: auf die gezeichneten Striche zugeschnitten (mit Rand), damit die Skizze in der Zeile
// möglichst groß erscheint. Seitenverhältnis der Zeichnung bleibt erhalten.
export function sketchCropBox(sketch) {
  const vb = sketchViewBox(sketch);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of sketch?.s || []) {
    for (let i = 0; i < st.length; i += 2) {
      x0 = Math.min(x0, st[i]); x1 = Math.max(x1, st[i]);
      y0 = Math.min(y0, st[i + 1] * vb.h / SK_MAX); y1 = Math.max(y1, st[i + 1] * vb.h / SK_MAX);
    }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: vb.w, h: vb.h };
  const pad = 40;
  // Mindestgröße, damit ein einzelner Punkt oder Strich nicht riesig wird.
  const minW = 250, minH = 120;
  let w = Math.max(x1 - x0 + 2 * pad, minW);
  let h = Math.max(y1 - y0 + 2 * pad, minH);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h) };
}
