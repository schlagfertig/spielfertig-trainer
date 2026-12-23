import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
// Die Übungen laden erst beim Öffnen (lib/lazyViews.js).
import { RudimentTrainer, ClickTrainer, PyramidTrainer, StickControl, Lexicon, Archive, RhythmArchive, FirstLesson, NoStick, EtudeDice, Legal, Songablauf, CloudAccount, preloadView, whenViewReady } from "./lib/lazyViews.js";
import { PracticeClip } from "./lib/PracticeClip.jsx";
import { lockGrooveLandscape, unlockGrooveLandscape } from "./lib/grooveLandscape.js";
import { Help } from "./lib/Help.jsx";
import { Welcome } from "./lib/Welcome.jsx";
import { loadBeginnerDone } from "./lib/beginnerDone.js";
import PracticeDiary, { DiaryToast } from "./lib/PracticeDiary.jsx";
import Journal, { JournalBar } from "./lib/Journal.jsx";
import { journalOn } from "./lib/journalStore.js";
import { STEPS as BEGIN_STEPS, nextIndex as beginNext } from "./lib/beginner.js";
import Today from "./lib/Today.jsx";
import { FIRST_SKIP_KEY, hideFirstToday, isFirstHidden } from "./lib/firstSkip.js";
import News, { NewsButton } from "./lib/News.jsx";
import { loadSession, saveSession } from "./lib/session.js";
import { LogoMetronome } from "./lib/LogoMetronome.jsx";
import { SocialLinks } from "./lib/Social.jsx";
import { TileIcon } from "./lib/HomeIcons.jsx";
import { getLang, setLang, t } from "./lib/i18n.js";
import { holdWake } from "./lib/wake.js";
import TesterFeedback, { FeedbackLink } from "./lib/TesterFeedback.jsx";
import GeneralFeedback, { GeneralFeedbackLink } from "./lib/GeneralFeedback.jsx";
import WhatsNew from "./lib/WhatsNew.jsx";
import {
  attachNativeAuthListener,
  handleAuthCallback,
  isAuthCallbackUrl,
  isCloudConfigured,
  stripAuthParamsFromUrl,
} from "./lib/cloudAuth.js";
import { startCloudSyncLifecycle } from "./lib/cloudSync.js";
import { startModal } from "./lib/startModal.js";
import { APP_VERSION } from "./lib/version.js";
import { canOpen, isUnlocked, setUnlocked, fallbackPrice, PAYWALL_EVENT, demoOnNow } from "./lib/demo.js";
import { refreshSandboxStore } from "./lib/storeEnv.js";
import { Access } from "./lib/Access.jsx";
import { loadStoreInfo, refreshEntitlement, watchEntitlement } from "./lib/iap.js";
import { DemoPaywall } from "./lib/Paywall.jsx";
import { AudioOffsetControl } from "./lib/AudioOffsetControl.jsx";
import { HOME_SPLIT_MQ } from "./lib/homeLayout.js";
import { useExplorer, EXPLORER_ITEMS, LABS_ITEMS } from "./lib/explorer.js";
import { labsOn } from "./lib/labs.js";
import ShareLinkEntry from "./lib/ShareLinkEntry.jsx";
import { FullScreenIcon } from "./lib/FullScreen.jsx";
import HomeTiles from "./lib/HomeTiles.jsx";
// Lexikon-Stylesheet im Haupt-Stylesheet lassen (das Lexikon selbst lädt erst beim Öffnen) - so bleibt die Reihenfolge der Regeln gleich.
import "./styles-lexicon.css";

const FLAG_EN = (
  <svg viewBox="0 0 60 30" width="30" height="30" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <clipPath id="uj-t"><path d="M30,15h30v15zv15h-30zh-30v-15zv-15h30z" /></clipPath>
    <path d="M0,0v30h60v-30z" fill="#012169" />
    <path d="M0,0L60,30M60,0L0,30" stroke="#fff" strokeWidth="6" />
    <path d="M0,0L60,30M60,0L0,30" clipPath="url(#uj-t)" stroke="#C8102E" strokeWidth="4" />
    <path d="M30,0v30M0,15h60" stroke="#fff" strokeWidth="10" />
    <path d="M30,0v30M0,15h60" stroke="#C8102E" strokeWidth="6" />
  </svg>
);
const FLAG_DE = (
  <svg viewBox="0 0 5 3" width="30" height="30" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0,0h5v1h-5z" fill="#000" />
    <path d="M0,1h5v1h-5z" fill="#DD0000" />
    <path d="M0,2h5v1h-5z" fill="#FFCE00" />
  </svg>
);

// Beim Antippen oder Überfahren schon die Übung laden: bis der Finger loslässt oder der Übergang startet, ist sie meist da.
const pre = (id) => ({ onPointerDown: () => preloadView(id), onPointerEnter: () => preloadView(id) });

const META = {
  first: { title: "Einstieg", help: "home" },
  nostick: { title: "No-Stick-Challenge", help: "home" },
  dice: { title: "Rudiment-Würfel", help: "dice" },
  diary: { title: "Übe-Tagebuch", help: "diary" },
  rudiments: { title: "Rudiments", help: "rudiments" },
  click: { title: "Click-Trainer", help: "click" },
  pyramid: { title: "Rhythmuspyramide", help: "pyramid" },
  stick: { title: "Hand Control", help: "stick" },
  archive: { title: "Noten", help: "archive" },
  rhythm: { title: "Eigene Grooves", help: "grooves" },
  lexicon: { title: "Lexikon", help: "home" },
  songs: { title: "Songablauf", help: "home" },
  impressum: { title: "Impressum", help: "home" },
  datenschutz: { title: "Datenschutz", help: "home" },
  news: { title: "Neuigkeiten", help: "home" },
  zugang: { title: "Mein Zugang", help: "home" },
  account: { title: "Konto & Sync", help: "home" },
};

function viewFromPath() {
  try {
    const p = (window.location.pathname || "/").replace(/\/+$/, "") || "/";
    if (p === "/impressum") return "impressum";
    if (p === "/datenschutz") return "datenschutz";
  } catch { /* ignore */ }
  return "home";
}

export default function App() {
  const [view, setView] = useState(viewFromPath);
  // Große Bildschirme (Mac, iPad quer): Seitenleiste links, Übung rechts („Explorer“).
  const explorer = useExplorer();
  const [paneView, setPaneView] = useState(view);
  // Phasen: in = gleitet herein, idle = Ruhelage, out = gleitet zur Leiste, pre = neue Ansicht ist
  // gebaut, aber noch unsichtbar (der Aufbau fällt so nicht in die sichtbare Bewegung).
  const [panePhase, setPanePhase] = useState("in");
  const panePhaseRef = useRef(panePhase);
  panePhaseRef.current = panePhase;
  useEffect(() => {
    if (!explorer) { setPaneView(view); return undefined; }
    // Zurück zur schon gezeigten Ansicht, noch während sie ausblendet: wieder einblenden statt unsichtbar bleiben.
    if (view === paneView) { if (panePhaseRef.current === "out") setPanePhase("in"); return undefined; }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Schnelles zweites Tippen vor dem Einblenden: die unsichtbare Ansicht nicht kurz aufblitzen lassen.
    const hidden = panePhaseRef.current === "pre";
    if (!hidden) setPanePhase("out");
    const t1 = window.setTimeout(() => {
      setPaneView(view);
      setPanePhase("pre");
    }, hidden ? 0 : reduced ? 120 : 200);
    return () => window.clearTimeout(t1);
  }, [view, explorer, paneView]);
  useEffect(() => {
    if (panePhase !== "pre") return undefined;
    // Erst nach zwei Frames einblenden: Aufbau und erstes Layout sind dann schon durch.
    let r2 = 0;
    const r1 = window.requestAnimationFrame(() => { r2 = window.requestAnimationFrame(() => setPanePhase("in")); });
    return () => { window.cancelAnimationFrame(r1); window.cancelAnimationFrame(r2); };
  }, [panePhase]);
  // Journal für alle: „Übe-Tagebuch“ ist jetzt das Journal mit Hausaufgaben und Karteikasten.
  const journal = useRef(journalOn()).current;
  useEffect(() => {
    const practice = ["rudiments", "click", "pyramid", "stick", "rhythm", "first", "nostick", "dice", "songs"].includes(view);
    if (!practice) return undefined;
    return holdWake();
  }, [view]);
  const [printOpen, setPrintOpen] = useState(false);
  const [stage, setStage] = useState(false);
  // Hand Control in der Seitenleisten-Ansicht: In-App-Vollbild (Leiste aus, ganze Breite).
  const [hcFull, setHcFull] = useState(false);
  const [unlocked, setUnlockedState] = useState(isUnlocked);
  const [paywall, setPaywall] = useState(false);
  // Anpassen-Modus der Startseite (Einstieg und Tagesquest sind dann ausgeblendet).
  const [homeEdit, setHomeEdit] = useState(false);
  const [storePrice, setStorePrice] = useState(null);
  const [storeSub, setStoreSub] = useState({ product: null, price: null });
  useEffect(() => {
    const onPay = () => setPaywall(true);
    window.addEventListener(PAYWALL_EVENT, onPay);
    return () => window.removeEventListener(PAYWALL_EVENT, onPay);
  }, []);
  // Native Hülle: Kauf beim Start prüfen. Preis neu, wenn das Kauf-Blatt aufgeht.
  useEffect(() => {
    let stop = false;
    refreshSandboxStore().then(() => refreshEntitlement()).then(() => { if (!stop) setUnlockedState(isUnlocked()); });
    return () => { stop = true; };
  }, []);
  // Käufe und eingelöste Codes sofort freischalten: Store-Event und Zurückkehren in die App prüfen neu.
  useEffect(() => watchEntitlement(() => setUnlockedState(isUnlocked())), []);
  useEffect(() => {
    let stop = false;
    loadStoreInfo().then((info) => {
      if (stop) return;
      setStorePrice(info.price || null);
      setStoreSub({ product: info.sub || null, price: info.subPrice || null });
    });
    return () => { stop = true; };
  }, [paywall]);
  // Startwerte für ein Modul, wenn es aus der „Heute“-Karte geöffnet wird (sonst null = eigene Werte).
  const [preset, setPreset] = useState(null);
  // Hand Control startet immer in der Fokus-Ansicht (aktuelle Übung groß, nächste als Vorschau).
  // Der frühere Schalter „Fokus + Preview“ ist weg - seine gemerkte Einstellung (sf.v1.stick) einmalig aufräumen.
  useEffect(() => {
    try { localStorage.removeItem("sf.v1.stick"); } catch { /* Speicher nicht verfügbar */ }
  }, []);
  const [lang, setLangState] = useState(getLang);
  const viewRef = useRef(view);
  viewRef.current = view;
  const openSeq = useRef(0);
  // Scroll-Position der Startseite (beim Verlassen gemerkt, bei der Rückkehr wiederhergestellt).
  const homeScrollRef = useRef(0);
  const menuRef = useRef(null);
  // Einstieg (Erste Übung + Folgeübungen): nächster offener Schritt, -1 = alle geschafft.
  const beginDone = loadBeginnerDone();
  const beginIdx = beginNext(beginDone);
  const beginStep = BEGIN_STEPS[beginIdx];
  // Einmaliger Hinweis auf „Neuigkeiten“ - erst nachdem die Begrüßung (Welcome) geschlossen ist.
  const [welcomeOpen, setWelcomeOpen] = useState(() => !loadSession("welcomeSeen", {}).seen);
  // „Nicht heute“: Karte „Erste Übung starten“ bis Tagesende ausblenden (gespeichert: nur der Tag).
  // Der Tag wird bei jedem Rendern neu verglichen - nach Mitternacht ist die Karte wieder da.
  // Höchstens ein Start-Popup pro App-Start (Erfolg > Test-Feedback-Frage > „Neu in Schlagfertig“), nur beim Öffnen
  // auf der Startseite nach der Begrüßung - nie während oder nach einer Übung (startModal.js).
  const openedOnHome = useRef(view === "home");
  if (view !== "home") openedOnHome.current = false;
  const [startPick, setStartPick] = useState(null);
  const startPicked = useRef(false);
  useEffect(() => {
    if (view !== "home" || welcomeOpen || startPicked.current) return;
    startPicked.current = true;
    setStartPick(startModal({ onHome: openedOnHome.current }));
  }, [view, welcomeOpen]);
  const [firstSkip, setFirstSkip] = useState(() => loadSession(FIRST_SKIP_KEY, {}));
  const [firstLeaving, setFirstLeaving] = useState(false);
  const [, setTick] = useState(0);
  const firstHidden = isFirstHidden(firstSkip);
  useEffect(() => {
    // App kommt nach Stunden aus dem Hintergrund zurück: Tag neu prüfen.
    const onVis = () => { if (!document.hidden) setTick((n) => n + 1); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  function skipFirstToday() {
    if (firstLeaving) return;
    const done = () => {
      const next = hideFirstToday();
      saveSession(FIRST_SKIP_KEY, next);
      setFirstSkip(next);
      setFirstLeaving(false);
      // Fokus nicht ins Leere fallen lassen: zur „Heute“-Karte (nächster Vorschlag).
      window.requestAnimationFrame(() => document.querySelector(".today-seg .on")?.focus({ preventScroll: true }));
    };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { done(); return; }
    // Karte erst weich zusammenklappen (Höhe, Abstand, Deckkraft), dann entfernen - kein Sprung.
    setFirstLeaving(true);
    window.setTimeout(done, 300);
  }

  function switchLang() {
    const next = lang === "de" ? "en" : "de";
    setLang(next);
    setLangState(next);
  }

  function homeIsSplit() {
    return !!window.matchMedia?.(HOME_SPLIT_MQ).matches;
  }

  function rememberHomeScroll() {
    if (viewRef.current !== "home") return;
    if (homeIsSplit() && menuRef.current) homeScrollRef.current = menuRef.current.scrollTop || 0;
    else homeScrollRef.current = window.scrollY || 0;
  }

  function goHome() {
    openSeq.current += 1; // ein noch ladendes „Öffnen“ verwerfen
    setPrintOpen(false);
    setStage(false);
    setHcFull(false);
    setView("home");
    try {
      if (window.location.pathname !== "/") {
        window.history.pushState({ sf: "home" }, "", "/");
      }
    } catch { /* ignore */ }
  }

  function back() {
    if (printOpen) { setPrintOpen(false); return; }
    if (hcFull) { setHcFull(false); return; }
    if (stage) { setStage(false); return; }
    if (window.history.state?.sf) window.history.back();
    else goHome();
  }

  // Optionales Cloud-Konto: Auth-Rücksprung (Web PKCE/Hash oder iOS de.schlagfertig.app://auth-callback)
  // verarbeiten, ohne bestehende Parameter (#sf-song=...) zu stören. Ohne Env-Vars ein no-op.
  useEffect(() => {
    if (!isCloudConfigured()) return undefined;
    let alive = true;
    let detach = () => {};
    async function processCallback(rawUrl, cleanBrowser) {
      if (!isAuthCallbackUrl(rawUrl)) return;
      const res = await handleAuthCallback(rawUrl);
      if (cleanBrowser) {
        try {
          const clean = stripAuthParamsFromUrl(rawUrl);
          if (clean !== rawUrl) window.history.replaceState(window.history.state, "", clean);
        } catch { /* ignore */ }
      }
      if (alive && res.handled) setView("account");
    }
    try { processCallback(window.location.href, true); } catch { /* ignore */ }
    attachNativeAuthListener((url) => processCallback(url, false)).then((off) => {
      if (alive) detach = off;
      else off();
    });
    return () => { alive = false; detach(); };
  }, []);

  // Optionales Cloud-Konto (Schritt 3): automatischer Abgleich beim Start, Login, Vordergrund & Online.
  useEffect(() => startCloudSyncLifecycle(), []);

  function open(next, nextPreset = null) {
    if (!canOpen(next)) { setPaywall(true); return; }
    rememberHomeScroll();
    // Die Querformat-Sperre braucht den Fingertipp - deshalb sofort, nicht erst nach dem Laden.
    if (next === "rhythm") lockGrooveLandscape();
    else unlockGrooveLandscape();
    // Ist die Übung schon geladen (Normalfall), läuft alles sofort wie bisher. Sonst bleibt die alte Ansicht
    // stehen, bis die neue Datei da ist - so blitzt kein leerer Platzhalter auf. Ein späterer Tipp gewinnt.
    const seq = ++openSeq.current;
    whenViewReady(next, () => { if (seq === openSeq.current) show(next, nextPreset); });
  }

  function show(next, nextPreset) {
    const preset = nextPreset && typeof nextPreset === "object" && !("nativeEvent" in nextPreset) ? nextPreset : null;
    setPreset(preset);
    setPrintOpen(false);
    setStage(false);
    setHcFull(false);
    setView(next);
    try {
      const path = next === "impressum" ? "/impressum"
        : next === "datenschutz" ? "/datenschutz"
        : "/";
      window.history.pushState({ sf: next }, "", path);
    } catch { /* ignore */ }
  }

  // Ansichtswechsel ist kein Seitenwechsel: ohne Zurücksetzen erbt die neue Ansicht die
  // Scroll-Position der Startseite (z. B. Rudiments öffnet halb gescrollt, Zurück-Knopf weg).
  // Jede Ansicht beginnt oben; die Startseite kehrt dorthin zurück, wo man sie verlassen hat.
  // Läuft als Layout-Effekt vor den normalen Effekten der Ansicht - deren eigenes Scrollen
  // (z. B. Hand Control: aktuelle Übung unter die Kopfzeile) gewinnt also weiterhin.
  useLayoutEffect(() => {
    try {
      if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
      if (view === "home" && homeIsSplit() && menuRef.current) {
        window.scrollTo(0, 0);
        menuRef.current.scrollTop = homeScrollRef.current || 0;
      } else {
        window.scrollTo(0, view === "home" ? homeScrollRef.current : 0);
      }
    } catch { /* ignore */ }
  }, [view]);

  useEffect(() => {
    function onPop() {
      if (printOpen) { setPrintOpen(false); return; }
      const next = viewFromPath();
      openSeq.current += 1;
      rememberHomeScroll();
      setPrintOpen(false);
      setStage(false);
      setHcFull(false);
      setView(next);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [printOpen]);

  // Vollbild nur in der Seitenleisten-Ansicht von Hand Control; Esc beendet es
  // (offene Dialoge behalten ihr eigenes Esc).
  useEffect(() => {
    if (!explorer || view !== "stick") setHcFull(false);
  }, [explorer, view]);
  useEffect(() => {
    if (!hcFull) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setHcFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hcFull]);

  // Startseite: Scroll-Richtung verfolgen. Runter = Sprache/„!“/„?“ ausblenden, hoch oder ganz oben = wieder zeigen.
  // „scrolled“ sperrt außerdem das Logo-Metronom (Easter Egg), damit es beim Scrollen nicht aus Versehen aufgeht.
  const [helpHidden, setHelpHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (view !== "home") { setHelpHidden(false); setScrolled(false); return undefined; }
    const mq = window.matchMedia?.(HOME_SPLIT_MQ);
    let last = 0;
    let raf = 0;
    const splitNow = () => !!mq?.matches;
    const readY = () => {
      if (splitNow() && menuRef.current) return Math.max(0, menuRef.current.scrollTop || 0);
      return Math.max(0, window.scrollY || 0);
    };
    const update = () => {
      raf = 0;
      const y = readY();
      // Geteilt: Logo steht links fest, Kacheln scrollen rechts - Easter Egg nicht sperren.
      setScrolled(splitNow() ? false : y > 24);
      if (y < 40) setHelpHidden(false);
      else if (y > last + 6) setHelpHidden(true);
      else if (y < last - 6) setHelpHidden(false);
      else return; // kleine Zitterbewegungen ignorieren, Bezugspunkt behalten
      last = y;
    };
    const onScroll = () => { if (!raf) raf = window.requestAnimationFrame(update); };
    const bind = () => {
      window.removeEventListener("scroll", onScroll);
      menuRef.current?.removeEventListener("scroll", onScroll);
      if (splitNow() && menuRef.current) menuRef.current.addEventListener("scroll", onScroll, { passive: true });
      else window.addEventListener("scroll", onScroll, { passive: true });
      last = readY();
      update();
    };
    bind();
    mq?.addEventListener?.("change", bind);
    return () => {
      window.removeEventListener("scroll", onScroll);
      menuRef.current?.removeEventListener("scroll", onScroll);
      mq?.removeEventListener?.("change", bind);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [view]);

  useEffect(() => {
    if (view === "home") return undefined;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    function onStart(e) {
      const t = e.changedTouches?.[0];
      if (!t) return;
      if (t.clientX > 32) return;
      // offene Dialoge (z. B. Noten-Vollbild, Vorschau) haben eigene Gesten - kein Zurück-Wischen
      if (document.querySelector('[aria-modal="true"]')) return;
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
    }
    function onMove(e) {
      if (!tracking) return;
      const t = e.changedTouches?.[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      if (dx > 72 && dy < 56) {
        tracking = false;
        back();
      }
    }
    function onEnd() {
      tracking = false;
    }
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [view, stage, printOpen]);

  function go(next) {
    if (!canOpen(next)) { setPaywall(true); return; }
    open(next);
  }
  function cta(next) {
    return canOpen(next) ? t("Öffnen") : t("Volle App");
  }

  const firstBlock = firstHidden ? null : (
          <div className={firstLeaving ? "first-wrap leaving" : "first-wrap"}>
            <div className="first-inner">
              <button className="card has-icon" style={{ width: "100%", borderColor: "#5cc8b8" }} {...pre("first")} onClick={() => open("first")}>
                <TileIcon name="first" />
                <div className="card-kicker">
                  {beginIdx < 0 ? t("Nochmal")
                    : `${t(beginIdx === 0 ? "Loslegen" : "Weiter")} · ${t("Schritt {n} von {total}", { n: beginIdx + 1, total: BEGIN_STEPS.length })}`}
                </div>
                <div className="card-title">{beginIdx < 0 ? t("Einstieg wiederholen") : beginIdx === 0 ? t("Erste Übung starten") : t(beginStep.title)}</div>
                <div className="card-lead">{beginIdx < 0 ? t("Alle 5 Schritte geschafft - such dir eine Übung aus und spiel sie nochmal.") : t(beginStep.lead)}</div>
                <div className="bg-progress is-card" aria-hidden="true">
                  {BEGIN_STEPS.map((x, i) => <span key={x.id} className={`${beginDone.has(x.id) ? "is-done" : ""}${i === beginIdx ? " is-cur" : ""}`} />)}
                </div>
                <div className="card-go">Start</div>
              </button>
              {/* eigener Knopf neben (nicht in) der Karte - Knöpfe dürfen nicht verschachtelt sein */}
              <button type="button" className="first-skip" onClick={skipFirstToday} aria-label={t("Erste Übung für heute ausblenden")}>{t("Nicht heute")}</button>
              {/* Bonus (zählt nicht zum Fortschritt): kleiner Link unter der Einstieg-Karte, verschwindet mit „Nicht heute“ */}
              <button type="button" className="ns-link" {...pre("nostick")} onClick={() => open("nostick")}>
                <span aria-hidden="true">🥄</span> {t("Bonus: No-Stick-Challenge")} <span className="ns-link-go" aria-hidden="true">›</span>
              </button>
            </div>
          </div>
        );

  // Kacheln der Startseite (Standard-Reihenfolge). Sortierung, Kurzansicht und Anpassen-Modus: lib/HomeTiles.jsx.
  // „locked“: Zugang nur mit Vollversion - dann zeigt auch die Kurzansicht das Schloss.
  const homeTiles = [
    { id: "rudiments", pre: pre("rudiments"), onClick: () => open("rudiments"), kicker: t("Üben"), title: "Rudiments",
      lead: unlocked
        ? t("Hier die 40 berühmten International Drum Rudiments, die von der Percussive Arts Society seit 42 Jahren kuratiert werden.")
        : t("6 gratis · 40 in der Vollversion"),
      go: t("Öffnen"), locked: !canOpen("rudiments") },
    { id: "dice", pre: pre("dice"), onClick: () => go("dice"), kicker: `${t("Neu")} · Rudiment`, title: t("Rudiment-Würfel"),
      lead: unlocked
        ? t("Würfel dir aus den 40 Rudiments deine eigene Übung - jedes Mal neu, Takt für Takt.")
        : t("6 gratis · 40 in der Vollversion"),
      go: cta("dice"), locked: !canOpen("dice") },
    { id: "click", pre: pre("click"), onClick: () => open("click"), kicker: "Tempo", title: t("Click-Trainer"),
      lead: unlocked
        ? (getLang() === "en" ? "Hold your tempo, get rock-solid … now even without a click." : "Halte dein Tempo, werde „clickfest“ … jetzt auch ohne Click.")
        : t("Takte ohne Click: Vollversion"),
      go: t("Öffnen"), locked: !canOpen("click") },
    { id: "pyramid", pre: pre("pyramid"), onClick: () => go("pyramid"), kicker: "Subdivision", title: t("Rhythmuspyramide"),
      lead: t("Von 4teln bis 32teln: Übe deine Pulskontrolle und wechsle sauber zwischen den Unterteilungen."),
      go: cta("pyramid"), locked: !canOpen("pyramid") },
    { id: "stick", pre: pre("stick"), onClick: () => go("stick"), kicker: t("Technik"), title: t("Hand Control"),
      lead: t("Stärke deine schwache Hand, übe saubere Wechsel und halte das Tempo."),
      go: cta("stick"), locked: !canOpen("stick") },
    { id: "diary", cls: "dy-card", onClick: () => open("diary"), kicker: `${t("Neu")} · ${t("Fortschritt")}`, title: journal ? t("Journal") : t("Übe-Tagebuch"),
      lead: journal ? t("Tagebuch, Hausaufgaben und Karteikasten - alles für dein Üben an einem Ort.") : t("Deine Übezeit zählt automatisch mit - ab 30 Sekunden am Stück. Mit Monatsauswertung und deinen Top 3."),
      go: t("Öffnen"), locked: !canOpen("diary") },
    { id: "lexicon", pre: pre("lexicon"), onClick: () => open("lexicon"), kicker: t("Nachschlagen"), title: t("Lexikon"),
      lead: t("Manche Begriffe verwirren dich? Schlag nach!"),
      go: t("Öffnen"), locked: !canOpen("lexicon") },
    { id: "rhythm", pre: pre("rhythm"), onClick: () => go("rhythm"), kicker: t("Groove"), title: t("Eigene Grooves"),
      lead: t("Entwirf deinen eigenen Groove und übe ihn, bis er sitzt."),
      go: cta("rhythm"), locked: !canOpen("rhythm") },
    { id: "archive", pre: pre("archive"), onClick: () => go("archive"), kicker: t("Eigene Blätter"), title: t("Noten"),
      lead: t("Lade deine Notenblätter hoch, füge Notizen hinzu und nimm sie überall hin mit."),
      go: cta("archive"), locked: !canOpen("archive") },
    ...(labsOn() || demoOnNow() ? [
      { id: "songs", pre: pre("songs"), onClick: () => go("songs"), kicker: demoOnNow() ? "Song" : "Labs · Song", title: t("Songablauf"),
        lead: t("Tipp die Struktur eines Songs mit, während du ihn hörst: Teile, Takte und Notizen für deinen Drumpart."),
        go: cta("songs"), locked: !canOpen("songs") },
    ] : []),
  ];

  if (view === "home" && !explorer) {
    return (
      <div className={`page home${scrolled ? " is-scrolled" : ""}${homeEdit ? " is-editing" : ""}`}>
      {paywall && (
        <DemoPaywall
          price={storePrice}
          sub={storeSub.product}
          subPrice={storeSub.price}
          onOpenLegal={(topic) => { setPaywall(false); open(topic); }}
          onClose={() => setPaywall(false)}
          onUnlock={() => { setUnlocked(true); setUnlockedState(true); setPaywall(false); }}
        />
      )}
        <div className={helpHidden ? "home-help is-hidden" : "home-help"}>
          <button type="button" className="help-dot lang-flag" onClick={switchLang} aria-label={lang === "de" ? "Switch to English" : "Auf Deutsch umschalten"}>{lang === "de" ? FLAG_EN : FLAG_DE}</button>
          <div className="home-help-col">
            <Help topic="home" />
            <NewsButton />
          </div>
        </div>
        <div className="home-stage">
        <header className="hero">
          <LogoMetronome locked={scrolled} />
          {/* Das runde Logo zeigt schon „schlagfertig‽ · Zeit für guten Sound“ - darunter der Untertitel. */}
          <h1 className="app-logo" aria-label={`Schlagfertig‽ - ${t("Drums lernen - Schlag für Schlag")}`}>
            <span className="app-logo-sub" aria-hidden="true">{t("Drums lernen - Schlag für Schlag")}</span>
          </h1>
          {!unlocked && <p className="app-price" style={{ margin: "6px 0 0", color: "#5cc8b8", font: "800 15px Figtree, sans-serif", letterSpacing: "0.02em" }}>{t("Demo")} · {t("volle App")} {storePrice || fallbackPrice(lang)}</p>}
        </header>
        <div className="home-menu" ref={menuRef}>
        {firstBlock}
        <Today onOpen={open} />
        <HomeTiles onEditChange={setHomeEdit} tiles={homeTiles} />
        <AudioOffsetControl />
        <footer className="foot">
          <div className="foot-copy">Copyright by Thomas Schuster</div>
          <div className="foot-copy">Version {APP_VERSION}</div>
          <SocialLinks />
          <div className="foot-links">
            {/* Store/native: ein Knopf „Mein Zugang“ (Status, Kaufen, Wiederherstellen). Web ohne Mein Zugang: Fußzeile unverändert. */}
            {demoOnNow() ? (
              <button type="button" className="foot-link" onClick={() => open("zugang")}>{t("Mein Zugang")}</button>
            ) : (
              <button type="button" className="foot-link" onClick={() => setPaywall(true)}>{t("Vollversion")}</button>
            )}
            <button type="button" className="foot-link" onClick={() => open("account")}>{t("Konto & Sync")}</button>
            <button type="button" className="foot-link" onClick={() => open("impressum")}>{t("Impressum")}</button>
            <button type="button" className="foot-link" onClick={() => open("datenschutz")}>{t("Datenschutz")}</button>
            <GeneralFeedbackLink />
            <FeedbackLink />
          </div>
        </footer>
        </div>
        </div>
        <Welcome onClose={() => setWelcomeOpen(false)} />
        <DiaryToast />
        <TesterFeedback pick={startPick} />
        <ShareLinkEntry open={open} available={labsOn() || demoOnNow()} />
        <GeneralFeedback />
        {startPick === "whatsnew" ? <WhatsNew onOpen={open} onClose={() => setStartPick(null)} onNews={() => { setStartPick(null); open("news"); }} /> : null}
      </div>
    );
  }

  function renderToolPage(v) {
  const meta = journal && v === "diary" ? { title: "Journal", help: "journal" } : META[v] || META.rudiments;
  return (
    <div className={`page tool view-${v}${stage ? " stage" : ""}`}>
      {paywall && (
        <DemoPaywall
          price={storePrice}
          sub={storeSub.product}
          subPrice={storeSub.price}
          onOpenLegal={(topic) => { setPaywall(false); open(topic); }}
          onClose={() => setPaywall(false)}
          onUnlock={() => { setUnlocked(true); setUnlockedState(true); setPaywall(false); }}
        />
      )}
      <header className="top">
        <div className="top-row">
          {stage && !printOpen ? (
            <button className="ghost top-back" onClick={() => setStage(false)}>{t("Zurück")}</button>
          ) : explorer ? null : (
            <button className="ghost top-back" onClick={back}>{t("Zurück")}</button>
          )}
          <div className="top-right">
            {v === "rudiments" && !stage && !printOpen && (
              <button className="ghost" onClick={() => setPrintOpen(true)}>{t("Drucken")}</button>
            )}
            {/* Fokus-Mode (früher „Übepad“): gleicher Name in beiden Zuständen, an = türkis gefüllt + aria-pressed */}
            {v === "rudiments" && !printOpen && (
              <button
                type="button"
                className={stage ? "ghost on" : "ghost"}
                aria-pressed={stage}
                title={t("Notation groß, weniger Bedienelemente.")}
                onClick={() => setStage((v) => !v)}
              >{t("Fokus-Mode")}</button>
            )}
            {explorer && v === "stick" && !printOpen && (
              <button
                type="button"
                className={hcFull ? "ghost sfx-full-btn on" : "ghost sfx-full-btn"}
                aria-pressed={hcFull}
                aria-label={hcFull ? t("Vollbild beenden") : t("Vollbild")}
                title={hcFull ? t("Vollbild beenden") : t("Vollbild")}
                onClick={() => setHcFull((on) => !on)}
              >
                <FullScreenIcon exit={hcFull} />
              </button>
            )}
            {!stage && !printOpen && v !== "first" && v !== "nostick" && v !== "impressum" && v !== "datenschutz" && v !== "news" && v !== "zugang" && v !== "account" && <Help topic={meta.help} />}
          </div>
        </div>
        <div className="top-title">{t(printOpen && v === "rudiments" ? "Drucken" : meta.title)}</div>
        {journal && !printOpen && v !== "stick" ? <JournalBar view={v} unlocked={unlocked} /> : null}
      </header>
      <main className="main">
        <Suspense fallback={null}>
        {v === "first" ? <FirstLesson key={preset?.step || "next"} onHome={goHome} onOpen={open} preset={preset} />
          : v === "nostick" ? <NoStick onHome={goHome} onOpen={open} />
          : v === "dice" ? <EtudeDice />
          : v === "diary" ? (journal ? <Journal onOpen={open} /> : <PracticeDiary />)
          : v === "impressum" ? <Legal topic="impressum" onOpen={open} />
          : v === "datenschutz" ? <Legal topic="datenschutz" onOpen={open} />
          : v === "news" ? <News />
          : v === "zugang" ? <Access onChange={() => setUnlockedState(isUnlocked())} price={storePrice} sub={storeSub.product} subPrice={storeSub.price} onOpenLegal={open} />
          : v === "account" ? <CloudAccount />
          : v === "click" ? <ClickTrainer preset={preset} />
          : v === "pyramid" ? <PyramidTrainer preset={preset} />
          : v === "stick" ? <StickControl preset={preset} wide={explorer && hcFull} />
          : v === "archive" ? <Archive />
          : v === "lexicon" ? <Lexicon preset={preset} />
          : v === "rhythm" ? <RhythmArchive />
          : v === "songs" ? <Songablauf />
          : <RudimentTrainer printOpen={printOpen} onPrintClose={() => setPrintOpen(false)} stage={stage} preset={preset} />}
        </Suspense>
      <DiaryToast />
      <TesterFeedback />
      <ShareLinkEntry open={open} available={labsOn() || demoOnNow()} />
      <GeneralFeedback />
      {/* Eigene Grooves: Clip-Knopf sitzt dort im Layout unter dem Notenbild (RhythmArchive). */}
      {["rudiments", "pyramid", "stick"].includes(v) && !printOpen ? <PracticeClip title={t(meta.title)} view={v} /> : null}
      </main>
    </div>
  );
  }

  // ---------- Explorer (Mac, iPad quer) ----------
  function pick(id, e) {
    if (id === view) return;
    if (id !== "home" && !canOpen(id)) { setPaywall(true); return; }
    e?.currentTarget?.blur?.();
    if (id === "home") goHome(); else open(id);
  }
  const todayPane = (
    <div className="page sfx-today">
      <h2 className="sfx-today-title">{t("Heute")}</h2>
      <div className="sfx-today-grid">
        {firstBlock}
        <Today onOpen={open} />
      </div>
      <AudioOffsetControl />
      <footer className="foot">
        <div className="foot-copy">Copyright by Thomas Schuster · Version {APP_VERSION}</div>
        <SocialLinks />
        <div className="foot-links">
            {/* Store/native: ein Knopf „Mein Zugang“ (Status, Kaufen, Wiederherstellen). Web ohne Mein Zugang: Fußzeile unverändert. */}
            {demoOnNow() ? (
              <button type="button" className="foot-link" onClick={() => open("zugang")}>{t("Mein Zugang")}</button>
            ) : (
              <button type="button" className="foot-link" onClick={() => setPaywall(true)}>{t("Vollversion")}</button>
            )}
            <button type="button" className="foot-link" onClick={() => open("account")}>{t("Konto & Sync")}</button>
          <button type="button" className="foot-link" onClick={() => open("impressum")}>{t("Impressum")}</button>
          <button type="button" className="foot-link" onClick={() => open("datenschutz")}>{t("Datenschutz")}</button>
          <GeneralFeedbackLink />
          <FeedbackLink />
        </div>
      </footer>
      <DiaryToast />
      <TesterFeedback pick={startPick} />
      <ShareLinkEntry open={open} available={labsOn() || demoOnNow()} />
      <GeneralFeedback />
    </div>
  );
  let lastGroup = "";
  // Ohne Seitenleiste (iPhone, iPad hochkant) dieselbe Baumstruktur, nur ohne Leiste: die drei Hüllen
  // sind dann per CSS „display: contents“ unsichtbar. So bleibt die geöffnete Übung (z. B. ein Song im
  // Songablauf mit offenem Malfeld) erhalten, wenn das iPad gedreht wird und die Leiste kommt oder geht.
  return (
    <div className={!explorer ? "sfx-plain" : hcFull ? "sfx sf-hc-full" : "sfx"}>
      {paywall && view === "home" && (
        <DemoPaywall
          price={storePrice}
          sub={storeSub.product}
          subPrice={storeSub.price}
          onOpenLegal={(topic) => { setPaywall(false); open(topic); }}
          onClose={() => setPaywall(false)}
          onUnlock={() => { setUnlocked(true); setUnlockedState(true); setPaywall(false); }}
        />
      )}
      {explorer ? (
      <nav key="sfx-side" className="sfx-side" aria-label={t("Bereiche")}>
        <div className="sfx-brand home">
          <header className="hero sfx-hero">
            <LogoMetronome />
          </header>
          {!unlocked && <p className="sfx-price">{t("Demo")} · {t("volle App")} {storePrice || fallbackPrice(lang)}</p>}
        </div>
        <ul className="sfx-list">
          {(labsOn() || demoOnNow() ? LABS_ITEMS(EXPLORER_ITEMS) : EXPLORER_ITEMS).map((it) => {
            const head = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            const title = it.id === "diary" && !journal ? "Übe-Tagebuch" : it.title;
            const on = (it.id === "home" ? view === "home" : view === it.id);
            const locked = it.id !== "home" && !canOpen(it.id);
            return (
              <li key={it.id}>
                {head ? <div className="sfx-group">{t(head)}</div> : null}
                <button type="button" data-sfx={it.id} className={on ? "sfx-item on" : "sfx-item"} aria-current={on ? "page" : undefined} {...pre(it.id)} onClick={(e) => pick(it.id, e)}>
                  <TileIcon name={it.icon} />
                  <span className="sfx-label">{t(title)}</span>
                  {locked ? <span className="sfx-lock" aria-label={t("Volle App")}>•</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="sfx-tools">
          <button type="button" className="help-dot lang-flag" onClick={switchLang} aria-label={lang === "de" ? "Switch to English" : "Auf Deutsch umschalten"}>{lang === "de" ? FLAG_EN : FLAG_DE}</button>
          <Help topic="home" />
          <NewsButton />
        </div>
      </nav>
      ) : null}
      <div key="sfx-stage" className={explorer ? "sfx-stage" : "sfx-plain"}>
        <div
          key={explorer ? paneView : view}
          className={explorer ? `sfx-pane is-${panePhase}` : "sfx-plain"}
          onAnimationEnd={(e) => { if (e.target === e.currentTarget && panePhaseRef.current === "in") setPanePhase("idle"); }}
        >
          {!explorer ? renderToolPage(view) : paneView === "home" ? todayPane : renderToolPage(paneView)}
        </div>
      </div>
      {explorer ? <Welcome onClose={() => setWelcomeOpen(false)} /> : null}
      {explorer && startPick === "whatsnew" ? <WhatsNew onOpen={open} onClose={() => setStartPick(null)} onNews={() => { setStartPick(null); open("news"); }} /> : null}
    </div>
  );
}
