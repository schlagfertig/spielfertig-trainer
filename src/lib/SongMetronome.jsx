import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MetronomeDial } from "./metronome.jsx";
import { playClick, unlockAudio } from "./audio.js";
import { beatDelayMs } from "./audioOffset.js";
import { t } from "./i18n.js";
import { METRO_MAX, METRO_MIN, songMetroTempo } from "./songMetro.js";

const clamp = (n) => Math.max(METRO_MIN, Math.min(METRO_MAX, Math.round(n)));

const MetroIco = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M9 3h6l3 18H6z" />
    <path d="M12 17 16 6" />
  </svg>
);

// Kleiner Knopf „Metronom“ – nur, wenn der Song ein Tempo hat.
export function SongMetroButton({ bpm, onOpen }) {
  if (!songMetroTempo(bpm)) return null;
  return (
    <button type="button" className="sg-metro-btn" onClick={onOpen} aria-label={`${t("Metronom")}: ${bpm} BPM`}>
      <MetroIco /> {t("Metronom")}
    </button>
  );
}

// Metronom-Fenster über dem Song: gleiches Rad und gleicher Click wie das Logo-Metronom (Easter Egg),
// startet im Song-Tempo. Schließen stoppt den Click. Das Tempo des Click-Trainers bleibt unberührt.
export function SongMetronome({ songBpm, onClose }) {
  const start = songMetroTempo(songBpm);
  const [bpm, setBpm] = useState(() => (start ? start.bpm : 80));
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState(false);
  const boxRef = useRef(null);
  const stopRef = useRef(null);
  const closeRef = useRef(null);
  const downOnBack = useRef(false);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  function stop() {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
    setBeat(false);
  }

  function startClick() {
    const ctx = unlockAudio();
    let cancelled = false;
    let timer = 0;
    let next = ctx.currentTime + 0.02;
    let n = 0;
    const schedule = () => {
      if (cancelled) return;
      while (next < ctx.currentTime + 0.16) {
        playClick(ctx, next, n % 4 === 0);
        const delay = beatDelayMs(ctx, next);
        window.setTimeout(() => {
          if (cancelled) return;
          setBeat(true);
          window.setTimeout(() => setBeat(false), 90);
        }, delay);
        next += 60 / bpmRef.current;
        n += 1;
      }
      timer = window.setTimeout(schedule, 25);
    };
    schedule();
    stopRef.current = () => { cancelled = true; window.clearTimeout(timer); };
    setPlaying(true);
  }

  function close() {
    stop();
    onClose();
  }

  closeRef.current = close;

  // Songablauf verlassen = Click aus
  useEffect(() => () => stopRef.current?.(), []);
  // Tippen daneben (auf den abgedunkelten Hintergrund) oder Esc = schließen.
  // Erst beim Loslassen, damit der Tipp nicht „durchfällt“ auf den Song darunter.
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") closeRef.current?.(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => { boxRef.current?.querySelector(".sg-metro-x")?.focus({ preventScroll: true }); }, []);

  const set = (v) => setBpm(clamp(v));
  const hint = start?.clamped === "high"
    ? t("Metronom geht bis {max} BPM – auf {max} gestellt", { max: METRO_MAX })
    : start?.clamped === "low"
      ? t("Metronom geht ab {min} BPM – auf {min} gestellt", { min: METRO_MIN })
      : "";

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="sg-metro-back"
      onPointerDown={(e) => { downOnBack.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (downOnBack.current && e.target === e.currentTarget) close(); }}
    >
      <div className="sg-metro" role="dialog" aria-modal="true" aria-label={t("Metronom")} ref={boxRef}>
        <button type="button" className="sg-metro-x" onClick={close} aria-label={t("Metronom schließen")}>×</button>
        <p className="sg-metro-title">{t("Metronom")}</p>
        <div className="dial-row sg-metro-row">
          <button type="button" className="nudge-lg" onClick={() => set(bpm - 5)} aria-label={t("5 BPM langsamer")}>−5</button>
          <MetronomeDial bpm={bpm} setBpm={set} beat={beat} active={playing} onToggle={() => (playing ? stop() : startClick())} size={150} now subLabel={playing ? "Stop" : "Start"} wheel />
          <button type="button" className="nudge-lg" onClick={() => set(bpm + 5)} aria-label={t("5 BPM schneller")}>+5</button>
        </div>
        {hint ? <p className="sg-metro-hint" role="status">{hint}</p> : null}
      </div>
    </div>,
    document.body,
  );
}
