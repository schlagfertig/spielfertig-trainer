// Songablauf: Skizze pro Teil (Entwurf) – Skizzen-Zeile unter Lyrics/Drums eines Teils und das große Malfeld.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "./i18n.js";
import {
  DEFAULT_TIME_SIG, HEAD_TILT, decodeStrokes, encodeStrokes, addBeam, beamFromPath, beamLayout, eraseBeams, eraseHeads, eraseStrokes, fitRect, headsInView, nextHeadId, pruneBeams, STEM_WIDTH, frameToStored, hasSketch, hasStaff, headSize, headViewY,
  gridLayout, nearestGridX, nearestSnap, normalizeGrid, normalizeTimeSig, popUndo, pushUndo, sketchCropBox, sketchViewBox, staffLayout, storedToFrame, strokePath,
} from "./songSketch.js";

const STROKE = "#f2f4f5";
const STAFF_COLOR = "rgba(190, 202, 206, 0.34)"; // dezentes Hellgrau auf Anthrazit
const STAFF_SIG_COLOR = "rgba(206, 216, 219, 0.62)";
const GRID_BEAT_COLOR = "rgba(92, 200, 184, 0.26)"; // dezente Haupt-Zählzeiten in CI-Teal
const GRID_SUB_COLOR = "rgba(190, 202, 206, 0.14)"; // feine Unterteilungen in Hellgrau

const svgProps = { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" };
const UndoIcon = () => (<svg {...svgProps}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>);
const EraserIcon = () => (<svg {...svgProps}><path d="M7 21h13" /><path d="M4.5 15.5l8-8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L13 19H8z" /><path d="M9 11l5 5" /></svg>);
const PenSmallIcon = () => (<svg {...svgProps}><path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 7l3 3" /></svg>);

const DrumIcon = () => (<svg {...svgProps}><ellipse cx="12" cy="12" rx="6.2" ry="4.3" transform="rotate(-20 12 12)" fill="currentColor" stroke="none" /></svg>);
const CymbalIcon = () => (<svg {...svgProps}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeWidth="2.2" /></svg>);

const BeamIcon = () => (<svg {...svgProps}><path d="M8 17V6M17 15V4" strokeWidth="1.8" /><path d="M8 6L17 4" strokeWidth="3.2" strokeLinecap="butt" /><ellipse cx="6" cy="17.5" rx="2.6" ry="1.9" transform="rotate(-20 6 17.5)" fill="currentColor" stroke="none" /><ellipse cx="15" cy="15.5" rx="2.6" ry="1.9" transform="rotate(-20 15 15.5)" fill="currentColor" stroke="none" /></svg>);
const StaffIcon = () => (<svg {...svgProps}><path d="M3 6h18M3 9.5h18M3 13h18M3 16.5h18M3 20h18" strokeWidth="1.6" /></svg>);

const PenIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 7l3 3" />
  </svg>
);

// y ist als Anteil der Höhe gespeichert (0..1000), die viewBox ist aber 1000 × 1000·r hoch → y umrechnen.
const scaleY = (st, r) => (r === 1 ? st : st.map((v, i) => (i % 2 ? Math.round(v * r) : v)));

// Notensystem in der Vorschau (SVG, gleiche Geometrie wie im Malfeld).
function StaffSvg({ sketch }) {
  const L = staffLayout(sketch);
  const sw = Math.max(1.2, L.gap * 0.045);
  const [num, den] = L.ts ? L.ts.split("/") : [];
  return (
    <g className="sg-sk-staff">
      {L.lines.map((y, i) => <line key={i} x1={L.x1} x2={L.x2} y1={y} y2={y} stroke={STAFF_COLOR} strokeWidth={sw} />)}
      {L.ts ? (
        <text x={L.sigX} textAnchor="start" fill={STAFF_SIG_COLOR} fontFamily="Figtree, sans-serif" fontWeight="800" fontSize={L.gap * 1.75} textLength={L.gap * 1.25} lengthAdjust="spacingAndGlyphs">
          <tspan x={L.sigX} y={L.lines[1] + L.gap * 0.62}>{num}</tspan>
          <tspan x={L.sigX} y={L.lines[3] + L.gap * 0.62}>{den}</tspan>
        </text>
      ) : null}
    </g>
  );
}

// Balken als Viereck (Ecken ragen um die halbe Halsdicke über die Hälse hinaus, damit es sauber abschließt).
const beamPoints = (bar, sw) => {
  const x1 = bar.x1 - sw / 2, x2 = bar.x2 + sw / 2;
  return [x1, bar.y, x2, bar.y, x2, bar.y + bar.th, x1, bar.y + bar.th].join(" ");
};

// Notenköpfe in der Vorschau (SVG), gleiche Form und Größe wie im Malfeld.
function HeadsSvg({ sketch }) {
  const heads = Array.isArray(sketch?.n) ? sketch.n : [];
  if (!heads.length) return null;
  const r = sketch.r || 1;
  const gap = headSize(sketch);
  const beams = beamLayout(headsInView(sketch), sketch.b, gap);
  const sw = Math.max(1.2, gap * STEM_WIDTH);
  return (
    <g className="sg-sk-heads">
      {beams.map((bm, k) => (
        <g key={"b" + k} className="sg-sk-beam">
          {bm.stems.map((st, j) => <line key={j} x1={st.x} x2={st.x} y1={st.y1} y2={st.y2} stroke={STROKE} strokeWidth={sw} />)}
          <polygon points={beamPoints(bm.bar, sw)} fill={STROKE} />
        </g>
      ))}
      {heads.map((hd, i) => {
        const x = hd.x;
        const y = headViewY(sketch, hd);
        if (hd.t === "cymbal") {
          const a = gap * 0.42;
          const sw = Math.max(1.2, gap * 0.11);
          return (
            <g key={i} stroke={STROKE} strokeWidth={sw} strokeLinecap="round">
              <line x1={x - a} y1={y - a} x2={x + a} y2={y + a} />
              <line x1={x + a} y1={y - a} x2={x - a} y2={y + a} />
            </g>
          );
        }
        return <ellipse key={i} cx={x} cy={y} rx={gap * 0.62} ry={gap * 0.46} transform={`rotate(${HEAD_TILT} ${x} ${y})`} fill={STROKE} />;
      })}
    </g>
  );
}

// Kleine Vorschau der Skizze (SVG, bleibt auf jeder Größe scharf).
export function SketchThumb({ sketch, className = "" }) {
  const staff = hasStaff(sketch);
  const vb = sketchCropBox(sketch);
  return (
    <svg className={`sg-sk-svg ${className}`} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" style={{ aspectRatio: `${vb.w} / ${vb.h}` }} aria-hidden="true" focusable="false">
      {staff ? <StaffSvg sketch={sketch} /> : null}
      {(sketch.s || []).map((st, i) => (
        <path key={i} d={strokePath(scaleY(st, sketch.r || 1))} fill="none" stroke={STROKE} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      <HeadsSvg sketch={sketch} />
    </svg>
  );
}

// Eigene Zeile unter Lyrics/Drums eines Teils: ohne Skizze „✎ Skizze hinzufügen“ (gestrichelt), mit Skizze die Zeichnung
// über die volle Breite, eingepasst mit gleichem Seitenverhältnis. Antippen öffnet das Malfeld.
export function SketchButton({ part, name, onOpen, small = false }) {
  const has = hasSketch(part);
  if (!has && small) return null; // Gesamtansicht: ohne Skizze keine Zeile
  return (
    <button
      type="button"
      className={`sg-sk${small ? " sg-sk-sm" : ""}${has ? " has" : ""}`}
      data-sketch={part.id}
      onClick={onOpen}
      aria-label={`${has ? t("Skizze bearbeiten") : t("Skizze hinzufügen")}: ${name}`}
      title={has ? t("Skizze bearbeiten") : t("Skizze hinzufügen")}
    >
      {has ? <SketchThumb sketch={part.sketch} /> : (<><PenIcon /><span>{t("Skizze hinzufügen")}</span></>)}
    </button>
  );
}

// Notensystem hinter die Striche zeichnen. staffView = { staff: { on, ts }, frame, size } in Pixeln der Fläche.
// Gerechnet wird über die gespeicherte Form: frame → f, dann staffLayout (zentrale Geometrie).
function drawStaff(ctx, view) {
  const { staff, frame, size } = view || {};
  if (!staff?.on || !frame || !(size?.w > 0) || !(size?.h > 0)) return;
  const r = size.h / size.w;
  const L = staffLayout({ r, st: 1, ts: staff.ts, f: frameToStored(frame, size.w, size.h) });
  const k = size.w / 1000; // viewBox-Einheiten → Pixel
  ctx.save();
  const G = staff.grid ? gridLayout(L, staff.grid) : null;
  if (G) {
    ctx.save();
    ctx.lineCap = "butt";
    for (let i = 0; i < G.cols.length; i += 1) {
      const x = G.cols[i] * k;
      const beat = G.beats[i];
      ctx.strokeStyle = beat ? GRID_BEAT_COLOR : GRID_SUB_COLOR;
      ctx.lineWidth = beat ? Math.max(1, L.gap * k * 0.04) : Math.max(0.8, L.gap * k * 0.025);
      ctx.setLineDash(beat ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, G.y1 * k);
      ctx.lineTo(x, G.y2 * k);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.strokeStyle = STAFF_COLOR;
  ctx.lineWidth = Math.max(1, L.gap * k * 0.05);
  ctx.lineCap = "butt";
  for (const y of L.lines) {
    ctx.beginPath();
    ctx.moveTo(L.x1 * k, y * k);
    ctx.lineTo(L.x2 * k, y * k);
    ctx.stroke();
  }
  if (L.ts) {
    const [num, den] = L.ts.split("/");
    ctx.fillStyle = STAFF_SIG_COLOR;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${L.gap * k * 1.75}px Figtree, sans-serif`;
    const cx = (L.sigX + L.gap * 0.62) * k;
    ctx.fillText(num, cx, L.lines[1] * k, L.gap * 1.25 * k);
    ctx.fillText(den, cx, L.lines[3] * k, L.gap * 1.25 * k);
  }
  ctx.restore();
}


// Notenkopf zeichnen. (x, y) = Mittelpunkt in Pixeln, gap = Linienabstand in Pixeln.
function drawHead(ctx, type, x, y, gap) {
  ctx.save();
  ctx.fillStyle = STROKE;
  ctx.strokeStyle = STROKE;
  if (type === "cymbal") {
    const a = gap * 0.42;
    ctx.lineWidth = Math.max(1.2, gap * 0.11);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - a, y - a); ctx.lineTo(x + a, y + a);
    ctx.moveTo(x + a, y - a); ctx.lineTo(x - a, y + a);
    ctx.stroke();
  } else {
    ctx.translate(x, y);
    ctx.rotate((HEAD_TILT * Math.PI) / 180);
    ctx.beginPath();
    ctx.ellipse(0, 0, gap * 0.62, gap * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAll(canvas, strokes, current, staffView, heads) {
  const ctx = canvas.getContext("2d");
  const dpr = canvas.width / (canvas.clientWidth || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  ctx.strokeStyle = STROKE;
  ctx.fillStyle = STROKE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (staffView) drawStaff(ctx, staffView);
  ctx.lineWidth = Math.max(2.5, Math.min(5, canvas.clientWidth / 160));
  const all = current ? [...strokes, current] : strokes;
  for (const pts of all) {
    if (!pts.length) continue;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    // Gerade Stücke zwischen dicht gesetzten Punkten: wirkt glatt, Ecken (z. B. Akzent „>“, Pfeilspitzen) bleiben scharf.
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  if (heads?.list?.length) {
    const sw = Math.max(1.2, heads.gap * STEM_WIDTH);
    ctx.save();
    ctx.strokeStyle = STROKE;
    ctx.fillStyle = STROKE;
    ctx.lineWidth = sw;
    ctx.lineCap = "butt";
    for (const bm of beamLayout(heads.list, heads.beams, heads.gap)) {
      for (const st of bm.stems) { ctx.beginPath(); ctx.moveTo(st.x, st.y1); ctx.lineTo(st.x, st.y2); ctx.stroke(); }
      ctx.fillRect(bm.bar.x1 - sw / 2, bm.bar.y, bm.bar.x2 - bm.bar.x1 + sw, bm.bar.th);
    }
    ctx.restore();
    for (const hd of heads.list) drawHead(ctx, hd.t, hd.x, hd.y, heads.gap);
  }
  if (heads?.preview?.length > 1) {
    // Balken-Werkzeug: Wischweg dezent in Teal anzeigen
    ctx.save();
    ctx.strokeStyle = "rgba(92, 200, 184, 0.55)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(heads.preview[0][0], heads.preview[0][1]);
    for (let i = 1; i < heads.preview.length; i += 1) ctx.lineTo(heads.preview[i][0], heads.preview[i][1]);
    ctx.stroke();
    ctx.restore();
  }
}

// Großes Malfeld wie das Unterschriftsfeld auf digitalen Verträgen.
export function SketchPad({ part, name, onSave, onClose }) {
  const canvasRef = useRef(null);
  const strokes = useRef(null); // Pixel-Koordinaten der Fläche, auf der gezeichnet wurde
  const size = useRef({ w: 0, h: 0 });
  const current = useRef(null);
  const activeId = useRef(null);
  const [empty, setEmpty] = useState(!hasSketch(part));
  const [confirmClear, setConfirmClear] = useState(false);
  const undoStack = useRef([]); // Stände vor jedem Schritt (für „Rückgängig“)
  const [canUndo, setCanUndo] = useState(false);
  const [eraseMode, setEraseMode] = useState(false); // false = Stift, true = Radierer
  const eraseModeRef = useRef(false);
  const eraseGesture = useRef(null); // { before, last, changed } während einer Radierer-Bewegung
  const heads = useRef(null); // Notenköpfe in Pixeln: { t, x, y, p }
  const [tool, setTool] = useState("pen"); // pen | erase | drum | cymbal
  const toolRef = useRef("pen");
  const stampGesture = useRef(false);
  const beams = useRef([]); // Balken: Listen von Kopfnummern
  const beamGesture = useRef(null); // Wischweg des Balken-Werkzeugs
  const snapNow = () => ({ s: strokes.current || [], h: heads.current || [], b: beams.current || [] });
  const remember = () => { undoStack.current = pushUndo(undoStack.current, snapNow()); setCanUndo(true); };
  // Notensystem: an/aus und Taktart; frame = Bereich in Pixeln, zu dem das System gehört (wandert beim Drehen mit).
  const initGrid = hasStaff(part.sketch) ? normalizeGrid(part.sketch?.gr) : null;
  const [staffOn, setStaffOn] = useState(hasStaff(part.sketch));
  const [timeSig, setTimeSig] = useState(normalizeTimeSig(part.sketch?.ts) || DEFAULT_TIME_SIG);
  const [sigText, setSigText] = useState(normalizeTimeSig(part.sketch?.ts) || DEFAULT_TIME_SIG);
  const [sigOpen, setSigOpen] = useState(false);
  const [grid, setGrid] = useState(initGrid);
  const staffRef = useRef({ on: hasStaff(part.sketch), ts: normalizeTimeSig(part.sketch?.ts) || DEFAULT_TIME_SIG, grid: initGrid });
  const frame = useRef(null);
  const staffView = () => ({ staff: staffRef.current, frame: frame.current, size: size.current });


  const layoutNow = () => {
    const { w, h } = size.current;
    if (!staffRef.current.on || !frame.current || !(w > 0) || !(h > 0)) return null;
    const r = h / w;
    const L = staffLayout({ r, st: 1, ts: staffRef.current.ts, f: frameToStored(frame.current, w, h) });
    return { L, k: w / 1000 };
  };
  const headGapPx = () => {
    const lay = layoutNow();
    if (lay) return lay.L.gap * lay.k;
    return 44 * (size.current.w / 1000);
  };
  const headsView = () => ({ list: heads.current || [], gap: headGapPx(), beams: beams.current || [], preview: beamGesture.current });
  const syncHeadY = () => {
    const lay = layoutNow();
    if (!lay) return;
    heads.current = (heads.current || []).map((hd) => (Number.isInteger(hd.p) && hd.p < lay.L.snap.length ? { ...hd, y: lay.L.snap[hd.p] * lay.k } : hd));
  };
  const decodeHeads = (sketch, w, h) => {
    if (!sketch || !Array.isArray(sketch.n)) return [];
    const fit = fitRect(1000, 1000 * (sketch.r || 1), w, h);
    return sketch.n.map((hd) => ({
      t: hd.t === "cymbal" ? "cymbal" : "drum",
      x: fit.x + (hd.x / 1000) * fit.w,
      y: fit.y + (hd.y / 1000) * fit.h,
      p: Number.isInteger(hd.p) ? hd.p : null,
      i: hd.i,
    }));
  };
  const mapHeads = (list, ow, oh, nw, nh) => {
    const fit = fitRect(ow, oh, nw, nh);
    const k = fit.w / ow;
    return (list || []).map((hd) => ({ ...hd, x: fit.x + hd.x * k, y: fit.y + hd.y * k }));
  };
  const isEmpty = () => !(strokes.current || []).length && !(heads.current || []).length;

  const fit = () => {
    const c = canvasRef.current;
    if (!c) return;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (strokes.current === null) {
      strokes.current = hasSketch(part) ? decodeStrokes(part.sketch, w, h) : [];
      heads.current = hasSketch(part) ? decodeHeads(part.sketch, w, h) : [];
      beams.current = hasSketch(part) && Array.isArray(part.sketch.b) ? part.sketch.b.map((b) => [...b]) : [];
      if (hasSketch(part)) {
        // Die gespeicherte Skizze liegt eingepasst in der Fläche; das Notensystem gehört zu diesem Bereich.
        const fit0 = fitRect(1000, 1000 * (part.sketch.r || 1), w, h);
        const fr = storedToFrame(part.sketch.f, fit0.w, fit0.h);
        frame.current = { x: fit0.x + fr.x, y: fit0.y + fr.y, w: fr.w, h: fr.h };
      } else frame.current = { x: 0, y: 0, w, h };
    } else if (size.current.w && (size.current.w !== w || size.current.h !== h)) {
      // Gedreht oder Fenster geändert: vorhandene Striche mitnehmen (eingepasst).
      const ow = size.current.w, oh = size.current.h;
      const saved = encodeStrokes(strokes.current, ow, oh);
      strokes.current = saved ? decodeStrokes(saved, w, h) : [];
      // Rückgängig-Verlauf genauso mitnehmen.
      undoStack.current = undoStack.current.map((snap) => {
        const e = encodeStrokes(snap.s, ow, oh);
        return { s: e ? decodeStrokes(e, w, h) : [], h: mapHeads(snap.h, ow, oh, w, h), b: snap.b };
      });
      heads.current = mapHeads(heads.current, ow, oh, w, h);
      // Notensystem-Bereich genauso einpassen.
      const m = fitRect(ow, oh, w, h);
      const k = m.w / ow;
      const fr = frame.current || { x: 0, y: 0, w: ow, h: oh };
      frame.current = { x: m.x + fr.x * k, y: m.y + fr.y * k, w: fr.w * k, h: fr.h * k };
    }
    size.current = { w, h };
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    syncHeadY();
    drawAll(c, strokes.current, current.current, staffView(), headsView());
  };

  useLayoutEffect(() => {
    fit();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => fit()) : null;
    ro?.observe(canvasRef.current);
    window.addEventListener("resize", fit);
    return () => { ro?.disconnect(); window.removeEventListener("resize", fit); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Seite hinter dem Malfeld nicht mitscrollen; Esc = Abbrechen.
  useEffect(() => {
    const de = document.documentElement;
    de.classList.add("sf-scroll-lock");
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { de.classList.remove("sf-scroll-lock"); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };
  const redraw = () => { if (canvasRef.current) { syncHeadY(); drawAll(canvasRef.current, strokes.current || [], current.current, staffView(), headsView()); } };
  useEffect(() => { redraw(); }, [staffOn, timeSig, grid]); // eslint-disable-line react-hooks/exhaustive-deps

  function down(e) {
    if (activeId.current !== null) return; // zweiter Finger (z. B. Handballen) wird ignoriert
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    activeId.current = e.pointerId;
    try { canvasRef.current.setPointerCapture(e.pointerId); } catch { /* egal */ }
    setConfirmClear(false);
    if (toolRef.current === "erase") {
      const pt = pos(e);
      const before = snapNow();
      const next = eraseStrokes(before.s, pt);
      const g0 = headGapPx();
      const nextH = eraseHeads(before.h, pt, pt, g0);
      // Kopf getroffen: Kopf weg (und aus seinem Balken). Sonst: Balken oder Hals getroffen → nur der Balken weg.
      const nextB = nextH !== before.h ? pruneBeams(before.b, nextH, g0) : eraseBeams(before.b, before.h, pt, pt, g0);
      eraseGesture.current = { before, last: pt, changed: next !== before.s || nextH !== before.h || nextB !== before.b };
      strokes.current = next;
      heads.current = nextH;
      beams.current = nextB;
      if (eraseGesture.current.changed) setEmpty(isEmpty());
      redraw();
      return;
    }
    if (toolRef.current === "drum" || toolRef.current === "cymbal") {
      const pt = pos(e);
      remember();
      let x = pt[0];
      let y = pt[1];
      let sp = null;
      const lay = layoutNow();
      if (lay) {
        sp = nearestSnap(lay.L, pt[1] / lay.k);
        y = lay.L.snap[sp] * lay.k;
        if (staffRef.current.grid) {
          const gx = nearestGridX(lay.L, staffRef.current.grid, pt[0] / lay.k);
          if (gx !== null) x = gx * lay.k;
        }
      }
      heads.current = [...(heads.current || []), { t: toolRef.current, x, y, p: sp, i: nextHeadId(heads.current) }];
      stampGesture.current = true;
      setEmpty(false);
      redraw();
      return;
    }
    if (toolRef.current === "beam") {
      beamGesture.current = [pos(e)];
      redraw();
      return;
    }
    current.current = [pos(e)];
    redraw();
  }
  function move(e) {
    if (stampGesture.current && e.pointerId === activeId.current) return;
    if (e.pointerId !== activeId.current || (!current.current && !eraseGesture.current && !beamGesture.current)) return;
    e.preventDefault();
    const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    if (eraseGesture.current) {
      const g = eraseGesture.current;
      for (const ev of list.length ? list : [e]) {
        const pt = pos(ev);
        const next = eraseStrokes(strokes.current || [], g.last, pt);
        const g0 = headGapPx();
        const nextH = eraseHeads(heads.current || [], g.last, pt, g0);
        const nextB = nextH !== heads.current ? pruneBeams(beams.current, nextH, g0) : eraseBeams(beams.current, heads.current || [], g.last, pt, g0);
        if (next !== strokes.current) { strokes.current = next; g.changed = true; }
        if (nextH !== heads.current) { heads.current = nextH; g.changed = true; }
        if (nextB !== beams.current) { beams.current = nextB; g.changed = true; }
        g.last = pt;
      }
      if (g.changed) setEmpty(isEmpty());
      redraw();
      return;
    }
    if (beamGesture.current) {
      for (const ev of list.length ? list : [e]) beamGesture.current.push(pos(ev));
      redraw();
      return;
    }
    for (const ev of list.length ? list : [e]) current.current.push(pos(ev));
    redraw();
  }
  function up(e) {
    if (e.pointerId !== activeId.current) return;
    activeId.current = null;
    if (stampGesture.current) {
      stampGesture.current = false;
      redraw();
      return;
    }
    if (beamGesture.current) {
      const path = beamGesture.current;
      beamGesture.current = null;
      const g0 = headGapPx();
      const ids = beamFromPath(heads.current || [], path, g0);
      if (ids) {
        remember();
        beams.current = addBeam(beams.current, ids, heads.current || [], g0);
      }
      redraw();
      return;
    }
    if (eraseGesture.current) {
      const g = eraseGesture.current;
      eraseGesture.current = null;
      if (g.changed) { undoStack.current = pushUndo(undoStack.current, g.before); setCanUndo(true); } // eine Radierer-Bewegung = ein Schritt
      redraw();
      return;
    }
    if (current.current) {
      remember();
      strokes.current = [...(strokes.current || []), current.current];
      current.current = null;
      setEmpty(false);
    }
    redraw();
  }

  function clear() {
    if (!isEmpty()) remember();
    strokes.current = [];
    heads.current = [];
    beams.current = [];
    current.current = null;
    setEmpty(true);
    setConfirmClear(false);
    redraw();
  }
  function undo() {
    const res = popUndo(undoStack.current);
    if (!res.strokes) return;
    undoStack.current = res.stack;
    setCanUndo(res.stack.length > 0);
    strokes.current = res.strokes.s || [];
    heads.current = res.strokes.h || [];
    beams.current = res.strokes.b || [];
    current.current = null;
    setEmpty(isEmpty());
    setConfirmClear(false);
    redraw();
  }
  function setMode(next) {
    const mode = next === true ? "erase" : next === false ? "pen" : next;
    toolRef.current = mode;
    setTool(mode);
    eraseModeRef.current = mode === "erase";
    setEraseMode(mode === "erase");
    setConfirmClear(false);
  }
  function toggleStaff() {
    const on = !staffRef.current.on;
    if (on && !frame.current) frame.current = { x: 0, y: 0, w: size.current.w, h: size.current.h };
    // Neu eingeschaltet auf einer anders geformten Fläche: das System gehört zur jetzigen Fläche.
    if (on && !hasStaff(part.sketch) && frame.current && (frame.current.w < size.current.w * 0.999 || frame.current.h < size.current.h * 0.999) && !(strokes.current || []).length) {
      frame.current = { x: 0, y: 0, w: size.current.w, h: size.current.h };
    }
    staffRef.current = { ...staffRef.current, on };
    if (on) {
      const lay = layoutNow();
      if (lay) heads.current = (heads.current || []).map((hd) => {
        const sp = nearestSnap(lay.L, hd.y / lay.k);
        return { ...hd, p: sp, y: lay.L.snap[sp] * lay.k };
      });
    } else {
      heads.current = (heads.current || []).map((hd) => ({ ...hd, p: null }));
    }
    setStaffOn(on);
    setSigOpen(false);
    setConfirmClear(false);
  }
  function setGridMode(next) {
    const gr = normalizeGrid(next);
    staffRef.current = { ...staffRef.current, grid: gr };
    setGrid(gr);
    setConfirmClear(false);
  }
  function commitSig(v) {
    const ts = normalizeTimeSig(v);
    if (ts) {
      staffRef.current = { ...staffRef.current, ts };
      setTimeSig(ts);
      setSigText(ts);
    } else setSigText(staffRef.current.ts); // ungültig: zurück zur letzten gültigen Taktart
  }
  function done() {
    commitSig(sigText);
    const { w, h } = size.current;
    const enc = encodeStrokes(strokes.current || [], w, h);
    const q = (v, sz) => Math.min(1000, Math.max(0, Math.round((v / sz) * 1000)));
    const n = (heads.current || []).map((hd) => ({
      t: hd.t,
      x: q(hd.x, w),
      y: q(hd.y, h),
      p: staffRef.current.on && Number.isInteger(hd.p) ? hd.p : null,
      i: hd.i,
    }));
    const b = n.length ? pruneBeams(beams.current, heads.current || [], headGapPx()) : [];
    const nb = n.length && b.length ? { n, b } : n.length ? { n } : {};
    const r = enc ? enc.r : Math.round((h / w) * 1000) / 1000;
    const strokesSaved = enc ? enc.s : [];
    if (!staffRef.current.on) {
      if (!strokesSaved.length && !n.length) { onSave(null); return; }
      onSave({ r, s: strokesSaved, ...nb });
      return;
    }
    const ts = normalizeTimeSig(sigText) || staffRef.current.ts;
    const gr = normalizeGrid(staffRef.current.grid);
    const f = frameToStored(frame.current, w, h);
    onSave({ r, s: strokesSaved, st: 1, ts, ...(gr ? { gr } : {}), ...(f ? { f } : {}), ...nb });
  }

  return createPortal(
    <div className="sg-sk-back" role="dialog" aria-modal="true" aria-label={`${t("Skizze")}: ${name}`}>
      <div className="sg-sk-top">
        <span className="sg-sk-title">{t("Skizze")} · {name}</span>
        <div className="sg-sk-tools">
          {confirmClear ? (
            <>
              <span className="sg-sk-ask">{t("Skizze löschen?")}</span>
              <button type="button" className="sg-btn" onClick={clear}>{t("Ja, löschen")}</button>
              <button type="button" className="sg-btn" onClick={() => setConfirmClear(false)}>{t("Abbrechen")}</button>
            </>
          ) : (
            <>
              <button type="button" className="sg-btn" onClick={() => setConfirmClear(true)} disabled={empty}>{t("Löschen")}</button>
              <button type="button" className="sg-btn" onClick={onClose}>{t("Abbrechen")}</button>
              <button type="button" className="sg-btn sg-btn-main" onClick={done}>{t("Fertig")}</button>
            </>
          )}
        </div>
      {/* Rückgängig und Umschalter Stift / Radierer, eigene Zeile über der Zeichenfläche */}
      <div className="sg-sk-modes" role="group" aria-label={`${t("Stift")} / ${t("Radierer")}`}>
        <button type="button" className="sg-btn sg-sk-undo" onClick={undo} disabled={!canUndo} aria-label={t("Rückgängig")} title={t("Rückgängig")}><UndoIcon /><span>{t("Rückgängig")}</span></button>
        <div className="sg-sk-seg" role="group" aria-label={`${t("Stift")} / ${t("Radierer")}`}>
          <button type="button" className={`sg-btn sg-sk-mode${tool === "pen" ? " on" : ""}`} aria-pressed={tool === "pen"} onClick={() => setMode("pen")}><PenSmallIcon /><span>{t("Stift")}</span></button>
          <button type="button" className={`sg-btn sg-sk-mode${eraseMode ? " on" : ""}`} aria-pressed={eraseMode} onClick={() => setMode(true)}><EraserIcon /><span>{t("Radierer")}</span></button>
          <button type="button" className={`sg-btn sg-sk-mode sg-sk-stamp${tool === "drum" ? " on" : ""}`} aria-pressed={tool === "drum"} onClick={() => setMode("drum")}><DrumIcon /><span>{t("Trommel")}</span></button>
          <button type="button" className={`sg-btn sg-sk-mode sg-sk-stamp${tool === "cymbal" ? " on" : ""}`} aria-pressed={tool === "cymbal"} onClick={() => setMode("cymbal")}><CymbalIcon /><span>{t("Becken")}</span></button>
        </div>
      </div>
      </div>
      <div className="sg-sk-modes sg-sk-staffrow">
        <button type="button" className={`sg-btn sg-sk-staffbtn${staffOn ? " on" : ""}`} aria-pressed={staffOn} onClick={toggleStaff}><StaffIcon /><span>{t("Notensystem")}</span></button>
        {staffOn && sigOpen ? (
          <span className="sg-sk-sigedit">
            <label htmlFor="sg-sk-sig">{t("Taktart")}</label>
            <input
              id="sg-sk-sig"
              className="sg-sk-siginput"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={5}
              autoFocus
              value={sigText}
              onFocus={(e) => e.target.select()}
              onChange={(e) => { const v = e.target.value.replace(/[^0-9/]/g, ""); setSigText(v); const ts = normalizeTimeSig(v); if (ts) { staffRef.current = { ...staffRef.current, ts }; setTimeSig(ts); } }}
              onBlur={(e) => { commitSig(e.target.value); setSigOpen(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") { commitSig(e.currentTarget.value); setSigOpen(false); } e.stopPropagation(); }}
            />
          </span>
        ) : staffOn ? (
          <>
            <button type="button" className={`sg-btn sg-sk-sigbtn${sigOpen ? " on" : ""}`} aria-expanded={sigOpen} onClick={() => { setSigText(staffRef.current.ts); setSigOpen(!sigOpen); }} aria-label={`${t("Taktart")}: ${timeSig}`}><span className="sg-sk-sigval">{timeSig}</span><span className="sg-sk-siglbl">{t("Taktart")}</span></button>
            <div className="sg-sk-grid" role="group" aria-label={t("Raster")}>
              <button type="button" className={`sg-btn sg-sk-gridbtn${!grid ? " on" : ""}`} aria-pressed={!grid} onClick={() => setGridMode(null)}>{t("Aus")}</button>
              <button type="button" className={`sg-btn sg-sk-gridbtn${grid === "16" ? " on" : ""}`} aria-pressed={grid === "16"} onClick={() => setGridMode("16")}>{t("16tel", null, "grid")}</button>
              <button type="button" className={`sg-btn sg-sk-gridbtn${grid === "3" ? " on" : ""}`} aria-pressed={grid === "3"} onClick={() => setGridMode("3")}>{t("Triolen")}</button>
            </div>
          </>
        ) : null}
        {/* Balken: Werkzeug für Noten, steht deshalb in der Zeile beim Notensystem (die obere Werkzeugzeile ist auf dem iPhone voll). */}
        {staffOn && sigOpen ? null : (
          <button type="button" className={"sg-btn sg-sk-mode sg-sk-beambtn" + (tool === "beam" ? " on" : "")} aria-pressed={tool === "beam"} onClick={() => setMode("beam")}><BeamIcon /><span>{t("Balken")}</span></button>
        )}
      </div>
      {/* Nur iPhone im Hochformat (per CSS): Tipp zum Querformat. Liegt über den Knöpfen, nicht über der Zeichenfläche. */}
      <p className="sg-sk-rotate">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M20 9a8 8 0 0 1 0 6M20 15l-2-1M20 15l1-2" /></svg>
        <span>{t("Tipp: Dreh dein iPhone quer, dann hast du mehr Platz zum Zeichnen.")}</span>
      </p>
      <div className="sg-sk-area">
        <canvas
          ref={canvasRef}
          className={`sg-sk-canvas${eraseMode ? " erase" : ""}${tool === "drum" || tool === "cymbal" ? " stamp" : ""}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {empty && !eraseMode && !staffOn ? <p className="sg-sk-hint" aria-hidden="true">{t("Hier mit dem Finger oder Stift zeichnen")}</p> : null}
      </div>
    </div>,
    document.body,
  );
}
