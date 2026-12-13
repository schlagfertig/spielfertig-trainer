// Eingang für geteilte Songabläufe: erkennt einen Link mit #sf-song=… beim Start und beim Wechsel der Adresse.
// Ist Songablauf für dieses Gerät freigegeben, öffnet sich die Ansicht und zeigt „Songablauf importieren?“.
// Sonst erscheint ein kurzer freundlicher Hinweis. Die Sperren (Labs, Vollversion) werden nie umgangen.
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { t } from "./i18n.js";
import { canOpen, PAYWALL_EVENT } from "./demo.js";
import { captureShareLink, takePendingShare } from "./songShare.js";

function Hint({ kind, onClose }) {
  const full = kind === "full";
  return (
    <div className="modal help-modal" onClick={onClose} role="dialog" aria-modal="true" aria-label={t("Songablauf")}>
      <div className="modal-card help-card" onClick={(e) => e.stopPropagation()} style={{ textAlign: "center" }}>
        <div className="modal-head">{t("Songablauf erhalten")}</div>
        <p className="help-lead">
          {full
            ? t("Dieser Songablauf wartet auf dich. Zum Öffnen brauchst du die Vollversion. Danach tippst du den Link einfach noch einmal an.")
            : t("Jemand hat dir einen Songablauf geschickt. Diese Funktion ist hier noch nicht freigeschaltet. Sobald sie da ist, tippst du den Link einfach noch einmal an.")}
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
          {full ? <button type="button" className="play" style={{ textTransform: "none", letterSpacing: "0.02em" }} onClick={() => { onClose(); window.dispatchEvent(new Event(PAYWALL_EVENT)); }}>{t("Volle App ansehen")}</button> : null}
          <button type="button" className="ghost" onClick={onClose}>{t("Schließen")}</button>
        </div>
      </div>
    </div>
  );
}

function showHint(kind) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const close = () => { root.unmount(); host.remove(); };
  root.render(<Hint kind={kind} onClose={close} />);
}

// available: Songablauf ist für dieses Gerät sichtbar (Web: Labs; Store-App: immer, die Vollversion regelt canOpen).
export default function ShareLinkEntry({ open, available }) {
  const ref = useRef({ open, available });
  ref.current = { open, available };
  useEffect(() => {
    function handle() {
      if (!captureShareLink()) return;
      const { open: openView, available: avail } = ref.current;
      if (!avail) { takePendingShare(); showHint("labs"); return; }
      if (!canOpen("songs")) { takePendingShare(); showHint("full"); return; }
      openView("songs");
      window.dispatchEvent(new Event("sf-share-link"));
    }
    handle();
    // Popstate (Hash-Wechsel) setzt die Ansicht zurück; ein Tick später gewinnt der Link.
    const onHash = () => window.setTimeout(handle, 0);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return null;
}
