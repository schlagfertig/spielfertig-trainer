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
