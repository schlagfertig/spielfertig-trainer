// Songablauf direkt an Schlagfertig Live übergeben (Ein-Tipp-Übergabe, nur in der App).
// Link: schlagfertiglive://import-song?sf-song=<Nutzlast>. Die Nutzlast ist dieselbe wie beim Teilen-Link (encodeSong, Format v1).
// Gibt zurück: "opened" | "missing" (Live nicht installiert) | "unavailable" (Browser/kein Plugin) | "failed".
import { SHARE_PARAM } from "./songShare.js";

export const LIVE_SCHEME = "schlagfertiglive://";
export const LIVE_IMPORT_BASE = "schlagfertiglive://import-song";
export const buildLiveLink = (payload) => `${LIVE_IMPORT_BASE}?${SHARE_PARAM}=${payload}`;

export const isNativeApp = (w = typeof window === "undefined" ? undefined : window) => {
  try { return !!w?.Capacitor?.isNativePlatform?.(); } catch { return false; }
};

// Wichtig: das Modul zurückgeben, nicht das Plugin selbst. Ein Capacitor-Plugin ist ein Proxy; „await plugin“ ruft plugin.then() auf
// und das gibt es nicht („AppLauncher.then() is not implemented“).
const loadAppLauncher = () => import("@capacitor/app-launcher");

export async function openInLive(url, { native = isNativeApp(), load = loadAppLauncher } = {}) {
  if (!native) return "unavailable";
  let launcher;
  try { launcher = (await load())?.AppLauncher; } catch { return "unavailable"; }
  if (!launcher?.canOpenUrl || !launcher?.openUrl) return "unavailable";
  try {
    const can = await launcher.canOpenUrl({ url: LIVE_SCHEME });
    if (!can?.value) return "missing";
  } catch { return "unavailable"; }
  try {
    const r = await launcher.openUrl({ url });
    return r?.completed === false ? "failed" : "opened";
  } catch { return "failed"; }
}
