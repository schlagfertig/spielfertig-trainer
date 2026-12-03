import { useEffect, useState } from "react";

// Die Mac-App ist das iPad-Binary: Capacitor.getPlatform() liefert dort "ios".
// Deshalb isiOSAppOnMac bzw. Macintosh ohne Touchscreen. Ein iPad mit Tastatur
// oder Trackpad gibt sich als Macintosh aus, hat aber maxTouchPoints > 1 – das
// zählt hier ausdrücklich nicht als Mac.

export function isMac(win) {
  const w = win || (typeof window !== "undefined" ? window : undefined);
  if (!w || !w.navigator) return false;
  const nav = w.navigator;
  const ua = String(nav.userAgent || "");
  const platform = String(nav.userAgentData?.platform || nav.platform || "");
  const touches = Number(nav.maxTouchPoints) || 0;

  // iPhone und iPad (auch mit Tastatur/Trackpad) nie als Mac werten.
  if (/iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && touches > 1)) return false;

  if (nav.userAgentData?.platform === "macOS") return true;
  if (w.isiOSAppOnMac === true || w.Capacitor?.isiOSAppOnMac === true) return true;

  const macName = /Macintosh|Mac OS X/.test(ua) || /^Mac/i.test(platform);
  if (!macName) return false;
  // Web (Safari am Mac) und iPad-App auf dem Mac: kein Touchscreen.
  return touches <= 1;
}

export function useMac() {
  const [on, setOn] = useState(() => isMac());
  useEffect(() => {
    setOn(isMac());
  }, []);
  return on;
}

export function installMacClass(win) {
  const w = win || (typeof window !== "undefined" ? window : undefined);
  if (!w || !w.document) return;
  const root = w.document.documentElement;
  const apply = () => root.classList.toggle("sf-mac", isMac(w));
  apply();
  return apply;
}
