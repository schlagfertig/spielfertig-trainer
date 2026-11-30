// Maus/Trackpad sauber bedienbar (Mac-App, iPad mit Trackpad, Desktop-Browser).
// Problem: Mit der Maus startet Klicken+Ziehen eine Textmarkierung wie in Word. Wer am SpinDial dreht oder
// zum Scrollen zieht, markiert dabei die halbe App; die blaue Markierung wird bei jeder Bewegung über den
// Glasflächen neu gezeichnet - das wirkt wie Flackern.
// Lösung: Sobald ein Zeiger vom Typ „mouse“ benutzt wird, bekommt <html> die Klasse sf-mouse
// (CSS: keine Markierung, kein Bild-Ziehen außer in Eingabefeldern). Ein Fingertipp nimmt sie sofort wieder weg,
// damit Touch auf iPhone/iPad genau wie bisher funktioniert.

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .sf-selectable';

export function isEditable(el) {
  return !!(el && el.closest && el.closest(EDITABLE));
}

// Reine Entscheidung (testbar): welcher Modus nach einem Zeiger-Ereignis gilt.
export function modeFor(pointerType, current) {
  if (pointerType === "mouse") return "mouse";
  if (pointerType === "touch" || pointerType === "pen") return "touch";
  return current;
}

export function installPointerMode() {
  if (typeof window === "undefined" || window.__sfPointerMode) return;
  window.__sfPointerMode = true;
  const de = document.documentElement;
  let mode = "touch";
  const apply = (next) => {
    if (next === mode) return;
    mode = next;
    de.classList.toggle("sf-mouse", mode === "mouse");
  };
  // Capture-Phase am Fenster: läuft vor allen App-Handlern und vor der Standard-Aktion (Markieren).
  window.addEventListener("pointerdown", (e) => {
    apply(modeFor(e.pointerType, mode));
    if (mode === "mouse" && !isEditable(e.target)) {
      const sel = window.getSelection?.();
      if (sel && !sel.isCollapsed && !isEditable(document.activeElement)) sel.removeAllRanges();
    }
  }, { capture: true, passive: true });
  // Maus bewegt sich (auch ohne Klick): schon vorher umschalten, damit der erste Klick sauber ist.
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" && mode !== "mouse") apply("mouse");
  }, { capture: true, passive: true });
  // Doppelt hält besser: falls die Engine trotzdem eine Markierung beginnt, abbrechen.
  document.addEventListener("selectstart", (e) => {
    if (mode === "mouse" && !isEditable(e.target instanceof Element ? e.target : e.target?.parentElement)) e.preventDefault();
  }, true);
  // Bilder/Logos/Links nicht als „Geisterbild“ mit der Maus herausziehen.
  document.addEventListener("dragstart", (e) => {
    if (mode === "mouse" && !isEditable(e.target instanceof Element ? e.target : null)) e.preventDefault();
  }, true);
}
