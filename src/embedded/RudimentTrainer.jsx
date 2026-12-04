import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATS, RUDIMENTS, meterPulse, rudimentDuration } from "../lib/rudiments.js";
import { RudimentStaff } from "../lib/staff.jsx";
import { MetronomeDial, Nudge } from "../lib/metronome.jsx";
import { playClick, playOrnament, unlockAudio } from "../lib/audio.js";
import { beatDelayMs } from "../lib/audioOffset.js";
import { loadSession, saveSession } from "../lib/session.js";
import { NavScrub } from "../lib/NavScrub.jsx";
import { askUnlock, isUnlocked, rudimentOpen, FREE_RUDIMENT, FREE_RUDIMENTS } from "../lib/demo.js";
import { PrintDialog } from "./PrintDialog.jsx";
import { FullScreen } from "../lib/FullScreen.jsx";
import { useExplorer } from "../lib/explorer.js";
import { useMac } from "../lib/platform.js";
import { rudimentInfo } from "../lib/rudimentInfo.js";
import { t, getLang } from "../lib/i18n.js";
import { pickCheer } from "../lib/cheers.js";
import { usePracticeTrack } from "../lib/PracticeDiary.jsx";
import { WIDE_MQ, useWideLayout } from "../lib/wideLayout.js";
import { PracticeClip } from "../lib/PracticeClip.jsx";
import { useDialSize } from "../lib/dialLayout.js";

const HEAR_OK = ["snare", "hands", "click"];
const HEARS = [
  { id: "snare", label: "Snare" },
  { id: "hands", label: "Tom / Snare" },
  { id: "click", label: "Nur Click" },
];
const CHEER_MS = 6500;
const GOALS = [
  { id: "free", label: "Frei" },
  { id: "l8", loops: 8, label: "8 Loops" },
  { id: "l16", loops: 16, label: "16 Loops" },
  { id: "t120", sec: 120, label: "2 Min" },
];

// Kurze Hochformat-Screens (z. B. 375×667): kompakter Metronom-Bereich
const SHORT_MQ = "(max-height: 720px) and (orientation: portrait)";

function useShortScreen() {
  const [short, setShort] = useState(() => !!window.matchMedia?.(SHORT_MQ).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(SHORT_MQ);
    if (!mq) return undefined;
    const on = () => setShort(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return short;
}

// Phone quer (wenig Höhe): Rad kleiner, rechte Spalte
const LOW_WIDE_MQ = "(orientation: landscape) and (max-height: 560px)";
function useLowLandscape() {
  const [m, setM] = useState(() => !!window.matchMedia?.(LOW_WIDE_MQ).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(LOW_WIDE_MQ);
    if (!mq) return undefined;
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return m;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function fmt(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function readRudimentSession() {
  const s = loadSession("rudiments", {});
  const sel = RUDIMENTS.some((r) => r.id === Number(s.sel)) ? Number(s.sel) : 16;
  const goalId = GOALS.some((g) => g.id === s.goalId) ? s.goalId : "free";
  return {
    sel,
    bpm: clamp(Number(s.bpm) || 80, 30, 260),
    hear: HEAR_OK.includes(s.hear) ? s.hear : "snare",
    goalId,
  };
}

const RUDIMENT_CSS = `
        .rud-wrap {
          /* Platz für Hören-Umschalter über dem Dial */
          --rud-dock: 240px;
        }
        .rud-wrap .rud-metro .seg {
          padding: 2px;
          gap: 2px;
          border-radius: 7px;
        }
        .rud-wrap .rud-metro .seg button {
          height: 30px;
          padding: 0 10px;
          font-size: 13px;
          line-height: 30px;
          border-radius: 5px;
        }
        .rud-wrap.rud-short {
          --rud-dock: 166px;
          --rud-foot: calc(72px + env(safe-area-inset-bottom, 0px));
        }
        .rud-wrap.rud-short .staff-hint,
        .rud-wrap.rud-short .rud-metro .dial-row > div > div + div,
        .page.tool.stage .rud-metro .dial-row > div > div + div {
          display: none;
        }
        @media (orientation: portrait) { .page.tool:not(.stage) .rud-wrap:not(.rud-short) .rud-metro .dial-row { padding-bottom: 16px; } }
        .rud-wrap.rud-short .rud-metro .metro-face { padding-top: 4px; }
        .rud-wrap.rud-short .nudge-lg { width: 40px; height: 40px; font-size: 17px; }
        .rud-wrap.rud-short .nudge-lg.nudge-10 { width: 36px; height: 36px; font-size: 14px; }
        .rud-wrap.rud-short .rud-half { min-height: 60px; }
        /* ScrubNav-Kurzvorschau: feste Höhe (Pop-up springt nicht), leeren Rand unter der Zählzeile abschneiden */
        .rud-scrub-pv { display: flex; justify-content: center; align-items: flex-start; height: 90px; overflow: hidden; margin-top: 8px; padding: 2px 6px 0; box-sizing: border-box; background: #fff; border-radius: 8px; }
        .rud-scrub-pv svg { flex: none; width: auto; height: 126px; max-width: 100%; }
        .rud-wrap.rud-short .rud-scrub-pv { height: 76px; }
        .rud-wrap.rud-short .rud-scrub-pv svg { height: 106px; }
        .rud-wrap .rud-nav {
          background: transparent;
          box-shadow: none;
          z-index: 20;
        }
        .rud-wrap .rud-metro {
          z-index: 16;
          /* Fußzone der Vor/Zurück-Leiste bleibt klickbar */
          pointer-events: none;
        }
        /* Hochkant: Rad unten über die volle Breite (Querformat kommt aus styles-dial.css). */
        @media (orientation: portrait) {
          .rud-wrap .rud-metro {
            position: fixed;
            left: 0;
            right: 0;
            top: auto;
            bottom: 0;
            width: auto;
          }
        }
        .rud-wrap .rud-metro .dial-row,
        .rud-wrap .rud-metro .dial-row *,
        .rud-wrap .rud-metro .seg,
        .rud-wrap .rud-metro .seg *,
        .rud-wrap .rud-metro .rud-picks,
        .rud-wrap .rud-metro .rud-picks * {
          pointer-events: auto;
        }
        .rud-wrap .rud-metro .metro-face {
          background: transparent;
          border: none;
          box-shadow: none;
        }
        .rud-info {
          position: absolute; top: 6px; right: 10px; z-index: 2;
          border: 1px solid #5cc8b8; background: #fff; color: #0b3d38;
          border-radius: 999px; padding: 3px 12px; font: 800 13px/1.2 Figtree, sans-serif;
        }
        .staff-card { position: relative; }
        /* Paket C: alle Rudiment-Karten gleich groß - feste Notenfläche, die Noten passen sich ein.
           Hochkant bleibt die Höhe, damit Loop über Ziel/Klang sitzt. Quer nutzt der wegfallende
           Zählzeiten-Platz die Notenfläche. */
        .rud-staff-box { height: 150px; display: flex; align-items: center; justify-content: center; }
        .staff-card .rud-staff-box svg { width: 100%; height: 100%; max-height: 100%; }
        .rud-wrap.rud-short .rud-staff-box { height: 112px; }
        @media (max-height: 600px) { .rud-wrap.rud-short .rud-staff-box { height: 72px; } }
        /* Fokus-Mode: Notenfläche füllt die Karte (Noten groß) */
        .page.tool.stage .rud-staff-box { flex: 1 1 auto; height: auto; min-height: 0; }
        .rud-wrap .beat-loop { text-align: center; min-width: 0; margin-top: 8px; color: #6a7378; font-size: 13px; letter-spacing: 0.1em; }
        .rud-wrap .beat-loop.on { color: #0b6e62; }
        /* Info darf über dem Rad liegen (eigene Ebene über dem Dock) */
        .staff-card.rud-card-info { z-index: 17; }
        .rud-back-foot { display: flex; justify-content: flex-end; margin-top: 14px; }
        .rud-back-foot button { border: 1px solid #5cc8b8; background: #fff; color: #0b3d38; border-radius: 999px; padding: 8px 16px; font: 800 14px Figtree, sans-serif; }
        /* Ziel und Klang: zwei Auswahlfelder in einer Zeile direkt über dem Rad - nichts überlappt */
        .rud-picks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0 auto 6px; max-width: 420px; width: 100%; }
        .rud-pick { position: relative; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; min-width: 0; min-height: 46px; padding: 5px 30px 5px 12px; border-radius: 14px; border: 1px solid rgba(92,200,184,.42); background: rgba(19,33,31,.82); color: #f4f7f6; text-align: left; box-sizing: border-box; }
        .rud-pick-kick { font: 800 10px/1.2 Figtree, sans-serif; letter-spacing: 0.14em; text-transform: uppercase; color: #5cc8b8; }
        .rud-pick-val { font: 700 15px/1.25 Figtree, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .rud-pick-caret { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: #5cc8b8; font: 800 14px Figtree, sans-serif; pointer-events: none; }
        .rud-pick select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 17px; }
        .rud-pick.off { opacity: .55; }
        .rud-wrap.rud-short .rud-pick { min-height: 40px; padding-top: 3px; padding-bottom: 3px; }
        .rud-wrap.rud-short .rud-pick-val { font-size: 14px; }
        /* Motivation am Ende des Ziels */
        .rud-cheer { position: fixed; left: 50%; top: 22%; z-index: 30; width: min(340px, calc(100vw - 40px)); transform: translateX(-50%); box-sizing: border-box; padding: 18px 20px 16px; border-radius: 22px; background: #f4f7f6; color: #161a1d; border: 2px solid #e8b84b; box-shadow: 0 18px 50px rgba(0,0,0,.45); text-align: center; cursor: pointer; }
        .rud-cheer-kick { font: 700 30px/1.05 Oswald, sans-serif; letter-spacing: 0.04em; text-transform: uppercase; color: #161a1d; }
        .rud-cheer-goal { margin-top: 4px; font: 800 12px Figtree, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; color: #b8860b; }
        .rud-cheer-text { margin-top: 10px; font: 600 17px/1.4 Figtree, sans-serif; }
        .rud-cheer-hint { margin-top: 10px; font: 700 11px Figtree, sans-serif; color: #8a969c; letter-spacing: 0.06em; }
        @media (prefers-reduced-motion: no-preference) {
          .rud-cheer { animation: rudCheerIn .32s cubic-bezier(.2,.8,.2,1) both; }
          @keyframes rudCheerIn { from { opacity: 0; transform: translateX(-50%) translateY(10px) scale(.94); } to { opacity: 1; transform: translateX(-50%); } }
        }
        /* Querformat-Kopf bleibt in jeder Breite einzeilig. */
        @media (orientation: landscape) {
          .page.tool.view-rudiments .top { flex-direction: row; align-items: center; gap: 12px; padding: 2px 0 8px; }
          .page.tool.view-rudiments .top-row { display: contents; }
          .page.tool.view-rudiments .top-title { order: 1; flex: 1 1 auto; width: auto; min-width: 0; font-size: 22px; }
          .page.tool.view-rudiments .top-right { order: 2; }
          .rud-cheer { top: 18%; }
        }
        /* Ab 640 px: SpinDial links in der gemeinsamen Spalte (wie Click-Trainer), Noten und Ziel/Klang rechts. */
        @media ${WIDE_MQ} {
          .page.tool:has(.rud-wrap) .main {
            max-width: none;
            width: 100%;
            margin: 0;
            padding-left: calc(var(--sf-land-content-left) - var(--sf-page-pad-x));
          }
          .page.tool .rud-wrap.rud-tool { padding-bottom: calc(var(--rud-foot) + 8px); padding-right: 0; overflow: hidden; height: 100%; box-sizing: border-box; }
          .page.tool .rud-tool .staff-card { flex: 1 1 auto; justify-content: flex-start; min-height: 0; }
          /* Feste Mindesthöhe: height:auto + min-height:0 hat die Noten im kurzen Querformat auf einen Strich zusammengedrückt. */
          .page.tool:not(.stage) .rud-tool .rud-staff-box {
            flex: 1 1 auto;
            align-items: stretch;
            justify-content: center;
            min-height: 112px;
            height: clamp(112px, 30dvh, 200px);
          }
          .page.tool:not(.stage) .rud-tool .staff-card .rud-staff-box svg {
            display: block;
            width: 100%;
            height: 100%;
            max-width: 100%;
            max-height: 100%;
            align-self: stretch;
          }
          .page.tool.stage .rud-tool .rud-staff-box { flex: 1 1 auto; min-height: 96px; height: auto; align-items: stretch; }
          .page.tool.stage .rud-tool .staff-card .rud-staff-box svg { width: 100%; height: 100%; max-height: none; align-self: stretch; }
          .page.tool .rud-tool .staff-card.rud-card-info { overflow: auto; }
          /* metro-face füllt die gemeinsame Dial-Spalte, ohne eigenes Extra-Padding. */
          .page.tool .rud-tool .rud-metro .metro-face {
            display: contents;
            max-height: none;
            overflow: visible;
            padding: 0;
          }
          .page.tool .rud-tool .rud-picks-land {
            margin: 8px 0 0;
            max-width: none;
            width: 100%;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
            align-items: stretch;
          }
          .page.tool .rud-tool .rud-picks-land .rud-random {
            position: static;
            right: auto;
            bottom: auto;
            z-index: auto;
            min-height: 46px;
            margin: 0;
            box-shadow: 0 4px 14px rgba(92,200,184,.28);
            pointer-events: auto;
          }
          .page.tool .rud-tool .rud-title { flex: 0 0 auto; height: auto; min-height: 0; margin-bottom: 4px; padding-bottom: 4px; }
          .page.tool .rud-tool .beat-loop { flex: 0 0 auto; margin-top: 4px; }
          /* Zahlenleiste nur unter der Notenspalte, nicht unter dem Rad. */
          .page.tool.view-rudiments .rud-nav { left: var(--sf-land-content-left); right: 0; width: auto; }
          /* Der feste Clip-Knopf aus der App-Hülle weicht dem Clip unter dem Rad. */
          .page.tool.view-rudiments .clip-fab:not(.clip-inline) { display: none; }
          .page.tool .rud-wrap > .rud-random { display: none; }
          /* Info und der Auswahl-Pfeil nebeneinander, mit Abstand. */
          .page.tool .rud-tool .rud-title-row { padding-right: 70px; }
          .page.tool .rud-tool .rud-info { top: 20px; right: 8px; }
        }
        /* iPhone-Querformat (~844×390): Noten groß und vollständig, Karte kompakt, Zahlenleiste bleibt sichtbar. */
        @media ${WIDE_MQ} and (max-height: 500px) {
          .page.tool:not(.stage) .rud-wrap.rud-tool { padding-bottom: 80px; }
          .page.tool:not(.stage) .rud-tool .staff-card { padding: 6px 10px 4px; }
          .page.tool:not(.stage) .rud-tool .rud-staff-box {
            flex: 0 0 auto;
            height: 128px;
            min-height: 128px;
            max-height: 128px;
          }
          .page.tool:not(.stage) .rud-tool .staff-card .rud-staff-box svg { height: 128px; max-height: 128px; }
          .page.tool:not(.stage) .rud-tool .rud-title { margin-bottom: 2px; padding-bottom: 4px; }
          .page.tool:not(.stage) .rud-tool .rud-title-kicker { margin-bottom: 1px; }
          .page.tool:not(.stage) .rud-tool .rud-title-name { font-size: 18px; line-height: 1.05; -webkit-line-clamp: 1; }
          .page.tool:not(.stage) .rud-tool .beat-loop { margin-top: 2px; font-size: 12px; }
          .page.tool:not(.stage) .rud-tool .rud-picks-land { margin-top: 4px; }
          .page.tool:not(.stage) .rud-tool .rud-picks-land .rud-pick,
          .page.tool:not(.stage) .rud-tool .rud-picks-land .rud-random { min-height: 40px; }
          .page.tool:not(.stage) .rud-tool .rud-title-row { padding-right: 66px; }
          .page.tool:not(.stage) .rud-tool .rud-info { top: 18px; right: 8px; }
        }
        .rud-random { position: fixed; right: 16px; bottom: 96px; z-index: 30; display: block; width: fit-content; margin: 0; min-width: 84px; min-height: 52px; padding: 0 18px; border: 0; border-radius: 999px; background: #5cc8b8; color: #06120f; font: 800 17px Figtree, sans-serif; box-shadow: 0 8px 22px rgba(92,200,184,.35); pointer-events: auto; }
        @media (orientation: landscape) {
          .rud-random { right: 16px; }
        }
        .rud-back { padding: 28px 8px 8px; color: #161a1d; text-align: left; }
        .rud-back h3 { margin: 12px 0 4px; font: 800 13px Figtree, sans-serif; letter-spacing: 0.06em; text-transform: uppercase; color: #0b3d38; }
        .rud-back p { margin: 0; font: 600 15px/1.4 Figtree, sans-serif; }
`;

const RudimentStyles = memo(function RudimentStyles() {
  return <style>{RUDIMENT_CSS}</style>;
});

const RudimentLoop = memo(function RudimentLoop({ playing, goalSec, leftSec, loopN, goalLoops }) {
  return (
    <div className={playing ? "beat-loop on" : "beat-loop"} aria-live="polite">
      {playing && goalSec ? fmt(leftSec) : playing ? `Loop ${loopN}${goalLoops ? " / " + goalLoops : ""}` : "Loop -"}
    </div>
  );
});

const RudimentPicks = memo(function RudimentPicks({ landClass, playing, goalId, goalLabel, hear, hearLabel, onGoal, onHear, showRandom, onRandom, lang }) {
  return (
    <div className={landClass ? "rud-hear rud-picks rud-picks-land" : "rud-hear rud-picks"}>
      <label className={playing ? "rud-pick off" : "rud-pick"}>
        <span className="rud-pick-kick">{t("Ziel", null, "rud")}</span>
        <span className="rud-pick-val">{t(goalLabel)}</span>
        <span className="rud-pick-caret" aria-hidden="true">▾</span>
        <select value={goalId} disabled={playing} onChange={onGoal} aria-label={t("Ziel", null, "rud")}>
          {GOALS.map((g) => <option key={g.id} value={g.id}>{t(g.label)}</option>)}
        </select>
      </label>
      <label className="rud-pick">
        <span className="rud-pick-kick">{t("Klang")}</span>
        <span className="rud-pick-val">{t(hearLabel)}</span>
        <span className="rud-pick-caret" aria-hidden="true">▾</span>
        <select value={hear} onChange={onHear} aria-label={t("Klang")}>
          {HEARS.map((h) => <option key={h.id} value={h.id}>{h.id === "hands" ? `${t(h.label)} (${t("rechts Floortom, links 14er Snare")})` : t(h.label)}</option>)}
        </select>
      </label>
      {landClass && showRandom ? (
        <button type="button" className="rud-random" onClick={onRandom}>{t("Zufall")}</button>
      ) : null}
    </div>
  );
});

const RudimentTitle = memo(function RudimentTitle({ kicker, name, value, onChange, aria, demo, lang, extraClass, disabled, excludeId }) {
  return (
    <div className={extraClass || "rud-title"}>
      <div className="rud-title-kicker">{kicker}</div>
      <div className="rud-title-row">
        <div className="rud-title-name">{name}</div>
        <span className="rud-title-caret" aria-hidden="true">▾</span>
      </div>
      <select className="rud-title-select" value={value} disabled={disabled} onChange={onChange} aria-label={aria}>
        {CATS.map((c) => (
          <optgroup key={c.id} label={c.label}>
            {RUDIMENTS.filter((r) => r.cat === c.id && r.id !== excludeId).map((r) => (
              <option key={r.id} value={r.id}>{r.label}{demo && !rudimentOpen(r.id) ? ` · ${t("Volle App")}` : ""}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
});

const RudimentStaffBox = memo(function RudimentStaffBox({ rud, playingT, svgId, extraClass }) {
  return (
    <div className={extraClass || "rud-staff-box"}>
      <RudimentStaff rud={rud} playingT={playingT} svgId={svgId} />
    </div>
  );
});

const RudimentMainCard = memo(function RudimentMainCard({
  info, onInfo, onBack, rud, playingT, lang, demo, onMainSelect,
  playing, goalSec, leftSec, loopN, goalLoops,
  land, stage, printOpen, goalId, goalLabel, hear, hearLabel, onGoal, onHear, onRandom,
}) {
  return (
    <div className={info ? "staff-card rud-card-info" : "staff-card"}>
      <button type="button" className="rud-info" onClick={onInfo} aria-pressed={info}>{info ? t("Zurück") : t("Info")}</button>
      <RudimentTitle
        kicker={t("Rudiment wählen")}
        name={rud.label}
        value={rud.id}
        onChange={onMainSelect}
        aria={t("Rudiment wählen")}
        demo={demo}
        lang={lang}
      />
      {info ? (
        <RudimentBack rud={rud} onBack={onBack} lang={lang} />
      ) : (
        <>
          <RudimentStaffBox rud={rud} playingT={playingT} svgId="rud-live" />
          <RudimentLoop playing={playing} goalSec={goalSec} leftSec={leftSec} loopN={loopN} goalLoops={goalLoops} />
          {land && !stage ? (
            <RudimentPicks
              landClass
              playing={playing}
              goalId={goalId}
              goalLabel={goalLabel}
              hear={hear}
              hearLabel={hearLabel}
              onGoal={onGoal}
              onHear={onHear}
              showRandom={!printOpen}
              onRandom={onRandom}
              lang={lang}
            />
          ) : null}
        </>
      )}
    </div>
  );
});

const RudimentPairCard = memo(function RudimentPairCard({
  playing, alt, playPart, playingT, pairRud, pairPin, rudId, demo, lang,
  onPairSelect, onAlt, onSwap,
}) {
  return (
    <div className={playing && alt && playPart === 1 ? "staff-card rud-card2 on" : "staff-card rud-card2"}>
      <RudimentTitle
        extraClass={playing ? "rud-title rud-title2 off" : "rud-title rud-title2"}
        kicker={pairPin ? t("Zweites Rudiment") : t("Als Nächstes")}
        name={pairRud.label}
        value={pairRud.id}
        disabled={playing}
        onChange={onPairSelect}
        aria={t("Zweites Rudiment wählen")}
        demo={demo}
        lang={lang}
        excludeId={rudId}
      />
      <RudimentStaffBox rud={pairRud} playingT={playingT} svgId="rud-pair" extraClass="rud-staff-box rud-pair-staff" />
      <div className="rud-pair-foot">
        <button type="button" className={alt ? "rud-pair-btn on" : "rud-pair-btn"} aria-pressed={alt} disabled={playing} onClick={onAlt}>{t("Im Wechsel")}</button>
        <button type="button" className="rud-pair-btn" disabled={playing} onClick={onSwap} aria-label={t("Nach oben holen")}>⇅ {t("Tauschen")}</button>
      </div>
    </div>
  );
});

const RudimentSteps = memo(function RudimentSteps({ playing, stepPrev, stepNext, onPick, lang }) {
  return (
    <div className="rud-step">
      <button type="button" disabled={playing || !stepPrev} onClick={() => stepPrev && onPick(stepPrev.id)} aria-label={t("Vorheriges Rudiment")}>‹ {t("Vorheriges Rudiment")}</button>
      <button type="button" disabled={playing || !stepNext} onClick={() => stepNext && onPick(stepNext.id)} aria-label={t("Nächstes Rudiment")}>{t("Nächstes Rudiment")} ›</button>
    </div>
  );
});

const RudimentCheer = memo(function RudimentCheer({ cheer, bpm, onClose, lang }) {
  return (
    <div className="rud-cheer" role="status" aria-live="polite" onClick={onClose}>
      <div className="rud-cheer-kick">{t("Geschafft!")}</div>
      <div className="rud-cheer-goal">{`${t(cheer.goal)} · ${bpm} BPM`}</div>
      <div className="rud-cheer-text">{cheer.text}</div>
      <div className="rud-cheer-hint">{t("Antippen zum Schließen")}</div>
    </div>
  );
});

const RudimentClip = memo(function RudimentClip({ land, stage, lang }) {
  return (
    <div className="sf-dial-below">
      {land && !stage ? (
        <div className="sf-dial-clip">
          <PracticeClip inline title={t("Rudiments")} view="rudiments" />
        </div>
      ) : (
        <div className="sf-dial-clip" />
      )}
      <div className="sf-dial-slot" />
    </div>
  );
});

const RudimentMetro = memo(function RudimentMetro({
  stage, land, bpm, setBpm, beat, playing, onToggle, size, lang,
  goalId, goalLabel, hear, hearLabel, onGoal, onHear, onRandom,
}) {
  return (
    <div className="metro-shell rud-metro sf-dial-col">
      <div
        className="dock metro-face"
        style={{
          borderRadius: "16px 16px 0 0",
          background: "transparent",
          border: "none",
          boxShadow: "none",
        }}
      >
        {stage || land ? null : (
          <RudimentPicks
            landClass={false}
            playing={playing}
            goalId={goalId}
            goalLabel={goalLabel}
            hear={hear}
            hearLabel={hearLabel}
            onGoal={onGoal}
            onHear={onHear}
            showRandom={false}
            onRandom={onRandom}
            lang={lang}
          />
        )}
        <div className="dial-row">
          <Nudge by={-10} bpm={bpm} set={setBpm} min={30} max={260} />
          <Nudge by={-5} bpm={bpm} set={setBpm} min={30} max={260} />
          <MetronomeDial bpm={bpm} setBpm={setBpm} beat={beat} active={playing} onToggle={onToggle} size={size} now subLabel={playing ? "Stop" : "Start"} wheel />
          <Nudge by={5} bpm={bpm} set={setBpm} min={30} max={260} />
          <Nudge by={10} bpm={bpm} set={setBpm} min={30} max={260} />
        </div>
        <RudimentClip land={land} stage={stage} lang={lang} />
      </div>
    </div>
  );
});


export default function RudimentTrainer({ printOpen = false, onPrintClose, stage = false, preset = null }) {
  // Aus der „Heute“-Karte: Rudiment und Tempo vorgeben, Klang/Ziel bleiben wie zuletzt.
  const init = useRef((() => {
    const s = readRudimentSession();
    const want = preset && RUDIMENTS.some((r) => r.id === preset.rud) ? preset.rud : s.sel;
    return {
      ...s,
      sel: rudimentOpen(want) ? want : FREE_RUDIMENT,
      bpm: preset?.bpm ? clamp(preset.bpm, 30, 260) : s.bpm,
    };
  })()).current;
  const [sel, setSel] = useState(init.sel);
  const [bpm, setBpm] = useState(init.bpm);
  const [hear, setHear] = useState(init.hear);
  const [goalId, setGoalId] = useState(init.goalId);
  const [playing, setPlaying] = useState(false);
  const [playT, setPlayT] = useState(-1);
  const [beat, setBeat] = useState(false);
  const [loopN, setLoopN] = useState(0);
  const [leftSec, setLeftSec] = useState(0);
  const [cheer, setCheer] = useState(null); // { i, text, goal } - Motivation am Ende des Ziels
  const [info, setInfo] = useState(false);
  // Mac / iPad quer: zweites Rudiment darunter (Standard: das nächste in der Liste, frei wählbar).
  const pairOn = useExplorer() && !stage;
  const mac = useMac();
  const [pairPin, setPairPin] = useState(null);
  const [alt, setAlt] = useState(false);
  const [playPart, setPlayPart] = useState(0);
  const altRef = useRef(alt); altRef.current = alt;
  const lastCheer = useRef(-1);
  const stopRef = useRef(null);
  const bpmRef = useRef(bpm); bpmRef.current = bpm;
  const hearRef = useRef(hear); hearRef.current = hear;
  const rud = RUDIMENTS.find((r) => r.id === sel) || RUDIMENTS[0];
  usePracticeTrack({ ex: "rudiments", item: rud.id, label: String(rud.label || "").replace(/^\d+\.\s*/, ""), playing, bpm });
  const goal = GOALS.find((g) => g.id === goalId) || GOALS[0];
  const compact = useShortScreen() && !stage;
  const lowLand = useLowLandscape();
  const land = useWideLayout();
  const dialSize = useDialSize();

  useEffect(() => {
    saveSession("rudiments", { sel, bpm, hear, goalId });
  }, [sel, bpm, hear, goalId]);
  useEffect(() => () => stopRef.current?.(), []);
  useEffect(() => {
    if (printOpen && !rudimentOpen(sel)) {
      askUnlock();
      onPrintClose?.();
    }
  }, [printOpen, sel]);
  // Motivation blendet sich nach ein paar Sekunden selbst aus (Antippen schließt sofort)
  useEffect(() => {
    if (!cheer) return undefined;
    const id = window.setTimeout(() => setCheer(null), CHEER_MS);
    return () => window.clearTimeout(id);
  }, [cheer]);

  function stop() {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
    setPlayT(-1);
    setBeat(false);
    setLoopN(0);
    setLeftSec(0);
    setPlayPart(0);
  }

  const stopRefFn = useRef(stop);
  stopRefFn.current = stop;
  const startLoopRef = useRef(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const onToggle = useCallback(() => {
    if (playingRef.current) stopRefFn.current();
    else startLoopRef.current();
  }, []);
  const setInfoToggle = useCallback(() => setInfo((v) => !v), []);
  const closeInfo = useCallback(() => setInfo(false), []);
  const closeCheer = useCallback(() => setCheer(null), []);
  const toggleAlt = useCallback(() => setAlt((v) => !v), []);

  const demo = !isUnlocked();
  const scrubItems = useMemo(() => (demo ? RUDIMENTS.filter((r) => FREE_RUDIMENTS.includes(r.id)) : RUDIMENTS), [demo]);
  const pairRud = (() => {
    if (!pairOn) return null;
    if (pairPin && pairPin !== rud.id && rudimentOpen(pairPin)) return RUDIMENTS.find((r) => r.id === pairPin) || null;
    const pool = scrubItems.length ? scrubItems : RUDIMENTS;
    if (pool.length < 2) return null;
    const at = pool.findIndex((r) => r.id === rud.id);
    return pool[(at + 1) % pool.length];
  })();
  const pairRef = useRef(pairRud); pairRef.current = pairRud;

  function pickPair(id) {
    if (!rudimentOpen(id)) { askUnlock(); return; }
    setPairPin(id);
  }

  // Tauschen: das untere Rudiment wird zum Übe-Rudiment oben, das bisherige rutscht nach unten.
  function swapPair() {
    if (!pairRud) return;
    const was = rud.id;
    pickRud(pairRud.id);
    setPairPin(was);
  }

  const stepAt = Math.max(0, scrubItems.findIndex((r) => r.id === rud.id));
  const stepPrev = stepAt > 0 ? scrubItems[stepAt - 1] : null;
  const stepNext = stepAt >= 0 && stepAt < scrubItems.length - 1 ? scrubItems[stepAt + 1] : null;

  function randomRud() {
    const pool = demo ? scrubItems : RUDIMENTS;
    if (pool.length < 2) return;
    let next = rud.id;
    while (next === rud.id) next = pool[Math.floor(Math.random() * pool.length)].id;
    pickRud(next);
  }

  function pickRud(id) {
    if (!rudimentOpen(id)) { askUnlock(); return; }
    if (id !== sel) stop();
    setSel(id);
    setCheer(null);
    setInfo(false);
  }

  function pulse(when, ctx, stillOn) {
    window.setTimeout(() => {
      if (stillOn && !stillOn()) return;
      setBeat(true);
      window.setTimeout(() => setBeat(false), 80);
    }, beatDelayMs(ctx, when));
  }

  function startLoop() {
    stop();
    setCheer(null);
    const ctx = unlockAudio();
    // „Im Wechsel“: oben und unten abwechselnd, je ein Durchgang.
    const second = pairOn && altRef.current ? pairRef.current : null;
    const parts = second && second.id !== rud.id ? [rud, second] : [rud];
    let part = 0;
    let notes = [];
    let steps = 1;
    let meter = meterPulse(rud.time);
    const usePart = (i) => {
      const r = parts[i];
      notes = (r.notes || []).filter((nt) => !nt.rest);
      steps = rudimentDuration(r);
      meter = meterPulse(r.time);
    };
    usePart(0);
    setPlayPart(0);
    const targetLoops = goal.loops || 0;
    const endAt = goal.sec ? ctx.currentTime + goal.sec : Infinity;
    let cancelled = false;
    let timer = 0;
    let loopsDone = 1;
    const stepSec = () => 60 / Math.max(30, bpmRef.current) / 4;
    const events = () => {
      if (hearRef.current === "click") {
        const ev = [];
        for (let s = 0; s < steps; s += meter.pulse) ev.push({ t: s, kind: "click", down: s % meter.bar < 0.01 });
        return ev;
      }
      const kind = hearRef.current === "hands" ? "stick" : "snare";
      return notes.map((nt) => ({ t: nt.t, kind, nt }));
    };
    let listEv = events();
    if (!listEv.length) listEv = [{ t: 0, kind: "click", down: true }];
    let evIndex = 0;
    let cycleStart = ctx.currentTime + 0.02;
    setLoopN(1);
    if (goal.sec) setLeftSec(goal.sec);

    const finishOk = () => {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timer);
      stopRef.current = null;
      setPlaying(false);
      setPlayT(-1);
      setBeat(false);
      setLeftSec(0);
      const c = pickCheer(getLang(), lastCheer.current);
      lastCheer.current = c.i;
      setCheer({ ...c, goal: goal.label });
    };

    const schedule = () => {
      if (cancelled) return;
      const now = ctx.currentTime;
      if (goal.sec && now >= endAt) {
        finishOk();
        return;
      }
      const horizon = now + 0.16;
      while (!cancelled) {
        const ev = listEv[evIndex];
        const when = cycleStart + ev.t * stepSec();
        if (when >= horizon) break;
        if (goal.sec && when >= endAt) {
          finishOk();
          return;
        }
        if (when >= now - 0.02) {
          if (ev.kind === "click") playClick(ctx, when, ev.down);
          else playOrnament(ctx, ev.nt, when, ev.kind === "stick" ? "stick" : "snare", stepSec());
          const delay = beatDelayMs(ctx, when);
          window.setTimeout(() => { if (!cancelled) setPlayT(ev.t); }, delay);
          if (ev.kind === "click" || Math.abs((ev.t || 0) % meter.pulse) < 0.08) pulse(when, ctx, () => !cancelled);
        }
        evIndex += 1;
        if (evIndex >= listEv.length) {
          evIndex = 0;
          cycleStart += steps * stepSec();
          if (parts.length > 1) {
            part = (part + 1) % parts.length;
            usePart(part);
            const shown = part;
            window.setTimeout(() => { if (!cancelled) setPlayPart(shown); }, beatDelayMs(ctx, cycleStart));
          }
          listEv = events();
          if (!listEv.length) listEv = [{ t: 0, kind: "click", down: true }];
          loopsDone += 1;
          setLoopN(loopsDone);
          if (targetLoops && loopsDone > targetLoops) {
            finishOk();
            return;
          }
        }
      }
      if (goal.sec) setLeftSec(Math.max(0, endAt - ctx.currentTime));
      timer = window.setTimeout(schedule, 25);
    };
    setPlaying(true);
    schedule();
    stopRef.current = () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }
  startLoopRef.current = startLoop;

  const lang = getLang();
  const hearLabel = (HEARS.find((h) => h.id === hear) || HEARS[0]).label;
  const rudIdRef = useRef(rud.id);
  rudIdRef.current = rud.id;
  const pairIdRef = useRef(pairRud && pairRud.id);
  pairIdRef.current = pairRud && pairRud.id;
  const pickRudRef = useRef(pickRud);
  pickRudRef.current = pickRud;
  const pickPairRef = useRef(pickPair);
  pickPairRef.current = pickPair;
  const swapPairRef = useRef(swapPair);
  swapPairRef.current = swapPair;
  const randomRudRef = useRef(randomRud);
  randomRudRef.current = randomRud;
  const onGoal = useCallback((e) => setGoalId(e.target.value), []);
  const onHear = useCallback((e) => setHear(e.target.value), []);
  const onPickRud = useCallback((id) => pickRudRef.current(id), []);
  const onSwap = useCallback(() => swapPairRef.current(), []);
  const onRandom = useCallback(() => randomRudRef.current(), []);
  const onMainSelect = useCallback((e) => {
    const id = Number(e.target.value);
    if (!rudimentOpen(id)) { e.target.value = String(rudIdRef.current); askUnlock(); return; }
    pickRudRef.current(id);
  }, []);
  const onPairSelect = useCallback((e) => {
    const id = Number(e.target.value);
    if (!rudimentOpen(id)) { e.target.value = String(pairIdRef.current); askUnlock(); return; }
    pickPairRef.current(id);
  }, []);
  const scrubNavItems = useMemo(
    () => scrubItems.map((r) => ({ id: r.id, label: r.label, preview: r.label })),
    [scrubItems],
  );
  const scrubIndex = Math.max(0, scrubItems.findIndex((r) => r.id === rud.id));
  const renderRudPreview = useCallback((row) => (
    <div className="rud-scrub-pv">
      <RudimentStaff rud={RUDIMENTS.find((r) => r.id === row.id)} />
    </div>
  ), []);
  const dialPx = land ? dialSize : (lowLand || compact ? 88 : stage ? 152 : 124);
  const liveT = playPart === 0 ? playT : -1;
  const pairT = playPart === 1 ? playT : -1;

  return (
    <div className={(compact ? "rud-wrap rud-tool rud-short sf-land" : "rud-wrap rud-tool sf-land") + (pairRud ? " rud-pair-on" : "")}>
      <RudimentStyles />
      <RudimentMainCard
        info={info}
        onInfo={setInfoToggle}
        onBack={closeInfo}
        rud={rud}
        playingT={liveT}
        lang={lang}
        demo={demo}
        onMainSelect={onMainSelect}
        playing={playing}
        goalSec={goal.sec}
        leftSec={leftSec}
        loopN={loopN}
        goalLoops={goal.loops}
        land={land}
        stage={stage}
        printOpen={printOpen}
        goalId={goalId}
        goalLabel={goal.label}
        hear={hear}
        hearLabel={hearLabel}
        onGoal={onGoal}
        onHear={onHear}
        onRandom={onRandom}
      />
      {pairRud ? (
        <RudimentPairCard
          playing={playing}
          alt={alt}
          playPart={playPart}
          playingT={pairT}
          pairRud={pairRud}
          pairPin={pairPin}
          rudId={rud.id}
          demo={demo}
          lang={lang}
          onPairSelect={onPairSelect}
          onAlt={toggleAlt}
          onSwap={onSwap}
        />
      ) : null}
      {mac ? (
        <RudimentSteps playing={playing} stepPrev={stepPrev} stepNext={stepNext} onPick={onPickRud} lang={lang} />
      ) : null}
      {printOpen || land ? null : (
        <button type="button" className="rud-random" onClick={onRandom}>{t("Zufall")}</button>
      )}
      {cheer ? (
        <RudimentCheer cheer={cheer} bpm={bpm} onClose={closeCheer} lang={lang} />
      ) : null}
      <RudimentMetro
        stage={stage}
        land={land}
        bpm={bpm}
        setBpm={setBpm}
        beat={beat}
        playing={playing}
        onToggle={onToggle}
        size={dialPx}
        lang={lang}
        goalId={goalId}
        goalLabel={goal.label}
        hear={hear}
        hearLabel={hearLabel}
        onGoal={onGoal}
        onHear={onHear}
        onRandom={onRandom}
      />
      {mac ? null : (
      <NavScrub
        items={scrubNavItems}
        index={scrubIndex}
        disabled={playing}
        onPick={onPickRud}
        renderPreview={renderRudPreview}
      />
      )}
      {printOpen && rudimentOpen(sel) ? <FullScreen><PrintDialog sel={sel} onClose={onPrintClose} /></FullScreen> : null}
    </div>
  );
}

const RudimentBack = memo(function RudimentBack({ rud, onBack, lang }) {
  const info = rudimentInfo(rud.id, lang);
  const foot = <div className="rud-back-foot"><button type="button" onClick={onBack}>{t("Zurück")}</button></div>;
  if (!info) return <div className="rud-back"><p>{t("Zu diesem Rudiment liegt noch keine Info.")}</p>{foot}</div>;
  return (
    <div className="rud-back">
      <h3>{t("Was es ist")}</h3>
      <p>{info.what}</p>
      <h3>{t("Name")}</h3>
      <p>{info.name}</p>
      <h3>{t("Herkunft")}</h3>
      <p>{info.origin}</p>
      <h3>{t("Wofür")}</h3>
      <p>{info.use}</p>
      {foot}
    </div>
  );
});
