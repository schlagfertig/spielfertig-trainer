import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MetronomeDial, Nudge } from "../lib/metronome.jsx";
import { playClick, playClickLayer, playStick, unlockAudio } from "../lib/audio.js";
import { beatDelayMs } from "../lib/audioOffset.js";
import { getLang, t } from "../lib/i18n.js";
import { loadSession, saveSession } from "../lib/session.js";
import { TERNARY_ENABLED, TRI_LEN, triHands, triNotes } from "../lib/handTernary.js";
import { usePracticeTrack } from "../lib/PracticeDiary.jsx";
import { JournalBar } from "../lib/Journal.jsx";
import { askUnlock, stickOpen } from "../lib/demo.js";
import { PaidMark } from "../lib/PaidMark.jsx";
import { useExplorer } from "../lib/explorer.js";
import { PracticeClip } from "../lib/PracticeClip.jsx";
import { formatDuration, fokusRun, quartersPerRep, remainingSec, secPerQuarter } from "../lib/stickDuration.js";

const DIM = "#8a969c";
const TEAL = "#5cc8b8";
const INK = "#161a1d";
const LIST = "#f4f7f6";
const LINE = "#2a3338";
const RCOL = "#5c8ee0";
const LCOL = "#e05c5c";
const GOLD = "#e8b84b";
const CELL_STEPS = 32;
const INNER = 13;
const GAP = 20;
const LINE_L = 30;
const Q_PER_BAR = 4;
const HC_SWAP_MS = 320; // Aus-/Einblenden der Liste beim Übungswechsel
// Klang wie in den Rudiments: Click, oder Tom / Snare (rechts Floortom, links Snare) über playStick.
// Eigener Session-Key: sf.v1.stick wird beim Start absichtlich gelöscht (alter Fokus-Schalter).
const HEAR_OK = ["click", "hands"];
function readHear() {
  const saved = loadSession("stickHear", {}).hear;
  return HEAR_OK.includes(saved) ? saved : "click";
}

const n = (t, dur, hand, extra = {}) => ({ t, dur, hand, acc: false, ...extra });
const run8ths = (hands) =>
  hands.split("").map((h, i) => n(i * 2, 2, h, { g: Math.floor(i / 4) + 1 }));

const PATTERNS = [
  "RLRLRLRLRLRLRLRL",
  "RRLLRRLLRRLLRRLL",
  "RRRLRRRLRRRLRRRL",
  "RRRRLLLLRRRRLLLL",
  "RRRRRLLLRRRRRLLL",
  "RRRRRRLLRRRRRRLL",
  "RRRRRRRLRRRRRRRL",
  "RRRRRRRRRRRRRRRR",
  "LRLRLRLRLRLRLRLR",
  "LLRRLLRRLLRRLLRR",
  "LLLRLLLRLLLRLLLR",
  "LLLLRRRRLLLLRRRR",
  "LLLLLRRRLLLLLRRR",
  "LLLLLLRRLLLLLLRR",
  "LLLLLLLRLLLLLLLR",
  "LLLLLLLLLLLLLLLL",
  "RLRRLRLLRLRRLRLL",
  "RLLRLRRLRLLRLRRL",
  "RRLRLLRLRRLRLLRL",
  "RLRLLRLRRLRLLRLR",
  "RLRLRRLLRLRLRRLL",
  "RLRLRRRRRLRLRRRR",
  "LRLRLLRRLRLRLLRR",
  "LRLRLLLLLRLRLLLL",
];

const EXERCISES = PATTERNS.map((hands, i) => ({
  id: i + 1,
  label: `Nr. ${i + 1}`,
  notes: run8ths(hands),
  hands,
}));

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function noteX(i) {
  const g = Math.floor(i / 4);
  const k = i % 4;
  return LINE_L + GAP + g * (INNER * 3 + GAP) + k * INNER;
}

function phraseWidth() {
  return noteX(15) + GAP + 8;
}

// Ein Takt mit 12 Triolen-Achteln: Abstände so, dass die Breite etwa der binären Zeile (2 Takte) entspricht.
function noteX3(i) {
  const g = Math.floor(i / 3);
  const k = i % 3;
  const inner = 17;
  const gap = 22;
  return 26 + gap + g * (inner * 2 + gap) + k * inner;
}

function phraseWidth3() {
  return noteX3(TRI_LEN - 1) + 24;
}

// Helle Karte: R grau, L dunkleres Türkis (#2f9e90, auf Hell besser lesbar); der gerade gespielte Buchstabe deutlich dunkler
// (R fast schwarz, L #1d7a6f). Dunkle Zeilen: L wie gehabt #5cc8b8.
const TEAL_ON_LIGHT = "#2f9e90";
function handFill(ch, on, onLight) {
  if (on) return "#5cc8b8";
  if (ch === "L") return onLight ? TEAL_ON_LIGHT : "#5cc8b8";
  return onLight ? "#8a969c" : "#d7dee1";
}

function Hands({ id, hands, nextHands = null, swapGroups = 0, playT = -1, ternary, size = 28, light = true, markActive = false, tight = false }) {
  // markActive (Zeilen-Ansicht, dunkler Grund): R/L behalten ihre Farbe, der gespielte Schlag bekommt einen teal Strich darunter.
  // tight: etwas engerer Abstand, damit die Buchstaben in der schmaleren iPad-Spalte trotzdem groß bleiben.
  // Fokus-Mode, letzte Wiederholung: schon gespielte Takte (4er-Gruppen, swapGroups) gleiten
  // einzeln nach oben und zeigen den Handsatz der nächsten Übung. Sie bleiben stehen, bis
  // die nächste Übung wirklich an der Reihe ist. Reduced-Motion: ohne Bewegung (nur CSS).
  const letters = (ternary ? triHands(hands) : String(hands || "")).split("");
  const nextLetters = nextHands
    ? (ternary ? triHands(nextHands) : String(nextHands || "")).split("")
    : null;
  const active = playT < 0 ? -1 : (ternary ? Math.round(playT) : Math.round(playT / 2));
  const gSize = ternary ? 3 : 4;
  const cell = size * (tight ? 0.56 : 0.78);
  const gap = size * (tight ? 0.28 : 0.55);
  // tight: mehr Platz links für zweistellige Nummern (10.–24.), Buchstaben bleiben groß.
  const xOf = (i) => (tight ? 56 : 34) + Math.floor(i / gSize) * (gSize * cell + gap) + (i % gSize) * cell;
  const end = xOf(letters.length - 1) + 16;
  const y = size;
  return (
    <svg viewBox={`0 2 ${end} ${size + 10}`} width="100%" role="img" aria-label={t("Nummer {n}", { n: id })} data-swap-groups={swapGroups}>
      {Array.from({ length: Math.ceil(letters.length / gSize) - 1 }, (_, g) => {
        const x = (xOf(g * gSize + gSize - 1) + xOf((g + 1) * gSize)) / 2;
        return <line key={g} x1={x} y1={y - size * 0.62} x2={x} y2={y + 4} stroke="#c8d0d4" strokeWidth="1.2" />;
      })}
      <text x="8" y={y} fill={light ? TEAL_ON_LIGHT : TEAL} fontFamily="Oswald, sans-serif" fontWeight="700" fontSize={size * 0.72}>{id}.</text>
      {letters.map((ch, i) => {
        const g = Math.floor(i / gSize);
        const swapped = !!(nextLetters && g < swapGroups);
        const nextCh = nextLetters?.[i] ?? ch;
        const on = i === active;
        if (!nextLetters) {
          return <text key={i} x={xOf(i)} y={y} textAnchor="middle" fontFamily="Oswald, sans-serif" fontWeight="700" fontSize={size} fill={handFill(ch, on && !markActive, light)}>{ch}</text>;
        }
        return (
          <g key={i}>
            <text className={swapped ? "hc-takt is-up" : "hc-takt"} x={xOf(i)} y={y} textAnchor="middle" fontFamily="Oswald, sans-serif" fontWeight="700" fontSize={size} fill={handFill(ch, on && !swapped && !markActive, light)}>{ch}</text>
            <text className={swapped ? "hc-takt hc-takt-in is-up" : "hc-takt hc-takt-in"} x={xOf(i)} y={y} textAnchor="middle" fontFamily="Oswald, sans-serif" fontWeight="700" fontSize={size} fill={handFill(nextCh, on && swapped && !markActive, light)}>{nextCh}</text>
          </g>
        );
      })}
      {markActive && active >= 0 && active < letters.length ? (
        <rect x={xOf(active) - cell * 0.36} y={y + 3} width={cell * 0.72} height={Math.max(2.6, size * 0.12)} rx={1.6} fill="#5cc8b8" />
      ) : null}
    </svg>
  );
}

function Phrase(props) {
  return <Hands {...props} size={28} light />;
}

// Ruhende Zeile: zeichnet nur neu, wenn sich Nummer, Handsatz, Raster, Größe oder Sprache ändern – nicht bei jedem Ton.
// (lang kommt vom Aufrufer und dient nur dazu, dass die Beschriftung bei Sprachwechsel neu gesetzt wird.)
const NextRow = memo(function NextRow({ size = 18, lang, ...props }) {
  return <Hands {...props} size={size} light={false} />;
});

/* Drehrädchen (iOS-artiger Walzen-Picker) für die Wiederholungen: senkrecht wischen/scrollen rastet ein,
   Antippen einer Zahl wählt sie, Tastatur: ↑/↓, Bild↑/↓ (±5), Pos1/Ende. Für Screenreader ein spinbutton. */
const DRUM_ITEM = 20; // drei Zeilen sichtbar: davor · Auswahl · danach
function RepsDrum({ value, min = 1, max = 20, onChange, disabled, label }) {
  const ref = useRef(null);
  const userScroll = useRef(false);
  const progUntil = useRef(0); // während die Walze selbst scrollt (Taste/Tippen), Zwischenstände ignorieren
  const items = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = (value - min) * DRUM_ITEM;
    // nur beim Einhängen: danach folgt die Walze dem Wert (siehe unten)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (userScroll.current) { userScroll.current = false; return; }
    const top = (value - min) * DRUM_ITEM;
    if (Math.abs(el.scrollTop - top) > 1) {
      progUntil.current = Date.now() + (reduced ? 80 : 450);
      el.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
    }
  }, [value, min, reduced]);
  function onScroll(e) {
    if (disabled || Date.now() < progUntil.current) return;
    const v = Math.max(min, Math.min(max, min + Math.round(e.currentTarget.scrollTop / DRUM_ITEM)));
    if (v !== value) { userScroll.current = true; onChange(v); }
  }
  function onKeyDown(e) {
    if (disabled) return;
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    let v = null;
    if (step) v = value + step;
    else if (e.key === "Home") v = min;
    else if (e.key === "End") v = max;
    if (v == null) return;
    e.preventDefault();
    onChange(Math.max(min, Math.min(max, v)));
  }
  return (
    <div className={disabled ? "reps-drum-wrap off" : "reps-drum-wrap"}>
      <div
        ref={ref}
        className="reps-drum"
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value}×`}
        aria-disabled={disabled || undefined}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
      >
        <div className="reps-drum-pad" aria-hidden="true" />
        {items.map((v) => (
          <div key={v} className={v === value ? "reps-drum-item on" : "reps-drum-item"} aria-hidden="true" onClick={() => !disabled && onChange(v)}>{v}×</div>
        ))}
        <div className="reps-drum-pad" aria-hidden="true" />
      </div>
    </div>
  );
}

function runHint(run) {
  const range = run.from === run.to
    ? t("Nr. {n} · {reps}×", { n: run.from, reps: run.reps })
    : t("Nr. {from}–{to} · {n}× je Übung", { from: run.from, to: run.to, n: run.reps });
  if (run.countBars === 1) return `${range} · ${t("plus 1 Takt Einzählen")}`;
  if (run.countBars >= 2) return `${range} · ${t("plus 2 Takte Einzählen")}`;
  return range;
}

function useMq(q) {
  const [m, setM] = useState(() => !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return undefined;
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [q]);
  return m;
}

export default function StickControl({ preset = null, wide = false } = {}) {
  // Querformat: Übung links, Tempo-Bereich rechts; auf flachen Screens (Phone quer) kleineres Rad.
  // Hochkant knapp: etwas kleineres Rad, damit „Als Nächstes“ und das Rad ohne Überlappung passen.
  const lowWide = useMq("(orientation: landscape) and (max-height: 560px)");
  const compactDock = useMq("(orientation: portrait) and (max-height: 900px)");
  const dialSize = lowWide || compactDock ? 92 : 124;
  // „Heute“-Karte: Startübung und Tempo vorgeben
  const [exId, setExId] = useState(() => {
    const want = EXERCISES.some((e) => e.id === preset?.ex) ? preset.ex : 1;
    return stickOpen(want) ? want : 1;
  });
  const [bpm, setBpm] = useState(preset?.bpm || 80);
  const [mode, setMode] = useState("practice");
  const [ternaryPick, setTernary] = useState(false);
  // ternär ist vorerst ausgeblendet: ohne Flag immer binär (auch Fokus-Mode, Auto-Weiter, Vorschau)
  const ternary = TERNARY_ENABLED && ternaryPick;
  const [reps, setReps] = useState(4);
  const [countBars, setCountBars] = useState(1);
  const [hear, setHear] = useState(readHear);
  const [playing, setPlaying] = useState(false);
  const [counting, setCounting] = useState(false);
  const [beat, setBeat] = useState(false);
  const [playT, setPlayT] = useState(-1);
  const [done, setDone] = useState("");
  const [repNow, setRepNow] = useState(0); // Fokus-Mode: laufende Wiederholung der aktuellen Übung (1…reps), 0 = aus
  const [leftSec, setLeftSec] = useState(null); // Fokus: gerundete Restsekunden, null = steht
  const stopRef = useRef(null);
  const clockRef = useRef(null); // Scheduler-Stand für die Restzeit (Audio-Uhr)
  const planRef = useRef(null); // Zahlen der Übersicht, eingefroren solange der Lauf läuft
  const pinRef = useRef(null);
  const wrapRef = useRef(null);
  const rowsRef = useRef(null);
  const rowsSeen = useRef(false);
  const skipSmooth = useRef(false);
  const swapTimers = useRef([]);
  const [swapFade, setSwapFade] = useState(false);
  // Die Übungsliste ist überall die Auswahl (Zahlenleiste entfällt, auch am iPhone).
  const rows = true;
  const explorer = useExplorer();
  const bpmRef = useRef(preset?.bpm || 80);
  bpmRef.current = bpm;
  const ternaryRef = useRef(false);
  ternaryRef.current = ternary;
  const hearRef = useRef(hear);
  hearRef.current = hear;
  useEffect(() => { saveSession("stickHear", { hear }); }, [hear]);
  const idx = Math.max(0, EXERCISES.findIndex((e) => e.id === exId));
  // Fokus-Mode: unter der letzten Zeile bleibt Platz, damit auch die letzten Übungen (z. B. 23 und 24)
  // nach oben scrollen können wie alle davor. Sonst stößt die Liste unten an, die große Kachel
  // rutscht nach unten und die schon gespielten Zeilen kommen oben wieder ins Bild.
  useLayoutEffect(() => {
    const box = rowsRef.current;
    if (!box || mode !== "challenge") return undefined;
    const apply = () => box.style.setProperty("--hc-tail", `${Math.max(0, box.clientHeight - 80)}px`);
    apply();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(apply);
    ro.observe(box);
    return () => { ro.disconnect(); box.style.removeProperty("--hc-tail"); };
  }, [mode]);
  // Zeilen-Ansicht: die aktuelle Übung bleibt im oberen Drittel sichtbar - auch während des Laufs.
  useLayoutEffect(() => {
    if (!rows) { rowsSeen.current = false; return; }
    const box = rowsRef.current;
    const el = box?.querySelector(".stick-row.now");
    if (!box || !el) return;
    const top = mode === "challenge"
      ? Math.max(0, el.offsetTop - 2)
      : Math.max(0, el.offsetTop - Math.round(box.clientHeight * 0.16));
    const calm = !rowsSeen.current || skipSmooth.current
      || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      || swapFade;
    skipSmooth.current = false;
    rowsSeen.current = true;
    if (typeof box.scrollTo === "function") box.scrollTo({ top, behavior: calm ? "auto" : "smooth" });
    else box.scrollTop = top;
  }, [rows, exId, mode]);
  const baseSize = wide ? 36 : (explorer ? 28 : 18);
  function rowLetterSize(dist) {
    if (mode !== "challenge") return baseSize;
    if (dist === 0) return wide ? 42 : (explorer ? 34 : 24);
    if (dist === 1) return wide ? 30 : (explorer ? 24 : 18);
    if (dist === 2) return wide ? 24 : (explorer ? 20 : 15);
    return wide ? 20 : (explorer ? 16 : 13);
  }
  const ex = EXERCISES[idx] || EXERCISES[0];
  usePracticeTrack({ ex: "stick", item: ex.id, playing, bpm });
  const nextEx = EXERCISES[idx + 1] || null;
  const challenge = mode === "challenge";
  const lastRep = challenge && playing && repNow > 0 && repNow >= reps;
  const run = fokusRun({
    startId: ex.id,
    total: EXERCISES.length,
    isOpen: (id) => stickOpen(id),
    reps,
    countBars,
    bpm,
    ternary,
  });
  // Während des Laufs die Erklärung von vor dem Start behalten (Nr. 1–24 bleibt 1–24, auch wenn die Anzeige weiterblättert).
  if (!(playing && challenge)) {
    planRef.current = { from: run.from, to: run.to, reps: run.reps, countBars: run.countBars };
  }
  const shownSec = playing && challenge && leftSec != null ? leftSec : run.totalSec;
  const durFmt = formatDuration(shownSec);
  const durHint = runHint(playing && challenge && planRef.current ? planRef.current : run);

  useEffect(() => () => { swapTimers.current.forEach((id) => window.clearTimeout(id)); stopRef.current?.(); }, []);
  // Während der Click läuft: Liste fest (kein Wischen/Scrollen); Auto-Weiter scrollt weiter per scrollTo.
  useEffect(() => {
    if (!playing) return undefined;
    const de = document.documentElement;
    de.classList.add("sf-scroll-lock");
    const block = (e) => e.preventDefault();
    window.addEventListener("wheel", block, { passive: false });
    return () => { de.classList.remove("sf-scroll-lock"); window.removeEventListener("wheel", block); };
  }, [playing]);
  useLayoutEffect(() => {
    // Abstand unter der Kopfzeile neu messen, wenn sich Höhe, Safe-Area oder Schrift ändert
    const el = wrapRef.current;
    const header = document.querySelector(".page.tool .top");
    if (!el || !header) return undefined;
    let gone = false;
    const apply = () => {
      if (gone) return;
      const bottom = Math.max(0, Math.round(header.getBoundingClientRect().bottom));
      el.style.setProperty("--stick-top", `${bottom}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(header);
    const pageEl = header.closest(".page");
    if (pageEl) ro.observe(pageEl);
    document.fonts?.ready?.then(apply);
    window.visualViewport?.addEventListener("resize", apply);
    window.addEventListener("resize", apply);
    // Late Safe-Area / font-display:swap: ein paar Frames nachziehen
    let frames = 16;
    const tick = () => { apply(); if (!gone && frames-- > 0) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    return () => {
      gone = true;
      ro.disconnect();
      window.visualViewport?.removeEventListener("resize", apply);
      window.removeEventListener("resize", apply);
    };
  }, [exId]);
  // Restzeit an der Audio-Uhr, nicht an einem runterzählenden Timer (der auf dem iPhone im Hintergrund stehen bleibt).
  useEffect(() => {
    if (!playing || mode !== "challenge") return undefined;
    const tick = () => {
      const c = clockRef.current;
      if (!c) return;
      const repSec = quartersPerRep(c.ternary) * secPerQuarter(bpmRef.current);
      const left = remainingSec({
        cycleStart: c.cycleStart,
        now: c.ctx.currentTime,
        cyclesDone: c.cyclesDone,
        cyclesTotal: c.cyclesTotal,
        repSec,
      });
      const whole = Math.max(0, Math.round(left));
      setLeftSec((prev) => (prev === whole ? prev : whole));
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [playing, mode]);

  function pick(id) {
    if (playing) return;
    if (!stickOpen(id)) { askUnlock(); return; }
    setExId(id);
    setDone("");
  }
  function clearSwapFade() {
    swapTimers.current.forEach((id) => window.clearTimeout(id));
    swapTimers.current = [];
    setSwapFade(false);
  }
  function reduceMotion() {
    return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }
  // Nächste Übung: gespielte Takte bleiben stehen, bis sie wirklich an der Reihe ist.
  // Dann weiches Aus- und Einblenden der Liste (kein Hochrutschen). Reduced-Motion: sofort.
  function scheduleExerciseSwap(nextId, showAt) {
    const fadeMs = reduceMotion() ? 0 : HC_SWAP_MS;
    const tOut = window.setTimeout(() => {
      if (fadeMs) setSwapFade(true);
    }, Math.max(0, showAt - fadeMs));
    const tIn = window.setTimeout(() => {
      skipSmooth.current = true;
      setExId(nextId);
      setPlayT(-1);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setSwapFade(false));
      });
    }, showAt);
    swapTimers.current.push(tOut, tIn);
  }
  function stop() {
    clearSwapFade();
    stopRef.current?.();
    stopRef.current = null;
    clockRef.current = null;
    setPlaying(false);
    setCounting(false);
    setBeat(false);
    setPlayT(-1);
    setRepNow(0);
    setLeftSec(null);
  }

  function start() {
    if (!stickOpen(exId)) { askUnlock(); return; }
    stop();
    setDone("");
    const ctx = unlockAudio();
    const isCh = mode === "challenge";
    const per = clamp(reps, 1, 20);
    const startId = EXERCISES[Math.max(0, idx)].id;
    const barsIn = clamp(countBars, 0, 2);
    const clicks = barsIn * Q_PER_BAR;
    let exIdx = Math.max(0, idx);
    // Raster zuerst festlegen, dann verwenden (vorher: ReferenceError beim Start)
    const is3 = ternaryRef.current;
    let notes = is3 ? triNotes(EXERCISES[exIdx].hands) : EXERCISES[exIdx].notes;
    let cancelled = false;
    let timer = 0;
    let evIndex = 0;
    let repsInEx = 0;
    let ended = false;
    const cellSteps = is3 ? TRI_LEN : CELL_STEPS;
    const stepSec = () => {
      const q = 60 / Math.max(30, bpmRef.current);
      return is3 ? q / 3 : q / 4;
    };
    let cycleStart = ctx.currentTime + 0.03;
    const startIdx = exIdx;
    // Dieselbe Rechnung wie die Übersicht: Wiederholungen × offene Nummern ab hier, Einzählen einmal.
    const plan = isCh
      ? fokusRun({
        startId: EXERCISES[startIdx].id,
        total: EXERCISES.length,
        isOpen: (id) => stickOpen(id),
        reps: per,
        countBars: barsIn,
        bpm: bpmRef.current,
        ternary: is3,
      })
      : null;
    const clock = plan && plan.exercises > 0
      ? { ctx, cycleStart, cyclesDone: 0, cyclesTotal: plan.exercises * plan.reps, ternary: is3 }
      : null;
    clockRef.current = clock;
    const publish = () => {
      if (!clock) return;
      clock.cycleStart = cycleStart;
      clock.cyclesDone = (exIdx - startIdx) * per + repsInEx;
    };
    setPlaying(true);
    // Zähler erst umschalten, wenn die Wiederholung hörbar beginnt.
    const repAt = (n, when) => window.setTimeout(() => {
      if (cancelled) return;
      setRepNow(n);
      // Neuer Durchgang: Highlight zurücksetzen - sonst bliebe playT kurz auf dem letzten Buchstaben
      // und würde in der letzten Wiederholung fälschlich schon Gruppen morphen.
      if (n > 1) setPlayT(-1);
    }, beatDelayMs(ctx, when));
    const pulseAt = (when) => {
      window.setTimeout(() => {
        if (cancelled) return;
        setBeat(true);
        window.setTimeout(() => setBeat(false), 80);
      }, beatDelayMs(ctx, when));
    };
    if (clicks > 0) {
      setCounting(true);
      const q = 60 / Math.max(30, bpmRef.current);
      for (let i = 0; i < clicks; i++) {
        playClick(ctx, cycleStart + i * q, i % Q_PER_BAR === 0);
        pulseAt(cycleStart + i * q);
      }
      cycleStart += clicks * q;
      window.setTimeout(() => { if (!cancelled) setCounting(false); }, beatDelayMs(ctx, cycleStart));
    }
    publish();
    if (isCh) repAt(1, cycleStart);
    const finishOk = () => {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timer);
      clearSwapFade();
      stopRef.current = null;
      clockRef.current = null;
      setPlaying(false);
      setCounting(false);
      setBeat(false);
      setPlayT(-1);
      setRepNow(0);
      setLeftSec(null);
      setDone(isCh ? String(startId) : "");
    };
    const schedule = () => {
      if (cancelled || ended) return;
      const now = ctx.currentTime;
      const horizon = now + 0.18;
      while (!cancelled && !ended) {
        const nt = notes[evIndex];
        if (!nt) break;
        const when = cycleStart + nt.t * stepSec();
        if (when >= horizon) break;
        if (when >= now - 0.02) {
          // Tom / Snare: jeder Buchstabe, derselbe Klang wie Rudiments (R Floortom, L Snare). Click bleibt der andere Klang.
          const handsOn = hearRef.current === "hands";
          if (handsOn && (nt.hand === "R" || nt.hand === "L")) playStick(ctx, nt.hand, when, !!nt.acc);
          if (is3) {
            if (nt.t % 3 === 0) {
              if (!handsOn) playClick(ctx, when, nt.t % 12 === 0);
              pulseAt(when);
            } else if (!handsOn) {
              playClickLayer(ctx, when, "triplet", 0.7);
            }
          } else if (nt.t % 4 < 0.08) {
            if (!handsOn) playClick(ctx, when, nt.t % 16 < 0.08);
            pulseAt(when);
          }
          const delay = beatDelayMs(ctx, when);
          window.setTimeout(() => { if (!cancelled) setPlayT(nt.t); }, delay);
        }
        evIndex += 1;
        if (evIndex >= notes.length) {
          repsInEx += 1;
          evIndex = 0;
          cycleStart += cellSteps * stepSec();
          if (isCh && repsInEx >= per) {
            const nextI = exIdx + 1;
            const nextLocked = nextI < EXERCISES.length && !stickOpen(EXERCISES[nextI].id);
            if (nextI >= EXERCISES.length || nextLocked) {
              // Ende erst melden, wenn der letzte Durchgang zu Ende gespielt ist.
              // Übung 3–24 ist die volle App: dort anhalten und das Freischalten zeigen.
              ended = true;
              publish();
              const doneAt = beatDelayMs(ctx, cycleStart);
              if (nextLocked) window.setTimeout(() => { if (!cancelled) askUnlock(); }, doneAt);
              window.setTimeout(finishOk, doneAt);
              return;
            }
            exIdx = nextI;
            notes = is3 ? triNotes(EXERCISES[exIdx].hands) : EXERCISES[exIdx].notes;
            repsInEx = 0;
            // Anzeige erst wechseln, wenn die neue Übung hörbar beginnt (Scheduler plant ~180 ms voraus).
            const nextId = EXERCISES[exIdx].id;
            scheduleExerciseSwap(nextId, beatDelayMs(ctx, cycleStart));
            repAt(1, cycleStart);
          } else if (isCh) {
            repAt(repsInEx + 1, cycleStart);
          }
          publish();
        }
      }
      publish();
      timer = window.setTimeout(schedule, 25);
    };
    schedule();
    stopRef.current = () => { cancelled = true; window.clearTimeout(timer); };
  }

  return (
    <div className={"rud-wrap stick-wrap hc-rows" + (explorer ? " hc-rows-lg" : "") + (challenge ? " hc-focus" : "")} ref={wrapRef}>
      <style>{`
        .stick-wrap {
          --rud-foot: calc(84px + env(safe-area-inset-bottom, 0px));
          --rud-dock: 272px;
        }
        /* Hausaufgaben-Knopf sitzt in der Werkzeugzeile neben Üben/Fokus-Mode, nicht in der Kopfzeile. */
        .stick-tools .jr-bar { margin: 0; }
        body:has(.stick-wrap), #root:has(.stick-wrap), .page:has(.stick-wrap) { overflow-x: clip; }
        /* Seiten-Padding enthält schon safe-area-inset-top. Dieselben Insets noch einmal als sticky-top
           würden die transparente Kopfzeile über Üben/Fokus-Mode schieben, weil .page.tool.view-stick
           (Hochkant, overflow: hidden) selbst der Sticky-Scrollport ist. */
        .page:has(.stick-wrap) .top { top: 0; }
        @media (prefers-reduced-motion: reduce) {
          .stick-card text { transition: none !important; }
        }
        /* Bühne = angeheftete aktuelle Übung + Vorschau (füllt die Höhe bis zum Dock) */
        .stick-stage { min-height: calc(100dvh - var(--stick-top, 0px) - var(--rud-foot) - var(--rud-dock) + 16px); }
        .stick-fade {
          pointer-events: none;
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 15;
          height: calc(var(--rud-dock) + var(--rud-foot) + 88px);
          background: linear-gradient(to bottom, rgba(22,26,29,0) 0%, rgba(22,26,29,.35) 28%, rgba(22,26,29,.82) 62%, #161a1d 88%);
        }
        /* Aktuelle Übung: helle Karte (wie die Notenkarte), ohne türkisen Rand - überschreibt das dunkle Glas aus styles-glass.css.
           Beim Spielen kein Rahmen/Schleier: der gerade gespielte Buchstabe wird dunkler. */
        .stick-wrap .stick-card {
          background: ${LIST} !important;
          color: ${INK};
          border: 0 !important;
          border-radius: 16px;
          padding: 14px 10px 10px;
          box-shadow: 0 10px 28px rgba(0,0,0,.18) !important;
          -webkit-backdrop-filter: none !important;
          backdrop-filter: none !important;
          -apple-visual-effect: none !important;
        }
        /* Kein Scroll-Anchoring: sonst springt die Seite, wenn sich die Bühne in der Höhe ändert, und die angeheftete Karte rutscht über die Vorschau */
        html:has(.stick-wrap) { overflow-anchor: none; }
        /* Angeheftet: Werkzeuge, „Jetzt“-Zeile, aktuelle Übung und „Als Nächstes“ - alles in einem Block, damit sich nichts überlappt */
        .stick-pin {
          position: sticky;
          top: var(--stick-top, 0px);
          z-index: 16;
          background: #161a1d;
          padding: 8px 0 10px;
        }
        .stick-wrap .rud-metro {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 16;
          background: transparent;
          border: none;
          box-shadow: none;
        }
        .stick-wrap .rud-metro .metro-face,
        .stick-wrap .rud-metro .dock {
          position: static;
          margin: 0;
          border: 0;
          border-radius: 18px 18px 0 0;
          box-shadow: none;
          background: transparent;
          padding: 6px 12px var(--rud-foot);
          max-height: calc(var(--rud-dock) + var(--rud-foot));
          overflow: auto;
        }
        .stick-wrap .rud-nav {
          box-shadow: none;
          border-top: 1px solid #2f383d;
          background: transparent;
        }
        .stick-wrap .rud-half {
          min-height: 64px;
          gap: 8px;
          padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
        }
        .stick-wrap .rud-half-arrow { font-size: 36px; }
        .stick-wrap .rud-half-name { font-size: clamp(15px, 4.2vw, 20px); }
        /* Fokus-Ansicht (Standard): nächste Übung kompakt unter der großen aktuellen */
        /* „Jetzt 3/24“ und Count-in gehören zur aktuellen Übung: eigene Zeile über der hellen Karte, feste Höhe (nichts springt) */
        .stick-now { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 18px; margin: 0 2px 4px; }
        .stick-now-kick { color: ${TEAL}; font: 800 12px Figtree, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; white-space: nowrap; }
        .stick-now-pos { color: ${DIM}; font: 700 12px Figtree, sans-serif; letter-spacing: 0.06em; margin-left: 6px; }
        .stick-now-count { color: ${TEAL}; font: 800 12px Figtree, sans-serif; letter-spacing: 0.12em; white-space: nowrap; }
        .stick-next {
          position: relative; margin-top: 8px; padding: 5px 12px 3px;
          background: #14191c; border: 1px solid #2f383d; border-radius: 12px;
        }
        .stick-next-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .stick-next-kick { display: inline-flex; align-items: center; gap: 6px; color: ${TEAL}; font: 800 12px Figtree, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; }
        .stick-next-body {
          display: block; width: 100%; margin: 0; padding: 0; border: 0; background: none; color: inherit; opacity: 0.9;
        }
        .stick-next-body svg { display: block; }
        .stick-next-end { color: ${DIM}; font: 700 16px/24px Oswald, sans-serif; letter-spacing: 0.04em; padding: 0; text-align: right; }
        /* Fokus-Mode, letzte Wiederholung: Vorschau hervorheben (hell türkis), damit man sich auf die nächste Nummer einstellen kann */
        .stick-next { transition: background-color .3s ease-out, border-color .3s ease-out, box-shadow .3s ease-out, padding .3s ease-out; }
        .stick-next.soon { background: rgba(92,200,184,.2); border-color: ${TEAL}; box-shadow: 0 0 0 1px ${TEAL}, 0 0 18px rgba(92,200,184,.28); padding: 7px 12px 6px; }
        .stick-next.soon .stick-next-kick { font-size: 14px; }
        .stick-next.soon .stick-next-body { opacity: 1; }
        .stick-next.soon .stick-next-end { color: ${LIST}; }
        /* Wiederholungs-Zähler: kompakt rechts in der „Jetzt“-Zeile über der aktuellen Übung (feste Zeilenhöhe, nichts springt) */
        .stick-now-reps { display: inline-flex; align-items: baseline; gap: 6px; height: 18px; white-space: nowrap; }
        .stick-now-reps-kick { color: ${DIM}; font: 800 11px/18px Figtree, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; }
        .stick-now-reps-num { color: ${TEAL}; font: 700 20px/18px Oswald, sans-serif; letter-spacing: 0.04em; font-variant-numeric: tabular-nums; }
        .stick-now-reps-num .of { color: ${DIM}; font-size: 15px; }
        /* Letzte Wiederholung: Ziffer hell mit türkisem Schein (passend zur türkisen Vorschau) */
        .stick-now-reps.last .stick-now-reps-num { color: ${LIST}; text-shadow: 0 0 10px rgba(92,200,184,.75); }
        /* Drehrädchen */
        .reps-field { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
        .reps-drum-wrap { position: relative; width: 52px; height: ${DRUM_ITEM * 3}px; flex: 0 0 auto; }
        .reps-drum-wrap::after { content: ""; position: absolute; left: 4px; right: 4px; top: ${DRUM_ITEM}px; height: ${DRUM_ITEM}px; border-top: 1px solid rgba(92,200,184,.45); border-bottom: 1px solid rgba(92,200,184,.45); pointer-events: none; }
        .reps-drum-wrap.off { opacity: .5; }
        .reps-drum-wrap.off .reps-drum { pointer-events: none; }
        .reps-drum {
          height: ${DRUM_ITEM * 3}px; overflow-y: auto; scroll-snap-type: y mandatory; overscroll-behavior: contain; touch-action: pan-y;
          scrollbar-width: none; background: #161a1d; border: 1px solid #2f383d; border-radius: 10px; outline: none;
          -webkit-mask-image: linear-gradient(to bottom, rgba(0,0,0,.2) 0, #000 38%, #000 62%, rgba(0,0,0,.2) 100%);
          mask-image: linear-gradient(to bottom, rgba(0,0,0,.2) 0, #000 38%, #000 62%, rgba(0,0,0,.2) 100%);
        }
        .reps-drum::-webkit-scrollbar { display: none; }
        .reps-drum:focus-visible { border-color: ${TEAL}; box-shadow: 0 0 0 2px rgba(92,200,184,.5); }
        .reps-drum-pad { height: ${DRUM_ITEM}px; }
        .reps-drum-item { height: ${DRUM_ITEM}px; line-height: ${DRUM_ITEM}px; text-align: center; scroll-snap-align: center; color: ${DIM}; font: 700 13px/${DRUM_ITEM}px Figtree, sans-serif; cursor: pointer; user-select: none; }
        .reps-drum-item.on { color: ${TEAL}; font-size: 17px; font-weight: 800; }
        @media (prefers-reduced-motion: reduce) { .stick-next { transition: none; } .reps-drum { scroll-behavior: auto; } }
        @media (prefers-reduced-motion: no-preference) {
          .stick-next-body, .stick-next-end { animation: stickNextIn .28s ease-out; }
          @keyframes stickNextIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 0.9; transform: none; } }
        }
        /* Fokus: wie lange der Lauf dauert, bzw. was noch übrig ist. Türkis auf Anthrazit.
           Schriftgröße bleibt beim Start gleich, die Zeile darunter auch - die Übung springt nicht. */
        .stick-dur {
          margin: 0 2px 8px;
          padding: 8px 12px 7px;
          background: #14191c;
          border: 1px solid rgba(92,200,184,.45);
          border-radius: 12px;
        }
        .stick-dur-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
        .stick-dur-lab { color: #c5d0d2; font: 700 15px/1.2 Figtree, sans-serif; min-width: 0; }
        .stick-dur-val { display: inline-flex; align-items: baseline; gap: 6px; flex: 0 0 auto; }
        .stick-dur-time { color: ${TEAL}; font: 700 34px/1 Oswald, sans-serif; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; }
        .stick-dur-unit { color: ${DIM}; font: 700 12px/1 Figtree, sans-serif; letter-spacing: 0.04em; }
        .stick-dur-sub { margin: 3px 0 0; color: ${DIM}; font: 600 13px/1.35 Figtree, sans-serif; }
        .stick-count { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 10px; }
        .stick-hear, .stick-countin { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
        .stick-hear-label, .stick-countin-label { color: ${DIM}; font-weight: 700; font-size: 14px; }
        /* Während die Übung läuft: nur das große Tempo-Rad (Stop) bleibt - Klang, Einzählen, ±5/±10, Dreh-Hinweis und Clip-Knopf
           sind unsichtbar (Platz bleibt, damit Stop genau dort liegt, wo Start war). Nach Stop ist alles wieder da. */
        .stick-wrap:has(.stick-run) :is(.stick-count, .dial-row .nudge-lg, .cw-hint),
        body:has(.stick-wrap .stick-run) .clip-fab { visibility: hidden; pointer-events: none; }
        /* Zahlenleiste ist weg: der schwebende Clip würde Zeilen verdecken – er sitzt unter dem Rad. */
        .page.tool.view-stick .clip-fab:not(.clip-inline) { display: none; }
        .page.tool .stick-wrap.hc-rows.rud-wrap {
          --rud-foot: env(safe-area-inset-bottom, 0px);
          padding-bottom: calc(var(--rud-foot) + 8px) !important;
        }
        /* Clip sitzt unter dem Rad, Klang bleibt zentriert. */
        @media (orientation: portrait) and (min-width: 360px) {
          .page.tool.view-stick .stick-hear { padding-left: 0; }
        }
        /* Hochkant: Rad, Klang/Einzählen und Zahlenleiste im Fluss unter der Vorschau, nicht mehr
           fest über die Karte „Als Nächstes“ gelegt. So bleibt ein Abstand zur Vorschau, und das
           Rad sitzt tiefer, direkt über der Leiste (auch mit Safe-Area und auf kleinen Schirmen). */
        @media (orientation: portrait) {
          .page.tool.view-stick {
            display: flex;
            flex-direction: column;
            min-height: 100dvh;
            max-height: 100dvh;
            overflow: hidden;
          }
          .page.tool.view-stick .top { flex: 0 0 auto; position: relative; }
          .page.tool.view-stick .main {
            flex: 1 1 auto;
            min-height: 0;
            display: flex;
            flex-direction: column;
            padding-bottom: 0;
          }
          .page.tool .stick-wrap.rud-wrap {
            flex: 1 1 auto;
            min-height: 0;
            display: flex;
            flex-direction: column;
            padding-bottom: 0 !important;
            overflow: hidden;
          }
          .page.tool .stick-wrap .stick-stage {
            flex: 1 1 auto;
            min-height: 0;
            display: flex;
            flex-direction: column;
            overflow: hidden;
          }
          .page.tool .stick-wrap .stick-pin {
            position: static;
            flex: 1 1 auto;
            min-height: 0;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
            overflow: auto;
            padding-bottom: 12px;
          }
          .page.tool .stick-wrap .stick-fade { display: none !important; }
          .page.tool .stick-wrap .rud-metro {
            position: relative;
            left: auto;
            right: auto;
            bottom: auto;
            flex: 0 0 auto;
            z-index: 16;
            margin-top: 16px;
          }
          .page.tool .stick-wrap .rud-metro .metro-face,
          .page.tool .stick-wrap .rud-metro .dock {
            padding: 4px 12px 6px;
            max-height: none;
            overflow: visible;
          }
          .page.tool.view-stick .rud-nav {
            position: relative;
            left: auto;
            right: auto;
            bottom: auto;
            flex: 0 0 auto;
          }
          .stick-wrap:has(.stick-run) .stick-pin { overflow: hidden; }
        }
        @media (orientation: portrait) and (max-height: 900px) {
          .stick-tools { margin: 0 0 6px !important; }
          .stick-dur { margin: 0 2px 5px; padding: 5px 10px 4px; }
          .stick-dur-time { font-size: 26px; }
          .page.tool .stick-wrap .stick-pin { padding: 6px 0 0; }
          .page.tool .stick-wrap .stick-card,
          .page.tool .stick-wrap .stick-next { flex: 0 0 auto; }
          .stick-count { margin-top: 4px; gap: 4px; }
          .page.tool .stick-wrap .stick-hear,
          .page.tool .stick-wrap .stick-countin { flex-wrap: nowrap; }
        }
        @media (orientation: portrait) and (max-height: 720px) {
          .stick-tools { margin: 0 0 4px !important; }
          .stick-dur { margin: 0 2px 4px; padding: 4px 8px 3px; }
          .stick-dur-time { font-size: 24px; }
          .page.tool .stick-wrap .stick-card { padding: 6px 8px 4px !important; }
          .page.tool .stick-wrap .stick-card svg { width: 100%; height: auto; max-height: 44px; }
          .stick-next { margin-top: 4px; }
          .stick-next-body svg { max-height: 36px; }
          .page.tool .stick-wrap .stick-pin { padding: 2px 0 0; }
          .stick-now { margin: 0 2px 2px; }
          .stick-count { margin-top: 2px; gap: 2px; }
          .stick-dur-sub { display: none; }
          .page.tool.view-stick .stick-hear { padding-left: 0; }
          .stick-hear-label, .stick-countin-label { font-size: 12px; }
          .page.tool .stick-wrap .stick-count .seg button { padding: 6px 8px; min-height: 36px; font-size: 13px; }
          .stick-wrap .rud-half {
            min-height: 48px;
            padding: 3px 10px calc(3px + env(safe-area-inset-bottom, 0px));
          }
          .cw-hint { display: none; }
        }
        /* Querformat (Paket C): aufgeräumt in zwei Spalten - links Modus, aktuelle Übung und Vorschau,
           rechts Tempo (Rad mit ±5/±10) und Einzählen. Kopf in einer Zeile, nichts liegt übereinander. */
        @media (orientation: landscape) {
          .page.tool.view-stick .top { flex-direction: row; align-items: center; gap: 12px; padding: 2px 0 8px; }
          .page.tool.view-stick .top-row { display: contents; }
          .page.tool.view-stick .top-title { order: 1; flex: 1 1 auto; width: auto; min-width: 0; font-size: 22px; }
          .page.tool.view-stick .top-right { order: 2; }
          .page.tool .stick-wrap.rud-wrap {
            --rud-foot: calc(46px + env(safe-area-inset-bottom, 0px));
            padding-bottom: calc(var(--rud-foot) + 10px) !important;
          }
          .page.tool .stick-wrap.hc-rows.rud-wrap {
            --rud-foot: env(safe-area-inset-bottom, 0px);
            padding-bottom: calc(var(--rud-foot) + 8px) !important;
            display: grid;
            grid-template-columns: minmax(0, 1fr) var(--hc-side, 330px);
            grid-template-rows: minmax(0, 1fr);
            column-gap: 14px;
            min-height: 0;
            overflow: hidden;
          }
          .stick-stage { display: contents; }
          .stick-done, .stick-fade { display: none !important; }
          .page.tool .stick-wrap .stick-pin {
            grid-column: 1;
            grid-row: 1;
            position: static;
            min-height: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
            padding: 0;
            background: transparent;
          }
          .stick-tools { flex: 0 0 auto; margin: 0 0 8px !important; }
          .stick-dur { flex: 0 0 auto; margin: 0 0 6px; padding: 5px 10px 4px; }
          .stick-dur-time { font-size: 26px; }
          .stick-now { flex: 0 0 auto; margin: 0 2px 4px; }
          .page.tool .stick-wrap .stick-card {
            flex: 0 1 auto;
            min-height: 0;
            margin: 0;
            display: flex;
            align-items: center;
            padding: 8px 12px 6px !important;
          }
          .page.tool .stick-wrap .stick-card svg { width: 100%; height: auto; max-height: 100%; }
          .stick-next { flex: 0 0 auto; margin-top: 8px; }
          .page.tool .stick-wrap .rud-metro {
            position: relative;
            grid-column: 2;
            grid-row: 1;
            left: auto;
            right: auto;
            bottom: auto;
            z-index: 2;
            align-self: center;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: stretch;
            min-height: 0;
            max-height: none;
            border: 1px solid #2f383d;
            border-radius: 18px;
            background: #14191c;
          }
          .page.tool .stick-wrap .rud-metro .metro-face {
            padding: 10px 6px 12px;
            max-height: none;
            overflow: visible;
          }
          .page.tool .stick-wrap .rud-metro .dial-row { gap: 5px; }
          .page.tool .stick-wrap .rud-metro .dial-row .nudge-lg { width: 42px; height: 42px; font-size: 16px; }
          .page.tool .stick-wrap .rud-metro .dial-row .nudge-lg.nudge-10 { width: 38px; height: 38px; font-size: 14px; }
          .page.tool .stick-wrap .metro-face .seg { display: inline-flex; }
          .page.tool .stick-wrap .stick-count { margin-top: 8px !important; gap: 6px; }
          .stick-wrap .rud-half {
            min-height: 44px;
            padding: 4px 12px calc(4px + env(safe-area-inset-bottom, 0px));
          }
          .stick-wrap .rud-half-name { font-size: 15px; }
        }
        @media (orientation: landscape) and (min-height: 561px) {
          .page.tool .stick-wrap.rud-wrap { --hc-side: 390px; }
        }
        @media (orientation: landscape) and (max-height: 560px) {
          .stick-dur { padding: 4px 8px; }
          .stick-dur-sub { display: none; }
          .stick-dur-time, .stick-dur.run .stick-dur-time { font-size: 22px; }
        }
      `}</style>
      <div className="stick-stage">
      <div className="stick-pin" ref={pinRef}>
        <div className="stick-tools" style={{ display: "flex", gap: 8, alignItems: "center", margin: "0 0 10px", flexWrap: "wrap" }}>
          <div className="seg" style={{ width: "fit-content" }}>
            <button type="button" className={mode === "practice" ? "on" : ""} onClick={() => !playing && setMode("practice")}>{t("Üben")}</button>
            <button type="button" className={mode === "challenge" ? "on" : ""} onClick={() => !playing && setMode("challenge")}>{t("Fokus-Mode")}</button>
          </div>
          <JournalBar view="stick" />
          {TERNARY_ENABLED ? (
            <div className="seg" style={{ width: "fit-content" }} role="group" aria-label={t("Raster")}>
              <button type="button" className={!ternary ? "on" : ""} onClick={() => !playing && setTernary(false)}>{t("binär")}</button>
              <button type="button" className={ternary ? "on" : ""} onClick={() => !playing && setTernary(true)}>{t("ternär")}</button>
            </div>
          ) : null}
          {challenge ? (
            <span className="reps-field">
              <span style={{ color: DIM, fontWeight: 700 }} aria-hidden="true" title={t("Wiederholungen")}>{t("Wdh.")}</span>
              <RepsDrum value={reps} onChange={(v) => setReps(clamp(v, 1, 20))} disabled={playing} label={t("Wiederholungen")} />
            </span>
          ) : null}
        </div>
        {challenge && run.exercises > 0 ? (
          <div className={playing ? "stick-dur run" : "stick-dur"} role="timer">
            <div className="stick-dur-row">
              <span className="stick-dur-lab">{playing ? t("noch") : t("du brauchst etwa")}</span>
              <span className="stick-dur-val">
                <span className="stick-dur-time">{durFmt.clock}</span>
                <span className="stick-dur-unit">{durFmt.unit === "s" ? t(durFmt.clock === "1" ? "Sekunde" : "Sekunden") : t("Min")}</span>
              </span>
            </div>
            <p className="stick-dur-sub">{durHint}</p>
          </div>
        ) : null}
        <div className="stick-now">
          <span className="stick-now-kick">{t("Jetzt")}<span className="stick-now-pos">{`${ex.id}/${EXERCISES.length}`}</span></span>
          {counting ? <span className="stick-now-count">COUNT-IN</span> : challenge && playing && repNow > 0 ? (
            <span className={lastRep ? "stick-now-reps last" : "stick-now-reps"} role="status" aria-label={t("Wiederholung {n} von {m}", { n: repNow, m: reps })}>
              <span className="stick-now-reps-kick" aria-hidden="true">{t("Wiederholung")}</span>
              <span className="stick-now-reps-num" aria-hidden="true">{repNow}<span className="of"> / {reps}</span></span>
            </span>
          ) : null}
        </div>
          <div className={swapFade ? "stick-rows hc-swap-out" : "stick-rows"} ref={rowsRef} aria-label={t("Übungen")}>
            {EXERCISES.map((e) => {
              const lang = getLang();
              const dist = e.id - ex.id;
              const focusCls = !challenge ? ""
                : dist === 0 ? " focus-0"
                : dist === 1 ? " focus-1"
                : dist === 2 ? " focus-2"
                : dist > 2 ? " focus-rest"
                : " focus-past";
              const letters = rowLetterSize(dist);
              return e.id === ex.id ? (
              <div key={e.id} className={(playing ? "stick-row now stick-run" : "stick-row now") + focusCls} data-row={e.id} data-focus={dist} aria-current="step">
                <Hands
                  id={ex.id}
                  hands={ex.hands}
                  nextHands={lastRep && nextEx ? nextEx.hands : null}
                  swapGroups={(() => {
                    if (!(lastRep && nextEx) || counting || playT < 0) return 0;
                    const gSize = ternary ? 3 : 4;
                    const letterI = ternary ? Math.round(playT) : Math.round(playT / 2);
                    return Math.max(0, Math.floor(letterI / gSize));
                  })()}
                  playT={counting ? -1 : playT}
                  ternary={ternary}
                  size={letters}
                  light={false}
                  markActive
                  tight={explorer}
                />
                {!stickOpen(e.id) ? <PaidMark icon /> : null}
              </div>
            ) : (
              <button
                type="button"
                key={e.id}
                data-row={e.id}
                data-focus={dist}
                className={"stick-row" + (e.id < ex.id ? " past" : "") + (lastRep && nextEx && e.id === nextEx.id ? " soon" : "") + focusCls}
                onClick={() => pick(e.id)}
                disabled={playing}
                aria-label={t("Nummer {n}", { n: e.id })}
              >
                <NextRow id={e.id} hands={e.hands} ternary={ternary} size={letters} tight={explorer} lang={lang} />
                {!stickOpen(e.id) ? <PaidMark icon /> : null}
              </button>
            );})}
          </div>
      </div>
      </div>
      {done ? <p className="stick-done" style={{ color: TEAL, textAlign: "center", fontWeight: 700, margin: "12px 0 0" }}>{t("Bis Nr. 24 gehalten (ab Nr. {n}).", { n: done })}</p> : null}
      <div className="stick-fade" aria-hidden="true" />
        <div className="metro-shell rud-metro">
          <div className="dock metro-face">
            <div className="dial-row">
              <Nudge by={-10} bpm={bpm} set={setBpm} min={30} max={200} />
              <Nudge by={-5} bpm={bpm} set={setBpm} min={30} max={200} />
              <MetronomeDial bpm={bpm} setBpm={(v) => setBpm(clamp(v, 30, 200))} beat={beat} active={playing} onToggle={() => (playing ? stop() : start())} size={dialSize} now subLabel={playing ? "Stop" : "Start"} wheel />
              <Nudge by={5} bpm={bpm} set={setBpm} min={30} max={200} />
              <Nudge by={10} bpm={bpm} set={setBpm} min={30} max={200} />
            </div>
            <div className="stick-count">
              <div className="stick-hear">
                <span className="stick-hear-label">{t("Klang")}</span>
                <div className="seg" style={{ width: "fit-content" }} role="group" aria-label={t("Klang")}>
                  <button type="button" className={hear === "click" ? "on" : ""} onClick={() => setHear("click")}>{t("Click")}</button>
                  <button type="button" className={hear === "hands" ? "on" : ""} onClick={() => setHear("hands")} title={t("rechts Floortom, links 14er Snare")}>{t("Tom / Snare")}</button>
                </div>
              </div>
              <div className="stick-countin">
                <span className="stick-countin-label">{t("Einzählen")}</span>
                <div className="seg" style={{ width: "fit-content" }}>
                  <button type="button" className={countBars === 0 ? "on" : ""} onClick={() => setCountBars(0)}>{t("Aus")}</button>
                  <button type="button" className={countBars === 1 ? "on" : ""} onClick={() => setCountBars(1)}>{t("1 Takt")}</button>
                  <button type="button" className={countBars === 2 ? "on" : ""} onClick={() => setCountBars(2)}>{t("2 Takte")}</button>
                </div>
              </div>
            </div>
            <div className="sf-dial-clip">
              <PracticeClip inline title={t("Hand Control")} view="stick" />
            </div>
          </div>
        </div>
    </div>
  );
}
