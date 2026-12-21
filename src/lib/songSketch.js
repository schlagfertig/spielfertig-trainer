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
  // Notensystem (Schritt 2): st = 1, wenn die Linien an sind; ts = Taktart „Zähler/Nenner“; f = Bereich [x, y, w, h]
  // (0..1000, Anteil von Breite/Höhe), in dem das Notensystem beim Speichern lag. Ohne f gilt die ganze Fläche.
  const st = raw.st === 1 || raw.st === true ? 1 : 0;
  const n = normalizeHeads(raw.n);
  if (!s.length && !st && !n.length) return null; // nur ein Notensystem oder nur Notenköpfe ohne Striche ist auch eine Skizze
  const out = { r, s };
  if (n.length) out.n = n;
  const b = normalizeBeams(raw.b, n);
  if (b.length) out.b = b;
  if (st) {
    out.st = 1;
    const ts = normalizeTimeSig(raw.ts);
    if (ts) out.ts = ts;
    const gr = normalizeGrid(raw.gr);
    if (gr) out.gr = gr;
    const f = normalizeFrame(raw.f);
    if (f) out.f = f;
  }
  return JSON.stringify(out).length > SK_MAX_CHARS ? null : out;
}

export const hasSketch = (part) => !!(part && part.sketch && Array.isArray(part.sketch.s) && (part.sketch.s.length || part.sketch.st === 1 || (Array.isArray(part.sketch.n) && part.sketch.n.length)));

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
  if (hasStaff(sketch)) {
    // Mit Notensystem: ganze Breite zeigen (Linien laufen durch), Höhe um Linien und Striche.
    const L = staffLayout(sketch);
    let y0 = L.lines[0] - L.gap * 1.5, y1 = L.lines[STAFF_LINES - 1] + L.gap * 1.5;
    for (const st of sketch.s || []) for (let i = 1; i < st.length; i += 2) {
      const y = (st[i] * vb.h) / SK_MAX;
      y0 = Math.min(y0, y - 30); y1 = Math.max(y1, y + 30);
    }
    for (const hd of sketch.n || []) {
      const y = headViewY(sketch, hd);
      y0 = Math.min(y0, y - L.gap); y1 = Math.max(y1, y + L.gap);
    }
    for (const bm of beamLayout(headsInView(sketch), sketch.b, L.gap)) y0 = Math.min(y0, bm.bar.y - L.gap * 0.6);
    y0 = Math.max(0, y0); y1 = Math.min(vb.h, y1);
    return { x: 0, y: Math.round(y0), w: vb.w, h: Math.round(Math.max(y1 - y0, 60)) };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of sketch?.s || []) {
    for (let i = 0; i < st.length; i += 2) {
      x0 = Math.min(x0, st[i]); x1 = Math.max(x1, st[i]);
      y0 = Math.min(y0, st[i + 1] * vb.h / SK_MAX); y1 = Math.max(y1, st[i + 1] * vb.h / SK_MAX);
    }
  }
  for (const hd of sketch?.n || []) {
    const y = hd.y * vb.h / SK_MAX;
    x0 = Math.min(x0, hd.x - 20); x1 = Math.max(x1, hd.x + 20);
    y0 = Math.min(y0, y - 20); y1 = Math.max(y1, y + 20);
  }
  if (sketch?.b?.length) {
    const g = headSize(sketch);
    for (const bm of beamLayout(headsInView(sketch), sketch.b, g)) { y0 = Math.min(y0, bm.bar.y - 10); x1 = Math.max(x1, bm.bar.x2 + 10); }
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

// ---------- Rückgängig + Radierer (Schritt 1) ----------
export const ERASE_TOLERANCE = 14; // px Abstand, in dem ein Finger/Stift einen Strich trifft (fingerfreundlich)
export const UNDO_MAX = 100; // so viele Schritte lassen sich höchstens zurücknehmen

// Abstand eines Punkts zu einer Strecke a–b.
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let u = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  u = Math.max(0, Math.min(1, u));
  const qx = ax + u * dx, qy = ay + u * dy;
  return Math.hypot(px - qx, py - qy);
}

// Kürzester Abstand zwischen zwei Strecken (0, wenn sie sich kreuzen).
function segmentDistance(a, b, c, d) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(
    distToSegment(a[0], a[1], c[0], c[1], d[0], d[1]),
    distToSegment(b[0], b[1], c[0], c[1], d[0], d[1]),
    distToSegment(c[0], c[1], a[0], a[1], b[0], b[1]),
    distToSegment(d[0], d[1], a[0], a[1], b[0], b[1]),
  );
}

// Trifft der Radierer-Weg von `from` nach `to` diesen Strich (Toleranz in px)?
export function strokeHit(stroke, from, to = from, tol = ERASE_TOLERANCE) {
  if (!stroke || !stroke.length) return false;
  if (stroke.length === 1) return distToSegment(stroke[0][0], stroke[0][1], from[0], from[1], to[0], to[1]) <= tol;
  for (let i = 1; i < stroke.length; i += 1) {
    if (segmentDistance(stroke[i - 1], stroke[i], from, to) <= tol) return true;
  }
  return false;
}

// Alle Striche entfernen, die der Radierer-Weg von `from` nach `to` trifft. Gibt dieselbe Liste zurück, wenn nichts getroffen wurde.
export function eraseStrokes(strokes, from, to = from, tol = ERASE_TOLERANCE) {
  const list = strokes || [];
  const keep = list.filter((st) => !strokeHit(st, from, to, tol));
  return keep.length === list.length ? list : keep;
}

// Rückgängig-Verlauf: jeder Eintrag ist der Stand der Striche VOR einem Schritt (Zeichnen, Radieren, Löschen).
export function pushUndo(stack, before, max = UNDO_MAX) {
  const next = [...stack, before];
  return next.length > max ? next.slice(next.length - max) : next;
}

export function popUndo(stack) {
  if (!stack.length) return { stack, strokes: null };
  return { stack: stack.slice(0, -1), strokes: stack[stack.length - 1] };
}

// ---------- Notensystem (Schritt 2) ----------
// Zentrale Geometrie, an die später auch die Notenkopf-Stempel (Schritt 3) andocken.
export const STAFF_LINES = 5;
export const STAFF_SPACE = 44; // Abstand zweier Linien in Einheiten der Breite (1000 = Breite der Zeichenfläche beim Speichern)
export const STAFF_MARGIN_X = 30; // Rand links und rechts
export const STAFF_SIG_GAP = 14; // Abstand zwischen Rand und Taktart
export const TIME_SIG_DENOMS = [2, 4, 8, 16];
export const DEFAULT_TIME_SIG = "4/4";

// Taktart prüfen: „Zähler/Nenner“, Zähler 1–16, Nenner 2, 4, 8 oder 16. Gibt „7/8“ o. Ä. zurück, sonst null.
export function normalizeTimeSig(v) {
  if (typeof v !== "string") return null;
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(v);
  if (!m) return null;
  const n = Number(m[1]), d = Number(m[2]);
  if (n < 1 || n > 16 || !TIME_SIG_DENOMS.includes(d)) return null;
  return `${n}/${d}`;
}

function normalizeFrame(f) {
  if (!Array.isArray(f) || f.length !== 4 || !f.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [x, y, w, h] = f.map((v) => Math.round(v));
  if (w < 50 || h < 50 || x < -5 || y < -5 || x + w > 1005 || y + h > 1005) return null;
  if (x === 0 && y === 0 && w === 1000 && h === 1000) return null; // ganze Fläche = Standard
  return [x, y, w, h];
}

export const hasStaff = (sketch) => !!(sketch && sketch.st === 1);

// Lage des Notensystems in der gespeicherten Skizze (Einheiten: x 0..1000, y 0..1000·r).
// Liefert Linien-y (oben nach unten), Linienanfang/-ende, Linienabstand, Bereich und die Positionen zum Einrasten
// (Linien und Zwischenräume, dazu je ein Platz darüber und darunter) für Schritt 3.
export function staffLayout(sketch) {
  const r = sketch?.r || 1;
  const H = SK_MAX * r;
  const f = Array.isArray(sketch?.f) ? sketch.f : [0, 0, 1000, 1000];
  const box = { x: (f[0] / 1000) * SK_MAX, y: (f[1] / 1000) * H, w: (f[2] / 1000) * SK_MAX, h: (f[3] / 1000) * H };
  const unit = box.w / SK_MAX; // 1 Einheit = 1/1000 der Breite des Bereichs
  let gap = STAFF_SPACE * unit;
  const maxGap = (box.h * 0.5) / (STAFF_LINES - 1); // auf sehr flachen Flächen kleiner
  if (gap > maxGap) gap = maxGap;
  const cy = box.y + box.h / 2;
  const top = cy - 2 * gap;
  const lines = Array.from({ length: STAFF_LINES }, (_, i) => top + i * gap);
  const x1 = box.x + STAFF_MARGIN_X * unit;
  const x2 = box.x + box.w - STAFF_MARGIN_X * unit;
  const snap = [];
  for (let k = -1; k <= 2 * (STAFF_LINES - 1) + 1; k += 1) snap.push(top + (k * gap) / 2);
  const ts = normalizeTimeSig(sketch?.ts);
  return { box, unit, gap, lines, x1, x2, snap, ts, sigX: x1 + STAFF_SIG_GAP * unit, middle: cy };
}

// Bereich f aus Pixel-Rahmen und Flächengröße.
export function frameToStored(frame, width, height) {
  if (!frame || !(width > 0) || !(height > 0)) return null;
  const q = (v, size) => Math.round((v / size) * 1000);
  return normalizeFrame([q(frame.x, width), q(frame.y, height), q(frame.w, width), q(frame.h, height)]);
}

// Gespeicherter Bereich f zurück in Pixel einer Fläche.
export function storedToFrame(f, width, height) {
  const n = normalizeFrame(f) || [0, 0, 1000, 1000];
  return { x: (n[0] / 1000) * width, y: (n[1] / 1000) * height, w: (n[2] / 1000) * width, h: (n[3] / 1000) * height };
}

// Wohin eine Fläche der Größe ow × oh beim Einpassen in nw × nh kommt (gleiche Rechnung wie decodeStrokes).
export function fitRect(ow, oh, nw, nh) {
  const rOld = oh / ow, rNew = nh / nw;
  let w = nw, h = nh;
  if (rOld > rNew) w = nh / rOld; else h = nw * rOld;
  return { x: (nw - w) / 2, y: (nh - h) / 2, w, h };
}

// ---------- Notenkopf-Stempel (Schritt 3) ----------
// Köpfe werden als Daten gespeichert, nicht als Striche: sketch.n = [{ t, x, y, p }].
// t = "drum" (gefüllter, leicht gekippter Notenkopf) oder "cymbal" (✕). x, y = 0..1000 wie bei den Strichen.
// p = Einrast-Position im Notensystem (Index in staffLayout().snap), sonst null (frei platziert oder System aus).
export const HEAD_TYPES = ["drum", "cymbal"];
export const SK_MAX_HEADS = 300;
export const HEAD_TILT = -20; // Grad, wie im gedruckten Notenbild
export const HEAD_ID_MAX = 9999;

function normalizeHeads(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const h of list) {
    if (!h || typeof h !== "object") continue;
    const t = h.t === "cymbal" || h.t === 1 || h.type === "cymbal" ? "cymbal" : h.t === "drum" || h.t === 0 || h.type === "drum" ? "drum" : null;
    if (!t || !int(h.x) || !int(h.y)) continue;
    const p = Number.isInteger(h.p) && h.p >= 0 && h.p < 11 ? h.p : Number.isInteger(h.staffPos) && h.staffPos >= 0 && h.staffPos < 11 ? h.staffPos : null;
    out.push({ t, x: h.x, y: h.y, p, i: h.i });
    if (out.length >= SK_MAX_HEADS) break;
  }
  // Jeder Kopf bekommt eine feste Nummer i (für Balken). Fehlende oder doppelte Nummern werden neu vergeben.
  const used = new Set();
  for (const h of out) {
    if (Number.isInteger(h.i) && h.i >= 1 && h.i <= HEAD_ID_MAX && !used.has(h.i)) used.add(h.i); else h.i = 0;
  }
  let next = 1;
  for (const h of out) {
    if (h.i) continue;
    while (used.has(next)) next += 1;
    h.i = next; used.add(next);
  }
  return out;
}

export const hasHeads = (sketch) => !!(sketch && Array.isArray(sketch.n) && sketch.n.length);

// y eines Kopfes in viewBox-Einheiten (0..1000·r). Mit System und Einrast-Position folgt er der Linie/dem Zwischenraum.
export function headViewY(sketch, head) {
  const r = sketch?.r || 1;
  if (hasStaff(sketch) && Number.isInteger(head?.p)) {
    const L = staffLayout(sketch);
    if (head.p < L.snap.length) return L.snap[head.p];
  }
  return (head?.y || 0) * r;
}

// Nächste Einrast-Position zu einer Höhe in viewBox-Einheiten.
export function nearestSnap(L, yView) {
  let best = 0;
  for (let i = 1; i < L.snap.length; i += 1) if (Math.abs(L.snap[i] - yView) < Math.abs(L.snap[best] - yView)) best = i;
  return best;
}

// Größe eines Kopfes in viewBox-Einheiten: Höhe etwa ein Linienabstand.
export function headSize(sketch) {
  if (hasStaff(sketch)) return staffLayout(sketch).gap;
  return STAFF_SPACE;
}

// Radierer trifft einen Notenkopf, wenn sein Weg näher als Toleranz + halbe Kopfgröße am Mittelpunkt vorbeikommt.
export function eraseHeads(heads, from, to = from, gap = 0, tol = ERASE_TOLERANCE) {
  const list = heads || [];
  const limit = tol + Math.max(0, gap) * 0.55;
  const keep = list.filter((hd) => distToSegment(hd.x, hd.y, from[0], from[1], to[0], to[1]) > limit);
  return keep.length === list.length ? list : keep;
}

// ---------- Balken (Schritt 4) ----------
// Balken als Daten: sketch.b = [[i, i, ...], ...] – Nummern der Köpfe (sketch.n[].i), die zusammen einen Balken haben.
// Hälse entstehen automatisch: alle nach oben, gleich lang, der Balken liegt waagerecht über den Hälsen.
// Köpfe ohne Balken bekommen keinen Hals.
export const SK_MAX_BEAMS = 150;
export const STEM_LEN = 3; // Halslänge über dem höchsten Kopf eines Balkens, in Linienabständen
export const BEAM_THICK = 0.5; // Balkendicke in Linienabständen
export const STEM_WIDTH = 0.11; // Halsdicke in Linienabständen
export const BEAM_TOP_MARGIN = 0.3; // Mindestabstand des Balkens vom oberen Rand, in Linienabständen
const COLUMN_GAP = 0.35; // Köpfe näher als das (in Linienabständen) stehen übereinander und teilen sich einen Hals

function normalizeBeams(list, heads) {
  if (!Array.isArray(list) || !heads.length) return [];
  const ids = new Set(heads.map((h) => h.i));
  const taken = new Set();
  const out = [];
  for (const raw of list) {
    if (!Array.isArray(raw)) continue;
    const beam = [];
    for (const i of raw) if (Number.isInteger(i) && ids.has(i) && !taken.has(i) && !beam.includes(i)) beam.push(i);
    if (beam.length < 2) continue;
    for (const i of beam) taken.add(i);
    out.push(beam);
    if (out.length >= SK_MAX_BEAMS) break;
  }
  return out;
}

// Ansatz des Halses an einem Kopf (rechts oben am Kopf). gap = Linienabstand in denselben Einheiten wie x/y.
export function stemAnchor(head, gap) {
  if (head.t === "cymbal") return { x: head.x + gap * 0.42, y: head.y - gap * 0.42 };
  return { x: head.x + gap * 0.58, y: head.y - gap * 0.12 };
}

// Köpfe nach Spalten (gleiche x-Position) gruppieren, links nach rechts.
export function headColumns(heads, gap) {
  const sorted = [...heads].sort((a, b) => a.x - b.x);
  const cols = [];
  for (const h of sorted) {
    const last = cols[cols.length - 1];
    if (last && h.x - last.x0 <= gap * COLUMN_GAP) last.heads.push(h);
    else cols.push({ x0: h.x, heads: [h] });
  }
  return cols.map((c) => c.heads);
}

// Geometrie aller Balken. heads = [{ i, t, x, y }] (Einheiten egal, z. B. Pixel oder viewBox), beams = [[i, ...]].
// Liefert je Balken { ids, stems: [{ x, y1, y2 }], bar: { x1, x2, y, th } } – y1 = unten am Kopf, y2 = oben am Balken.
export function beamLayout(heads, beams, gap) {
  const byId = new Map((heads || []).map((h) => [h.i, h]));
  const out = [];
  for (const ids of beams || []) {
    const members = ids.map((i) => byId.get(i)).filter(Boolean);
    const cols = headColumns(members, gap);
    if (cols.length < 2) continue;
    const top = Math.min(...members.map((h) => stemAnchor(h, gap).y));
    // Oberkante des Balkens: STEM_LEN über dem höchsten Kopf, aber nie über den oberen Rand der Skizze hinaus
    // (auf niedrigen Flächen, z. B. iPhone quer, werden die Hälse dann kürzer statt abgeschnitten).
    const y = Math.max(top - STEM_LEN * gap, gap * BEAM_TOP_MARGIN);
    const stems = cols.map((col) => {
      const low = col.reduce((a, b) => (b.y > a.y ? b : a)); // tiefster Kopf der Spalte
      const a = stemAnchor(low, gap);
      return { x: a.x, y1: a.y, y2: y };
    });
    out.push({ ids: members.map((h) => h.i), stems, bar: { x1: stems[0].x, x2: stems[stems.length - 1].x, y, th: BEAM_THICK * gap } });
  }
  return out;
}

// Ein neuer Balken aus einer Wischbewegung: getroffene Köpfe plus alle Köpfe, die dazwischen liegen (in x-Richtung,
// nicht zu weit ober- oder unterhalb). Gibt die Nummern zurück oder null, wenn weniger als zwei Spalten dabei sind.
export function beamFromPath(heads, path, gap, tol = ERASE_TOLERANCE) {
  if (!heads?.length || !path?.length) return null;
  const limit = tol + gap * 0.6;
  const near = (h) => {
    if (path.length === 1) return Math.hypot(h.x - path[0][0], h.y - path[0][1]) <= limit;
    for (let k = 1; k < path.length; k += 1) if (distToSegment(h.x, h.y, path[k - 1][0], path[k - 1][1], path[k][0], path[k][1]) <= limit) return true;
    return false;
  };
  const hit = heads.filter(near);
  if (!hit.length) return null;
  const x0 = Math.min(...hit.map((h) => h.x)) - gap * COLUMN_GAP, x1 = Math.max(...hit.map((h) => h.x)) + gap * COLUMN_GAP;
  const y0 = Math.min(...hit.map((h) => h.y)) - gap * 6, y1 = Math.max(...hit.map((h) => h.y)) + gap * 6;
  const members = heads.filter((h) => h.x >= x0 && h.x <= x1 && h.y >= y0 && h.y <= y1);
  if (headColumns(members, gap).length < 2) return null;
  return members.sort((a, b) => a.x - b.x || a.y - b.y).map((h) => h.i);
}

// Neuen Balken hinzufügen: die Köpfe verlassen ihre alten Balken; was dort zu wenig übrig bleibt, fällt weg.
export function addBeam(beams, ids, heads, gap) {
  const set = new Set(ids);
  const rest = (beams || []).map((b) => b.filter((i) => !set.has(i)));
  return pruneBeams([...rest, [...ids]], heads, gap);
}

// Balken aufräumen: Nummern ohne Kopf raus, Balken mit weniger als zwei Spalten weg.
export function pruneBeams(beams, heads, gap) {
  const byId = new Map((heads || []).map((h) => [h.i, h]));
  const out = [];
  for (const b of beams || []) {
    const ids = b.filter((i) => byId.has(i));
    if (headColumns(ids.map((i) => byId.get(i)), gap).length >= 2) out.push(ids);
  }
  return out.length === (beams || []).length && out.every((b, k) => b.length === beams[k].length) ? beams : out;
}

// Radierer auf einem Balken (Balken oder Hals getroffen): der Balken verschwindet, die Köpfe bleiben.
export function eraseBeams(beams, heads, from, to = from, gap = 0, tol = ERASE_TOLERANCE) {
  const list = beams || [];
  if (!list.length) return list;
  const lay = beamLayout(heads, list, gap);
  const hitIds = new Set();
  for (const b of lay) {
    const midY = b.bar.y + b.bar.th / 2;
    let hit = segmentDistance([b.bar.x1, midY], [b.bar.x2, midY], from, to) <= tol + b.bar.th / 2;
    if (!hit) hit = b.stems.some((st) => segmentDistance([st.x, st.y1], [st.x, st.y2], from, to) <= tol);
    if (hit) hitIds.add(b.ids[0]);
  }
  if (!hitIds.size) return list;
  return list.filter((b) => !b.some((i) => hitIds.has(i)));
}

// Nächste freie Kopfnummer.
export const nextHeadId = (heads) => (heads || []).reduce((m, h) => Math.max(m, h.i || 0), 0) + 1;

// Köpfe in viewBox-Einheiten (für Vorschau und Zuschnitt).
export function headsInView(sketch) {
  return (sketch?.n || []).map((h) => ({ ...h, y: headViewY(sketch, h) }));
}

// ---------- Rhythmus-Raster (Schritt 5) ----------
// 1 Takt pro Notenzeile, abgeleitet aus der Taktart: gr = "16" (16tel) oder "3" (Triolen), weggelassen = Aus.
// Nur als Hilfslinien + X-Einrasten im Malfeld; die fertige Skizze im Songablauf zeigt keine Rasterlinien.
export const GRID_MODES = ["16", "3"];
export const GRID_MAX_COLS = 32; // Obergrenze für sehr große Taktarten (z. B. 16/2), damit das Raster lesbar bleibt

export function normalizeGrid(v) {
  return v === "16" || v === "3" ? v : null;
}

// Spaltenzahl und Haupt-Zählzeit-Abstand (beatStep) für eine Taktart und Raster-Art.
// Ungültige/leere Taktart fällt auf 4/4 zurück.
// Bei /8-Takten im Triolen-Raster: 6/8, 9/8, 12/8 (durch 3 teilbar) sind bereits 3er-Gruppen → Zähler Spalten (beatStep 3);
// ungerade /8-Takte wie 5/8 oder 7/8 bekommen 16tel-Triolen je Achtel (Zähler * 3, beatStep 3).
export function gridSpec(ts, mode) {
  const m = normalizeGrid(mode);
  if (!m) return null;
  const clean = normalizeTimeSig(ts) || DEFAULT_TIME_SIG;
  const [num, den] = clean.split("/").map(Number);
  let cols;
  let beatStep;
  if (m === "16") {
    if (den === 4) { cols = num * 4; beatStep = 4; }
    else if (den === 8) { cols = num * 2; beatStep = num % 3 === 0 ? 6 : 2; }
    else if (den === 2) { cols = num * 8; beatStep = 8; }
    else { cols = num; beatStep = num >= 4 ? 4 : 1; } // /16
  } else {
    if (den === 4) { cols = num * 3; beatStep = 3; }
    else if (den === 2) { cols = num * 6; beatStep = 6; }
    else if (den === 8) { cols = num % 3 === 0 ? num : num * 3; beatStep = 3; }
    else { cols = num % 3 === 0 ? num : num * 3; beatStep = 3; } // /16
  }
  if (cols > GRID_MAX_COLS) {
    const scale = cols / GRID_MAX_COLS;
    cols = GRID_MAX_COLS;
    beatStep = Math.max(1, Math.round(beatStep / scale));
  }
  return { cols, beatStep, ts: clean, mode: m };
}

// Horizontale Raster-Spalten passend zu staffLayout(sketch) (in denselben viewBox-Einheiten).
export function gridLayout(L, mode) {
  if (!L) return null;
  const spec = gridSpec(L.ts, mode);
  if (!spec) return null;
  const sigEnd = L.ts ? L.sigX + L.gap * 1.25 : L.x1;
  const gx1 = sigEnd + L.gap * 1.0;
  const gx2 = L.x2 - L.gap * 0.9;
  if (!(gx2 > gx1)) return null;
  const cols = [];
  const beats = [];
  for (let i = 0; i < spec.cols; i += 1) {
    const x = spec.cols === 1 ? (gx1 + gx2) / 2 : gx1 + (i / (spec.cols - 1)) * (gx2 - gx1);
    cols.push(x);
    beats.push(i % spec.beatStep === 0);
  }
  const y1 = L.lines[0] - L.gap * 1.1;
  const y2 = L.lines[L.lines.length - 1] + L.gap * 1.1;
  return { cols, beats, beatStep: spec.beatStep, mode: spec.mode, ts: spec.ts, y1, y2 };
}

// Nächste Raster-Spalte zu einer X-Position in viewBox-Einheiten.
export function nearestGridX(L, mode, xView) {
  const g = gridLayout(L, mode);
  if (!g || !g.cols.length) return null;
  let best = g.cols[0];
  let bestDist = Math.abs(best - xView);
  for (let i = 1; i < g.cols.length; i += 1) {
    const d = Math.abs(g.cols[i] - xView);
    if (d < bestDist) { best = g.cols[i]; bestDist = d; }
  }
  return best;
}
