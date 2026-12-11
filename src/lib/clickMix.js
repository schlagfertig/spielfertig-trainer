import { playClickLayer } from "./audio.js";
import { loadSession, saveSession } from "./session.js";
import { MID_ACCENT, MID_BOOST, SOFT } from "./timeSig.js";

export const DEFAULT_MIX = {
  advanced: false,
  quarter: 75,
  off: 0,
  sixteenth: 0,
  triplet: 0,
  beat: 85,
  master: 80,
};

export const MIX_LAYERS = [
  { id: "quarter", label: "Viertel", sub: "Grundpuls 1 2 3 4" },
  { id: "off", label: "Offbeat", sub: "das „und“ dazwischen" },
  { id: "sixteenth", label: "16tel e/a", sub: "zwischen den Achteln" },
  { id: "triplet", label: "Triolen", sub: "2 und 3, 1 bleibt Viertel" },
  { id: "beat", label: "BEAT", sub: "betonte 1, anderer Klang" },
  { id: "master", label: "Master", sub: "Lautstärke aller Ebenen" },
];

function pct(n, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function readMix() {
  const s = loadSession("clickMix", DEFAULT_MIX);
  return {
    advanced: !!s.advanced,
    quarter: pct(s.quarter, 75),
    off: pct(s.off, 0),
    sixteenth: pct(s.sixteenth, 0),
    triplet: pct(s.triplet, 0),
    beat: pct(s.beat, 85),
    master: pct(s.master, 80),
  };
}

export function writeMix(mix) {
  saveSession("clickMix", mix);
}

export function layerGain(mix, id) {
  return (pct(mix[id], 0) / 100) * (pct(mix.master, 0) / 100);
}

export function extrasOn(mix) {
  return (mix.off || 0) > 0 || (mix.sixteenth || 0) > 0 || (mix.triplet || 0) > 0;
}

export function createMixClock() {
  let n16 = 0;
  let n3 = 0;
  let t16 = 0;
  let t3 = 0;
  return {
    reset(t0) {
      n16 = 0;
      n3 = 0;
      t16 = t0;
      t3 = t0;
    },
    fill(ctx, horizon, bpm, mix, onQuarter, opts = {}) {
      const beat = 60 / Math.max(30, bpm);
      const barSteps = Math.max(1, Math.round(opts.barSteps || 16));
      // mittlere Betonung (6/8: auf der Vier): Viertel-Ebene dezent lauter
      const midStep = Number.isFinite(opts.midStep) ? opts.midStep : -1;
      const g = (id) => layerGain(mix, id);
      const earliest = ctx.currentTime - 0.02;
      while (t16 < earliest) {
        n16 += 1;
        t16 += beat / 4;
      }
      while (t3 < earliest) {
        n3 += 1;
        t3 += beat / 3;
      }
      while (t16 < horizon) {
        const slot = n16 % 4;
        const bar = n16 % barSteps;
        if (t16 >= earliest) {
          if (g("beat") > 0.008 && bar === 0) playClickLayer(ctx, t16, "beat", g("beat"));
          if (slot === 0 && bar === midStep && opts.eighths && g("quarter") > 0.008) {
            // 6/8 mit „Achtel dazu“: Vier mit dem betonten Klang, Lautstärke folgt der Viertel-Ebene
            playClickLayer(ctx, t16, "beat", g("quarter") * MID_ACCENT);
          } else if (g("quarter") > 0.008 && slot === 0) playClickLayer(ctx, t16, "quarter", g("quarter") * (bar === midStep ? MID_BOOST : 1));
          if (g("off") > 0.008 && slot === 2) playClickLayer(ctx, t16, "off", g("off"));
          if (g("sixteenth") > 0.008 && (slot === 1 || slot === 3)) playClickLayer(ctx, t16, "sixteenth", g("sixteenth"));
          if (slot === 0) onQuarter?.(t16);
        }
        n16 += 1;
        t16 += beat / 4;
      }
      // 6/8 „Achtel dazu“: die Achtel 2, 3, 5, 6 = Triolen des Schlags (punktiertes Viertel).
      // Sind die Triolen schon an, spielt diese Ebene sie – dann nicht doppelt.
      const eighths = !!opts.eighths && g("triplet") <= 0.008;
      while (t3 < horizon) {
        if (t3 >= earliest && n3 % 3 !== 0) {
          if (g("triplet") > 0.008) playClickLayer(ctx, t3, "triplet", g("triplet"));
          else if (eighths && g("quarter") > 0.008) playClickLayer(ctx, t3, "quarter", g("quarter") * SOFT);
        }
        n3 += 1;
        t3 += beat / 3;
      }
    },
  };
}
