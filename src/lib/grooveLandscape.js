// Querformat-Sperre für „Eigene Grooves“ (iPhone). Eigene kleine Datei, damit die Startseite sie nutzen kann,
// ohne den ganzen Groove-Bereich mitzuladen.
export function isPhone() {
  return window.matchMedia("(max-width: 699px)").matches;
}

export async function lockGrooveLandscape() {
  if (!isPhone()) return false;
  try {
    if (screen.orientation?.lock) await screen.orientation.lock("landscape");
    return true;
  } catch {
    try {
      await document.documentElement.requestFullscreen?.();
      await screen.orientation.lock("landscape");
      return true;
    } catch {
      return false;
    }
  }
}

export function unlockGrooveLandscape() {
  try { screen.orientation?.unlock?.(); } catch { /* Browser erlaubt es nicht */ }
  try { if (document.fullscreenElement) document.exitFullscreen?.(); } catch { /* ignore */ }
}
