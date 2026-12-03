import { createPortal } from "react-dom";
import { useExplorer } from "./explorer.js";

// Im Seitenleisten-Layout (Mac / iPad quer) liegt der Inhalt in einem Bereich mit
// eigener Ebene. Vollbild-Ansichten (Notenblatt, Vorschau, Drucken) sollen trotzdem
// den ganzen Bildschirm füllen - darum hängen wir sie dort direkt an <body>.
// Auf iPhone / iPad hoch bleibt alles wie bisher an Ort und Stelle.
export function FullScreen({ children }) {
  const explorer = useExplorer();
  if (!explorer || typeof document === "undefined") return children;
  return createPortal(<div className="sfx-portal">{children}</div>, document.body);
}

// Apple-typisches Vollbild-Symbol: zwei Pfeile in gegenüberliegende Ecken (an)
// bzw. zur Mitte (aus). Wird als unaufdringlicher Knopf in der Kopfzeile genutzt.
export function FullScreenIcon({ exit = false }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      {exit ? (
        <>
          <path d="M9 3v6H3" />
          <path d="M9 9 3 3" />
          <path d="M15 21v-6h6" />
          <path d="M15 15l6 6" />
        </>
      ) : (
        <>
          <path d="M8 3H3v5" />
          <path d="M3 3l6 6" />
          <path d="M16 21h5v-5" />
          <path d="M21 21l-6-6" />
        </>
      )}
    </svg>
  );
}
