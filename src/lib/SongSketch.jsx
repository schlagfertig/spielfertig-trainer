// Songablauf: Skizze pro Teil (Entwurf) – Skizzen-Zeile unter Lyrics/Drums eines Teils und das große Malfeld.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "./i18n.js";
import { decodeStrokes, encodeStrokes, eraseStrokes, hasSketch, popUndo, pushUndo, sketchCropBox, sketchViewBox, strokePath } from "./songSketch.js";

const STROKE = "#f2f4f5";

const svgProps = { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" };
const UndoIcon = () => (<svg {...svgProps}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>);
const EraserIcon = () => (<svg {...svgProps}><path d="M7 21h13" /><path d="M4.5 15.5l8-8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L13 19H8z" /><path d="M9 11l5 5" /></svg>);
const PenSmallIcon = () => (<svg {...svgProps}><path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 7l3 3" /></svg>);

const PenIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 7l3 3" />
  </svg>
);

// y ist als Anteil der Höhe gespeichert (0..1000), die viewBox ist aber 1000 × 1000·r hoch → y umrechnen.
const scaleY = (st, r) => (r === 1 ? st : st.map((v, i) => (i % 2 ? Math.round(v * r) : v)));

// Kleine Vorschau der Skizze (SVG, bleibt auf jeder Größe scharf).
export function SketchThumb({ sketch, className = "" }) {
  const vb = sketchCropBox(sketch);
  return (
    <svg className={`sg-sk-svg ${className}`} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" style={{ aspectRatio: `${vb.w} / ${vb.h}` }} aria-hidden="true" focusable="false">
      {sketch.s.map((st, i) => (
        <path key={i} d={strokePath(scaleY(st, sketch.r || 1))} fill="none" stroke={STROKE} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
      ))}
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

function drawAll(canvas, strokes, current) {
  const ctx = canvas.getContext("2d");
  const dpr = canvas.width / (canvas.clientWidth || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  ctx.strokeStyle = STROKE;
  ctx.fillStyle = STROKE;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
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
  const remember = (before) => { undoStack.current = pushUndo(undoStack.current, before); setCanUndo(true); };

  const fit = () => {
    const c = canvasRef.current;
    if (!c) return;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (strokes.current === null) {
      strokes.current = hasSketch(part) ? decodeStrokes(part.sketch, w, h) : [];
    } else if (size.current.w && (size.current.w !== w || size.current.h !== h)) {
      // Gedreht oder Fenster geändert: vorhandene Striche mitnehmen (eingepasst).
      const saved = encodeStrokes(strokes.current, size.current.w, size.current.h);
      strokes.current = saved ? decodeStrokes(saved, w, h) : [];
      // Rückgängig-Verlauf genauso mitnehmen.
      const ow = size.current.w, oh = size.current.h;
      undoStack.current = undoStack.current.map((st) => { const e = encodeStrokes(st, ow, oh); return e ? decodeStrokes(e, w, h) : []; });
    }
    size.current = { w, h };
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    drawAll(c, strokes.current, current.current);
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
  const redraw = () => drawAll(canvasRef.current, strokes.current || [], current.current);

  function down(e) {
    if (activeId.current !== null) return; // zweiter Finger (z. B. Handballen) wird ignoriert
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    activeId.current = e.pointerId;
    try { canvasRef.current.setPointerCapture(e.pointerId); } catch { /* egal */ }
    setConfirmClear(false);
    if (eraseModeRef.current) {
      const pt = pos(e);
      const before = strokes.current || [];
      const next = eraseStrokes(before, pt);
      eraseGesture.current = { before, last: pt, changed: next !== before };
      strokes.current = next;
      if (next !== before) setEmpty(!next.length);
      redraw();
      return;
    }
    current.current = [pos(e)];
    redraw();
  }
  function move(e) {
    if (e.pointerId !== activeId.current || (!current.current && !eraseGesture.current)) return;
    e.preventDefault();
    const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    if (eraseGesture.current) {
      const g = eraseGesture.current;
      for (const ev of list.length ? list : [e]) {
        const pt = pos(ev);
        const next = eraseStrokes(strokes.current || [], g.last, pt);
        if (next !== strokes.current) { strokes.current = next; g.changed = true; }
        g.last = pt;
      }
      if (g.changed) setEmpty(!(strokes.current || []).length);
      redraw();
      return;
    }
    for (const ev of list.length ? list : [e]) current.current.push(pos(ev));
    redraw();
  }
  function up(e) {
    if (e.pointerId !== activeId.current) return;
    activeId.current = null;
    if (eraseGesture.current) {
      const g = eraseGesture.current;
      eraseGesture.current = null;
      if (g.changed) remember(g.before); // eine Radierer-Bewegung = ein Schritt
      redraw();
      return;
    }
    if (current.current) {
      remember(strokes.current || []);
      strokes.current = [...(strokes.current || []), current.current];
      current.current = null;
      setEmpty(false);
    }
    redraw();
  }

  function clear() {
    if ((strokes.current || []).length) remember(strokes.current);
    strokes.current = [];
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
    strokes.current = res.strokes;
    current.current = null;
    setEmpty(!res.strokes.length);
    setConfirmClear(false);
    redraw();
  }
  function setMode(erase) {
    eraseModeRef.current = erase;
    setEraseMode(erase);
    setConfirmClear(false);
  }
  function done() {
    const { w, h } = size.current;
    onSave(encodeStrokes(strokes.current || [], w, h));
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
          <button type="button" className={`sg-btn sg-sk-mode${!eraseMode ? " on" : ""}`} aria-pressed={!eraseMode} onClick={() => setMode(false)}><PenSmallIcon /><span>{t("Stift")}</span></button>
          <button type="button" className={`sg-btn sg-sk-mode${eraseMode ? " on" : ""}`} aria-pressed={eraseMode} onClick={() => setMode(true)}><EraserIcon /><span>{t("Radierer")}</span></button>
        </div>
      </div>
      </div>
      {/* Nur iPhone im Hochformat (per CSS): Tipp zum Querformat. Liegt über den Knöpfen, nicht über der Zeichenfläche. */}
      <p className="sg-sk-rotate">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M20 9a8 8 0 0 1 0 6M20 15l-2-1M20 15l1-2" /></svg>
        <span>{t("Tipp: Dreh dein iPhone quer, dann hast du mehr Platz zum Zeichnen.")}</span>
      </p>
      <div className="sg-sk-area">
        <canvas
          ref={canvasRef}
          className={`sg-sk-canvas${eraseMode ? " erase" : ""}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {empty && !eraseMode ? <p className="sg-sk-hint" aria-hidden="true">{t("Hier mit dem Finger oder Stift zeichnen")}</p> : null}
      </div>
    </div>,
    document.body,
  );
}
