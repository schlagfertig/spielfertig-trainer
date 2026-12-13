import { loadSession, saveSession } from "./session.js";
import { BEGINNER_KEY, doneSet } from "./beginner.js";

// Fortschritt im Einstieg. Eigene kleine Datei, damit die Startseite ihn lesen kann,
// ohne die Einstiegs-Übung (FirstLesson) mitzuladen.
export function markFirstLessonDone() {
  saveSession("firstLesson", { done: true });
}

// Fortschritt im Einstieg (Schritte 1-5), inkl. alter Speicherung der Ersten Übung.
export function loadBeginnerDone() {
  return doneSet(loadSession(BEGINNER_KEY, {}), !!loadSession("firstLesson", {}).done);
}
