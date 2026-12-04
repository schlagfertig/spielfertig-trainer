import { memo } from "react";

const INK = "#161a1d";
const GOLD = "#e8b84b";
const RCOL = "#8a969c";
const LCOL = "#5cc8b8";

const HEAD_RX = 6.2;
const HEAD_RY = 4.05;
const HEAD_ROT = -22;
const STEM_DX = 5.4;
const STEM_H = 26;
const BEAM_W = 3.4;
const BEAM_GAP = 3.8;
const PRINT = "Figtree, sans-serif";
const SCRIPT = "Segoe Script, Bradley Hand, Snell Roundhand, cursive";

export function parseTime(time) {
  const [n, d] = String(time || "4/4").split("/").map(Number);
  return { n: n || 4, d: d || 4 };
}

export function stepsFromTime(time, bars = 1) {
  const { n, d } = parseTime(time);
  return bars * n * (16 / d);
}

function pulseFromTime(time) {
  const { n, d } = parseTime(time);
  if (d === 8 && n % 3 === 0) return 6;
  if (d === 2) return 8;
  return 4;
}


function beamBox(x1, y1, x2, y2, w) {
  const h = w / 2;
  return `M ${x1} ${y1 - h} L ${x2} ${y2 - h} L ${x2} ${y2 + h} L ${x1} ${y1 + h} Z`;
}

function beamsFor(nt) {
  if (!nt || nt.rest || nt.whole || (nt.dur || 0) >= 16) return 0;
  if (nt.beams != null) return nt.beams;
  if (nt.tuplet) return nt.dur <= 1.2 ? 2 : 1;
  if (nt.dur <= 0.5) return 3;
  if (nt.dur <= 1) return 2;
  if (nt.dur <= 2) return 1;
  return 0;
}

function beamGroups(notes, pulse = 4) {
  const groups = [];
  let cur = [];
  const flush = () => {
    if (cur.length) groups.push(cur);
    cur = [];
  };
  notes.forEach((nt) => {
    if (nt.rest || beamsFor(nt) === 0) {
      flush();
      return;
    }
    if (cur.length) {
      const sameG = nt.g != null && cur[0].g != null && nt.g === cur[0].g;
      const beat = Math.floor(nt.t / pulse + 1e-6);
      const curBeat = Math.floor(cur[0].t / pulse + 1e-6);
      if (nt.g != null || cur[0].g != null) {
        if (!sameG) flush();
      } else if (beat !== curBeat) flush();
    }
    cur.push(nt);
  });
  flush();
  return groups.filter((g) => g.length >= 2);
}

const flipHand = (h) => (h === "R" ? "L" : h === "L" ? "R" : h);

function withDrag(tok, nt) {
  // Leerer Token = bewusst kein Buchstabe (nicht auf nt.hand zurückfallen).
  const main = tok != null ? tok : (nt.hand || "");
  if (!nt.drag) return main;
  const d = String(nt.drag);
  const s = String(main);
  if (s.startsWith(d + d)) return s;
  return d + d + s;
}

function PercClef({ x, y }) {
  return (
    <g fill={INK} stroke="none">
      <rect x={x} y={y - 11} width={3.2} height={22} rx={0.3} />
      <rect x={x + 6.6} y={y - 11} width={3.2} height={22} rx={0.3} />
    </g>
  );
}

function TimeSig({ x, y, n, d }) {
  if (n === 2 && d === 2) {
    return (
      <g fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round">
        <path d={`M ${x + 8} ${y - 13} C ${x - 8} ${y - 13}, ${x - 9} ${y}, ${x + 8} ${y + 13}`} />
        <line x1={x} y1={y - 17} x2={x} y2={y + 17} strokeWidth="1.9" />
      </g>
    );
  }
  return (
    <g fill={INK} stroke="none" fontFamily="Oswald, sans-serif" fontWeight="700" textAnchor="middle">
      <text x={x} y={y - 1} fontSize="18">{n}</text>
      <text x={x} y={y + 17} fontSize="18">{d}</text>
    </g>
  );
}

function Rest({ x, y, dur }) {
  if (dur >= 4) return <rect x={x - 5.5} y={y - 8} width={11} height={5} fill={INK} />;
  if (dur >= 2) {
    return <path d={`M ${x - 1} ${y - 9} C ${x + 8} ${y - 6} ${x + 7} ${y + 3} ${x - 1} ${y + 8}`} stroke={INK} strokeWidth={1.55} fill="none" />;
  }
  return (
    <g fill={INK} stroke={INK}>
      <path d={`M ${x - 1} ${y - 11} C ${x + 8} ${y - 8} ${x + 7} ${y + 1} ${x - 1} ${y + 6}`} strokeWidth={1.45} fill="none" />
      <ellipse cx={x + 2.8} cy={y - 9.5} rx={3} ry={2} transform={`rotate(-28 ${x + 2.8} ${y - 9.5})`} stroke="none" />
    </g>
  );
}

function Tremolo({ sx, y0, y1, count }) {
  const mid = (y0 + y1) / 2 + 1;
  const span = 14.5;
  const ang = (-32 * Math.PI) / 180;
  const dx = Math.cos(ang) * (span / 2);
  const dy = Math.sin(ang) * (span / 2);
  const step = 4.35;
  const start = mid - ((count - 1) * step) / 2;
  return (
    <g stroke={INK} strokeWidth={2.45} strokeLinecap="butt">
      {Array.from({ length: count }, (_, k) => {
        const cy = start + k * step;
        return <line key={k} x1={sx - dx} y1={cy - dy} x2={sx + dx} y2={cy + dy} />;
      })}
    </g>
  );
}

function WholeHead({ x, y, ink }) {
  return (
    <path
      fill={ink}
      fillRule="evenodd"
      stroke="none"
      d={`M ${x - 7.2} ${y}
        C ${x - 7.2} ${y - 4.4}, ${x - 4} ${y - 4.2}, ${x} ${y - 4.2}
        C ${x + 4} ${y - 4.2}, ${x + 7.2} ${y - 4.4}, ${x + 7.2} ${y}
        C ${x + 7.2} ${y + 4.4}, ${x + 4} ${y + 4.2}, ${x} ${y + 4.2}
        C ${x - 4} ${y + 4.2}, ${x - 7.2} ${y + 4.4}, ${x - 7.2} ${y} Z
        M ${x - 3.9} ${y}
        C ${x - 3.9} ${y - 3.5}, ${x - 2.2} ${y - 3.4}, ${x} ${y - 3.4}
        C ${x + 2.2} ${y - 3.4}, ${x + 3.9} ${y - 3.5}, ${x + 3.9} ${y}
        C ${x + 3.9} ${y + 3.5}, ${x + 2.2} ${y + 3.4}, ${x} ${y + 3.4}
        C ${x - 2.2} ${y + 3.4}, ${x - 3.9} ${y + 3.5}, ${x - 3.9} ${y} Z`}
    />
  );
}

function Accent({ x, y }) {
  return (
    <path
      d={`M ${x - 4.4} ${y - 3.1} L ${x + 4.6} ${y} L ${x - 4.4} ${y + 3.1}`}
      fill="none"
      stroke={INK}
      strokeWidth={1.45}
      strokeLinejoin="miter"
      strokeLinecap="butt"
    />
  );
}

function Flag({ x, y, extra, scale = 1 }) {
  const s = scale;
  const body = (oy) => {
    const t = y + oy * s;
    return `M ${x} ${t}
      C ${x + 1.1 * s} ${t + 0.15 * s}, ${x + 12.2 * s} ${t + 2.4 * s}, ${x + 15.4 * s} ${t + 13.6 * s}
      C ${x + 16.8 * s} ${t + 19.8 * s}, ${x + 14.2 * s} ${t + 26.4 * s}, ${x + 11.2 * s} ${t + 31.2 * s}
      C ${x + 14.6 * s} ${t + 23.2 * s}, ${x + 13.4 * s} ${t + 13.2 * s}, ${x} ${t + 7.2 * s}
      Z`;
  };
  return (
    <g fill={INK} stroke="none">
      <path d={body(0)} />
      {extra ? <path d={body(6.4)} /> : null}
    </g>
  );
}

function SlimFlag({ x, y, extra }) {
  const body = (oy) => {
    const t = y + oy;
    return `M ${x} ${t}
      C ${x + 0.2} ${t + 0.05}, ${x + 4.2} ${t + 0.85}, ${x + 4.85} ${t + 6.4}
      C ${x + 5.25} ${t + 9.4}, ${x + 4.15} ${t + 12.8}, ${x + 2.95} ${t + 15.1}
      C ${x + 4.55} ${t + 10.6}, ${x + 4.15} ${t + 5.2}, ${x} ${t + 3.05}
      Z`;
  };
  return (
    <g fill={INK} stroke="none">
      <path d={body(0)} />
      {extra ? <path d={body(4.4)} /> : null}
    </g>
  );
}

function FlamGrace({ x, y }) {
  const hx = x - 11.6;
  const hy = y + 2.2;
  const sx = hx + 2.4;
  const top = hy - 15.2;
  return (
    <g stroke={INK} fill={INK}>
      <ellipse cx={hx} cy={hy} rx={2.85} ry={1.95} stroke="none" transform={`rotate(${HEAD_ROT} ${hx} ${hy})`} />
      <line x1={sx} y1={hy - 1.1} x2={sx} y2={top} strokeWidth={0.9} fill="none" />
      <SlimFlag x={sx} y={top} />
      <line x1={sx - 3.8} y1={top + 8.4} x2={sx + 5.2} y2={top + 1.3} strokeWidth={1.05} fill="none" strokeLinecap="round" />
    </g>
  );
}

function DragGrace({ x, y }) {
  const hy = y + 1.8;
  const g1 = x - 19.2;
  const g2 = x - 11.8;
  const rx = 2.7;
  const ry = 1.85;
  const sx1 = g1 + 2.3;
  const sx2 = g2 + 2.3;
  const top = hy - 15;
  return (
    <g stroke={INK} fill={INK}>
      <ellipse cx={g1} cy={hy} rx={rx} ry={ry} stroke="none" transform={`rotate(${HEAD_ROT} ${g1} ${hy})`} />
      <ellipse cx={g2} cy={hy} rx={rx} ry={ry} stroke="none" transform={`rotate(${HEAD_ROT} ${g2} ${hy})`} />
      <line x1={sx1} y1={hy - 1.1} x2={sx1} y2={top} strokeWidth={0.95} fill="none" />
      <line x1={sx2} y1={hy - 1.1} x2={sx2} y2={top} strokeWidth={0.95} fill="none" />
      <line x1={sx1} y1={top} x2={sx2} y2={top} strokeWidth={1.55} />
      <line x1={sx1} y1={top + 2.2} x2={sx2} y2={top + 2.2} strokeWidth={1.55} />
    </g>
  );
}

function StickLine({ x, x2, y, text, flam, handwritten }) {
  if (!text && !flam) return null;
  const letters = String(text || "").split("").filter(Boolean);
  const long = letters.length > 3;
  const font = handwritten ? SCRIPT : PRINT;
  const size = handwritten ? (long ? 13 : 15) : (long ? 13 : 14);
  if (!long) {
    return (
      <g stroke="none" fontFamily={font}>
        {flam ? (
          <text x={x - 10} y={y} textAnchor="middle" fontSize="11" fontWeight="800" fill={flam === "R" ? RCOL : LCOL}>
            {flam}
          </text>
        ) : null}
        <text x={x + (flam ? 5 : 0)} y={y} textAnchor="middle" fontSize={size} fontWeight="800">
          {letters.map((ch, i) => (
            <tspan key={i} fill={ch === "R" ? RCOL : ch === "L" ? LCOL : INK}>{ch}</tspan>
          ))}
        </text>
      </g>
    );
  }
  const pitch = 8.2;
  const span = Math.max((letters.length - 1) * pitch, 8);
  const room = x2 != null && x2 > x + 12 ? (x2 - x - 12) : span;
  const used = Math.max(span, Math.min(room, letters.length * pitch));
  const left = x;
  return (
    <g stroke="none" fontFamily={font}>
      {letters.map((ch, i) => {
        const t = letters.length === 1 ? 0 : i / (letters.length - 1);
        const xx = left + t * used;
        return (
          <text key={i} x={xx} y={y} textAnchor="middle" fontSize={size} fontWeight="800" fill={ch === "R" ? RCOL : ch === "L" ? LCOL : INK}>
            {ch}
          </text>
        );
      })}
    </g>
  );
}

export const RudimentStaff = memo(function RudimentStaff({ rud, playingT = -1, handwritten, svgId, hideTime = false }) {
  const notes = rud.notes || [];
  const sounded = notes.filter((nt) => !nt.rest);
  const minDur = sounded.reduce((m, nt) => Math.min(m, nt.dur || 1), 4);
  const steps = stepsFromTime(rud.time, rud.bars || 1);
  const pulse = pulseFromTime(rud.time);
  const ornamented = notes.some((nt) => nt.flam || nt.drag);
  const quarterW = hideTime ? 58 : (ornamented ? 152 : minDur <= 0.5 ? 144 : 140);
  const stepW = quarterW / 4;
  const x0 = hideTime ? 44 : 88;
  const pack = hideTime ? 0.92 : 1;
  const cluster = 8;
  const soloWhole = sounded.length === 1 && !!(sounded[0].whole || (sounded[0].dur >= 8 && sounded[0].roll));
  // Pausen zählen mit: eine schließende Achtelpause füllt den Takt, statt die Figur zu zentrieren.
  const spanEnd = notes.reduce((m, nt) => Math.max(m, (nt.t || 0) + (nt.dur || 1)), 0);
  const tShift = Math.max(0, steps - spanEnd) / 2;
  // Unter-Balkengruppen (nt.sub): Hauptbalken läuft durch, Nebenbalken + Tuplet-Ziffer je Untergruppe.
  // Vor jeder neuen Untergruppe mit Vorschlag etwas Luft, damit die Vorschlagsnote nicht gedrängt wirkt.
  const SUB_PAD = 9;
  const subPad = new Map();
  let padSum = 0;
  sounded.forEach((nt, i) => {
    const prev = sounded[i - 1];
    if (prev && nt.sub != null && nt.sub !== prev.sub && (nt.flam || nt.drag)) padSum += SUB_PAD;
    subPad.set(nt, padSum);
  });
  const w = x0 + Math.max(steps * stepW, soloWhole ? 240 : 0) + (hideTime ? 14 : 18) + padSum;
  // Einzelne ganze Note (z. B. Multiple Bounce Roll): optisch mittig zwischen Schlüssel und Schlussstrich.
  const soloX = (24 + (w - 6)) / 2;
  const y = hideTime ? 36 : 58;
  const lineGap = hideTime ? 7.2 : 8.5;
  const ny = y - lineGap / 2;
  const h0 = y + 2 * lineGap + (hideTime ? 18 : 26);
  const altRow = rud.altStick ? rud.sticking?.[1] : null;
  const viewH = hideTime ? 86 : (altRow ? 184 : 156);
  const groups = beamGroups(notes, pulse);
  const beamed = new Set();
  groups.forEach((g) => g.forEach((note) => beamed.add(note)));
  const near = (a, b) => Math.abs(a - b) < 0.05;
  const stemX = (x) => x + STEM_DX;
  const stemTop = ny - STEM_H;
  const primary = rud.sticking && rud.sticking[0];
  const parsed = parseTime(rud.time);
  const slotW = cluster * stepW;
  const baseX = (nt) => {
    if (soloWhole) return soloX;
    const t = (nt.t || 0) + tShift;
    if (pack >= 0.99) return x0 + t * stepW;
    const g = Math.floor(t / cluster + 1e-6);
    const local = t - g * cluster;
    const inner = slotW * pack;
    const inset = (slotW - inner) / 2;
    return x0 + g * slotW + inset + local * stepW * pack;
  };
  const noteX = (nt) => {
    const x = baseX(nt) + (subPad.get(nt) || 0);
    if (rud.id !== 13 && rud.id !== 14 && rud.id !== 15) return x;
    if (nt.roll || nt.tie) return x;
    const prevRoll = sounded.filter((s) => s !== nt && (s.roll || s.tie) && (s.t || 0) < (nt.t || 0) - 1e-6).at(-1);
    if (!prevRoll) return x;
    const px = baseX(prevRoll);
    return px + (x - px) * 0.52;
  };
  const barX = (t16) => {
    const left = sounded.filter((nt) => nt.t < t16 - 1e-4).at(-1);
    const right = sounded.find((nt) => nt.t >= t16 - 1e-4);
    if (left && right) return (noteX(left) + noteX(right)) / 2;
    return x0 + (t16 + tShift) * stepW;
  };
  const tokenAt = (row, i, nt) => {
    if (!row) return nt.hand;
    if (Array.isArray(row)) return row[i];
    return row[i];
  };
  const endXFor = (i) => {
    if (i + 1 < sounded.length) return noteX(sounded[i + 1]) - 16;
    return noteX(sounded[i]) + stepW * 2;
  };

  return (
    <svg id={svgId} viewBox={`0 0 ${w} ${viewH}`} width="100%" role="img" aria-label={rud.label}>
      <g stroke={INK} fill="none" strokeLinecap="butt" strokeLinejoin="miter">
        {[-2, -1, 0, 1, 2].map((i) => (
          <line key={i} x1={10} y1={y + i * lineGap} x2={w - 6} y2={y + i * lineGap} strokeWidth={1.05} />
        ))}
        <line x1={10} y1={y - 2 * lineGap} x2={10} y2={y + 2 * lineGap} strokeWidth={2} />
        <line x1={w - 6} y1={y - 2 * lineGap} x2={w - 6} y2={y + 2 * lineGap} strokeWidth={2} />
        {Array.from({ length: Math.max(0, (rud.bars || 1) - 1) }, (_, i) => {
          const bx = barX((i + 1) * parsed.n * (16 / parsed.d));
          return <line key={`bar-${i}`} x1={bx} y1={y - 2 * lineGap} x2={bx} y2={y + 2 * lineGap} strokeWidth={1.35} />;
        })}
        {pulse === 6 ? (
          <line x1={barX(6)} y1={y - 2 * lineGap} x2={barX(6)} y2={y + 2 * lineGap} strokeWidth={0.7} strokeDasharray="2 3" />
        ) : null}
        <PercClef x={14} y={y} />
        {hideTime ? null : <TimeSig x={54} y={y} n={parsed.n} d={parsed.d} />}
        {notes.map((nt, i) => {
          const x = noteX(nt);
          if (nt.rest) return <g key={i}><Rest x={x} y={ny} dur={nt.dur} /></g>;
          const on = near(playingT, nt.t);
          const sx = stemX(x);
          const ink = on ? "#5cc8b8" : INK;
          const whole = nt.whole || nt.dur >= 16;
          const accY = beamed.has(nt) || nt.roll ? stemTop - (nt.roll ? 10 : 6) : stemTop - 6;
          const next = notes.slice(i + 1).find((nn) => !nn.rest);
          const x2 = next ? noteX(next) : x;
          return (
            <g key={i}>
              {nt.flam && <FlamGrace x={x} y={ny} />}
              {nt.drag && <DragGrace x={x} y={ny} />}
              {whole ? (
                <WholeHead x={x} y={ny} ink={ink} />
              ) : (
                <ellipse
                  cx={x}
                  cy={ny}
                  rx={HEAD_RX}
                  ry={HEAD_RY}
                  fill={ink}
                  stroke={ink}
                  strokeWidth={0.35}
                  transform={`rotate(${HEAD_ROT} ${x} ${ny})`}
                />
              )}
              {(nt.dur === 3 || nt.dur === 6 || nt.dot) && <circle cx={x + 8.8} cy={ny + 0.5} r={1.4} fill={INK} stroke="none" />}
              {!whole && <line x1={sx} y1={ny - 2.2} x2={sx} y2={stemTop} stroke={ink} strokeWidth={1.25} />}
              {nt.roll ? <Tremolo sx={whole ? x : sx} y0={whole ? ny - 24 : ny - 6} y1={whole ? ny - 10 : stemTop + 2} count={nt.roll} /> : null}
              {nt.acc && <Accent x={x + 1} y={whole ? ny - 30 : accY} />}
              {!whole && !beamed.has(nt) && !nt.roll && beamsFor(nt) >= 1 && <Flag x={sx} y={stemTop} extra={beamsFor(nt) >= 2} />}
              {nt.tie && next && (
                <path
                  d={`M ${x + 6} ${ny + 9} C ${x + 14} ${ny + 18}, ${x2 - 14} ${ny + 18}, ${x2 - 6} ${ny + 9}`}
                  fill="none"
                  stroke={INK}
                  strokeWidth={1.2}
                  strokeLinecap="round"
                />
              )}
            </g>
          );
        })}
        {sounded.map((nt, i) => {
          const x = noteX(nt);
          const top = withDrag(tokenAt(primary, i, nt), nt);
          // Zweite Zeile (Gegenhand): Vorschläge von Flam/Drag ebenfalls notieren, Hände gespiegelt.
          const altNt = { ...nt, drag: nt.drag ? flipHand(String(nt.drag)) : undefined };
          const alt = altRow ? withDrag(tokenAt(altRow, i, nt), altNt) : "";
          const flamTop = nt.flam ? String(nt.flam) : "";
          const flamAlt = altRow && nt.flam ? flipHand(String(nt.flam)) : "";
          const xEnd = String(top || "").length > 3 ? endXFor(i) : x;
          return (
            <g key={`h-${i}`}>
              <StickLine x={x} x2={xEnd} y={h0} text={top} flam={flamTop || null} handwritten={handwritten} />
              {alt ? <StickLine x={x} x2={xEnd} y={h0 + 22} text={alt} flam={flamAlt || null} handwritten={handwritten} /> : null}
            </g>
          );
        })}
        {groups.map((g, gi) => {
          const xs = g.map((nn) => stemX(noteX(nn)));
          const y0 = stemTop;
          const sl = Math.min(1.2, (xs[xs.length - 1] - xs[0]) * 0.01);
          const yAt = (xx) => y0 + ((xx - xs[0]) / Math.max(1, xs[xs.length - 1] - xs[0])) * sl;
          const maxB = Math.max(...g.map((nn) => beamsFor(nn)));
          const layers = [];
          for (let b = 0; b < maxB; b++) {
            g.forEach((nn, i) => {
              if (beamsFor(nn) <= b) return;
              const subCut = (a, c) => b >= 1 && a.sub != null && c.sub != null && a.sub !== c.sub;
              if (i > 0 && beamsFor(g[i - 1]) > b && !subCut(g[i - 1], nn)) return;
              const yy = (xx) => yAt(xx) + b * BEAM_GAP;
              if (i < g.length - 1 && beamsFor(g[i + 1]) > b && !subCut(nn, g[i + 1])) {
                let j = i;
                while (j < g.length - 1 && beamsFor(g[j + 1]) > b && !subCut(g[j], g[j + 1])) j++;
                layers.push(
                  <path key={`${gi}-${b}-${i}`} d={beamBox(xs[i] - 0.8, yy(xs[i]), xs[j] + 0.8, yy(xs[j]), BEAM_W)} fill={INK} stroke="none" />
                );
              } else {
                const neighborX = i > 0 ? xs[i - 1] : (xs[i + 1] ?? xs[i] + stepW);
                const inward = i > 0 ? -1 : 1;
                // Bruchbalken (Stummel): höchstens etwa eine Notenkopfbreite lang (Standard-Stich).
                const hook = Math.min(Math.abs(neighborX - xs[i]) * 0.45, stepW * 0.65, HEAD_RX * 2);
                layers.push(
                  <path key={`${gi}-${b}-${i}`} d={beamBox(xs[i], yy(xs[i]), xs[i] + inward * hook, yy(xs[i]), BEAM_W)} fill={INK} stroke="none" />
                );
              }
            });
          }
          if (g[0].tuplet) {
            const label = g[0].tuplet === 6 ? "(6)" : String(g[0].tuplet);
            // Ohne Untergruppen: eine Ziffer je Balkengruppe; mit nt.sub: je Untergruppe.
            // nt.tupOut: Note ist mitgebalkt, gehört aber nicht zur Triole (Ziffer nur über der Triole).
            const spans = [];
            g.forEach((nn, i) => {
              if (nn.tupOut) return;
              if (!spans.length || (nn.sub != null && nn.sub !== g[i - 1].sub)) spans.push([i, i]);
              else spans[spans.length - 1][1] = i;
            });
            spans.forEach(([a, c], si) => {
              const mid = (xs[a] + xs[c]) / 2;
              layers.push(
                <text key={`${gi}-tup-${si}`} x={mid} y={y0 - 12} textAnchor="middle" fontSize="14" fontWeight="800" fill={INK} stroke="none">
                  {label}
                </text>
              );
            });
          }
          return <g key={gi}>{layers}</g>;
        })}
      </g>
    </svg>
  );
});

export { INK, GOLD };
