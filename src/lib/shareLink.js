// Teilen-Blatt öffnen: in der App über das Capacitor-Plugin, im Browser über navigator.share,
// sonst Link in die Zwischenablage. Gibt zurück: "shared" | "copied" | "cancelled" | "failed".
const isAbort = (e) => e?.name === "AbortError" || /cancel/i.test(String(e?.message || ""));

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* weiter mit Ersatz */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return !!ok;
  } catch { return false; }
}

export async function shareLink({ url, title, text }) {
  const native = typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.();
  if (native) {
    try {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, text, url, dialogTitle: title });
      return "shared";
    } catch (e) {
      if (isAbort(e)) return "cancelled";
      /* Plugin fehlt oder Fehler: weiter mit Ersatz */
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (e) {
      if (isAbort(e)) return "cancelled";
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}
