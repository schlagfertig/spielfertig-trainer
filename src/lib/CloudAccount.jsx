// „Konto & Sync“: optionales Cloud-Konto (Schritt 2 Auth + Schritt 3 Songabläufe-Sync).
// Kein Konto-Zwang, voll offline-fähig. Ohne gesetzte Env-Vars erscheint nur ein ruhiger Hinweis.
import { useEffect, useState } from "react";
import { getLang, t } from "./i18n.js";
import {
  deleteCloudAccount,
  getCloudSession,
  isCloudConfigured,
  onCloudAuthChange,
  signInWithApple,
  signInWithMagicLink,
  signOutCloud,
} from "./cloudAuth.js";
import {
  getSyncStatus,
  onSyncStatusChange,
  resetSyncMeta,
  syncAllNow,
} from "./cloudSync.js";
import "../styles-cloud.css";

function AppleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M14.66 9.54c-.02-1.88 1.54-2.79 1.61-2.83-.88-1.29-2.25-1.46-2.73-1.48-1.16-.12-2.27.69-2.86.69-.59 0-1.5-.67-2.47-.65-1.27.02-2.45.74-3.1 1.88-1.33 2.3-.34 5.71.95 7.58.63.91 1.38 1.94 2.37 1.9.95-.04 1.31-.61 2.46-.61 1.15 0 1.47.61 2.47.59 1.02-.02 1.67-.93 2.3-1.84.72-1.06 1.02-2.09 1.04-2.14-.02-.01-2.01-.77-2.04-3.09zM12.78 3.99c.53-.64.88-1.52.78-2.41-.76.03-1.68.51-2.22 1.14-.49.56-.91 1.46-.8 2.33.85.07 1.71-.43 2.24-1.06z"
      />
    </svg>
  );
}

// Nur für lokale Screenshots auf 127.0.0.1/localhost (in Produktion immer null).
function readLocalPreview() {
  if (typeof window === "undefined") return null;
  const h = window.location?.hostname || "";
  if (h !== "127.0.0.1" && h !== "localhost") return null;
  return window.__sfCloudPreview || null;
}

function fmtSyncTime(ts, lang) {
  if (!ts) return "";
  try {
    const d = new Date(ts);
    const time = d.toLocaleTimeString(lang === "en" ? "en-GB" : "de-DE", { hour: "2-digit", minute: "2-digit" });
    const now = new Date();
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return lang === "en" ? `today, ${time}` : `heute, ${time} Uhr`;
    const date = d.toLocaleDateString(lang === "en" ? "en-GB" : "de-DE", { day: "2-digit", month: "2-digit" });
    return lang === "en" ? `${date}, ${time}` : `${date}, ${time} Uhr`;
  } catch {
    return "";
  }
}

export default function CloudAccount() {
  const preview = readLocalPreview();
  const lang = getLang();
  const [configured, setConfigured] = useState(() => (preview ? preview.configured !== false : isCloudConfigured()));
  const [loading, setLoading] = useState(() => !preview && isCloudConfigured());
  const [user, setUser] = useState(() => (preview?.user ? preview.user : null));
  const [sync, setSync] = useState(() => (preview?.sync ? preview.sync : getSyncStatus()));
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { tone: "ok" | "warn", text: string }
  const [confirmDelete, setConfirmDelete] = useState(() => !!preview?.confirmDelete);

  useEffect(() => {
    if (preview) return undefined;
    let alive = true;
    let unsubAuth = () => {};
    const unsubSync = onSyncStatusChange((next) => {
      if (alive) setSync(next);
    });
    if (!isCloudConfigured()) {
      setConfigured(false);
      setLoading(false);
      return () => { alive = false; unsubSync(); };
    }
    setConfigured(true);
    setSync(getSyncStatus());
    getCloudSession().then((res) => {
      if (!alive) return;
      setConfigured(res.configured);
      setUser(res.user || null);
      setLoading(false);
    });
    onCloudAuthChange((_event, _session, nextUser) => {
      if (!alive) return;
      setUser(nextUser || null);
      setLoading(false);
    }).then((off) => {
      if (alive) unsubAuth = off;
      else off();
    });
    return () => {
      alive = false;
      unsubAuth();
      unsubSync();
    };
  }, [preview]);

  async function onApple() {
    if (busy || preview) return;
    setNote(null);
    setBusy(true);
    const res = await signInWithApple();
    setBusy(false);
    if (!res.ok && res.reason !== "cancelled") {
      setNote({ tone: "warn", text: t("Anmeldung mit Apple hat nicht geklappt. Bitte versuche es noch einmal.") });
    }
  }

  async function onMagicLink(e) {
    e.preventDefault();
    if (busy || preview) return;
    setNote(null);
    setBusy(true);
    const res = await signInWithMagicLink(email);
    setBusy(false);
    if (res.ok) {
      setNote({ tone: "ok", text: t("Link verschickt — bitte Postfach prüfen.") });
      return;
    }
    if (res.reason === "invalid_email") {
      setNote({ tone: "warn", text: t("Bitte gib eine gültige E-Mail-Adresse ein.") });
      return;
    }
    setNote({ tone: "warn", text: t("Der Anmeldelink konnte gerade nicht verschickt werden. Bitte versuche es später noch einmal.") });
  }

  async function onSyncNow() {
    if (busy || sync.state === "syncing" || preview) return;
    setNote(null);
    await syncAllNow();
  }

  async function onSignOut() {
    if (busy || preview) return;
    setNote(null);
    setBusy(true);
    const res = await signOutCloud();
    setBusy(false);
    if (res.ok) {
      resetSyncMeta();
      setUser(null);
      setNote({ tone: "ok", text: t("Du bist abgemeldet. Deine Daten auf diesem Gerät bleiben erhalten.") });
    } else {
      setNote({ tone: "warn", text: t("Abmelden hat nicht geklappt. Bitte versuche es noch einmal.") });
    }
  }

  async function onConfirmDelete() {
    if (busy || preview) return;
    setNote(null);
    setBusy(true);
    const res = await deleteCloudAccount();
    setBusy(false);
    setConfirmDelete(false);
    if (res.ok) {
      resetSyncMeta();
      setUser(null);
      setNote({ tone: "ok", text: t("Dein Konto wurde gelöscht. Deine Daten auf diesem Gerät bleiben erhalten.") });
    } else {
      setNote({ tone: "warn", text: t("Konto konnte gerade nicht gelöscht werden. Bitte versuche es noch einmal.") });
    }
  }

  const syncing = sync.state === "syncing";
  const hasWarn = sync.state === "error" || sync.state === "offline" || sync.oversizedCount > 0 || sync.journalOversizedCount > 0;
  const pillClass = hasWarn ? "cloud-pill cloud-pill-warn" : "cloud-pill cloud-pill-ok";
  const pillText = syncing
    ? t("Gleicht ab…")
    : sync.state === "offline"
      ? t("Offline")
      : sync.state === "error"
        ? t("Hinweis")
        : t("Aktiv");

  const songCountLabel = sync.songCount === 1
    ? t("1 Song lokal")
    : t("{n} Songs lokal", { n: sync.songCount || 0 });
  const journalCountLabel = sync.journalCount === 1
    ? t("1 Eintrag lokal")
    : t("{n} Einträge lokal", { n: sync.journalCount || 0 });
  const lastTime = fmtSyncTime(sync.lastSyncedAt, lang);

  return (
    <div className="cloud-wrap">
      {!configured ? (
        <section className="cloud-card" aria-label={t("Konto & Sync")}>
          <div className="cloud-kicker cloud-kicker-dim">{t("Optionales Cloud-Konto")}</div>
          <h2 className="cloud-title">{t("Auf diesem Gerät noch nicht aktiviert")}</h2>
          <p className="cloud-text">
            {t("Das optionale Cloud-Konto ist hier noch nicht eingerichtet. Du kannst Schlagfertig komplett ohne Konto und offline nutzen — alle Übungsdaten, Songabläufe und dein Journal bleiben auf deinem Gerät.")}
          </p>
        </section>
      ) : loading ? (
        <section className="cloud-card" aria-live="polite">
          <p className="cloud-text">{t("Kontostatus wird geladen…")}</p>
        </section>
      ) : user ? (
        <>
          <section className="cloud-card cloud-card-ok" aria-label={t("Angemeldetes Konto")}>
            <div className="cloud-badge">
              <span className="cloud-badge-dot" aria-hidden="true" />
              {t("Angemeldet")}
            </div>
            <h2 className="cloud-title">{user.email || t("Cloud-Konto")}</h2>
            <p className="cloud-text">
              {t("Du nutzt dein gemeinsames Konto für Schlagfertig und Schlagfertig Live.")}
            </p>

            <div className="cloud-sync-list">
              <div className="cloud-sync-row cloud-sync-row-active">
                <div className="cloud-sync-head">
                  <span className="cloud-sync-name">{t("Songabläufe & Skizzen")}</span>
                  <span className={pillClass}>{pillText}</span>
                </div>
                <p className="cloud-sync-meta">
                  {songCountLabel}
                  {lastTime ? ` · ${t("Zuletzt abgeglichen:")} ${lastTime}` : ` · ${t("Noch nicht abgeglichen")}`}
                </p>
              </div>

              <div className="cloud-sync-row cloud-sync-row-active">
                <div className="cloud-sync-head">
                  <span className="cloud-sync-name">{t("Journal")}</span>
                  <span className={pillClass}>{pillText}</span>
                </div>
                <p className="cloud-sync-meta">
                  {journalCountLabel} · {t("Tagebuch, Hausaufgaben & Karteikasten")}
                </p>
              </div>
            </div>

            {sync.state === "offline" ? (
              <p className="cloud-status cloud-status-warn" role="status">
                {t("Gerade offline. Änderungen bleiben lokal gespeichert und werden abgeglichen, sobald du wieder online bist.")}
              </p>
            ) : null}
            {sync.state === "error" ? (
              <p className="cloud-status cloud-status-warn" role="status">
                {t("Abgleich hat gerade nicht geklappt. Deine Daten bleiben lokal sicher — versuche es gleich noch einmal.")}
              </p>
            ) : null}
            {sync.oversizedCount > 0 ? (
              <p className="cloud-status cloud-status-warn" role="status">
                {sync.oversizedCount === 1
                  ? t("1 Song ist zu groß für den Cloud-Abgleich (über 200 KB) und bleibt lokal gespeichert.")
                  : t("{n} Songs sind zu groß für den Cloud-Abgleich (über 200 KB) und bleiben lokal gespeichert.", { n: sync.oversizedCount })}
              </p>
            ) : null}
            {sync.journalOversizedCount > 0 ? (
              <p className="cloud-status cloud-status-warn" role="status">
                {sync.journalOversizedCount === 1
                  ? t("1 Journal-Eintrag ist zu groß für den Cloud-Abgleich (über 50 KB) und bleibt lokal gespeichert.")
                  : t("{n} Journal-Einträge sind zu groß für den Cloud-Abgleich (über 50 KB) und bleiben lokal gespeichert.", { n: sync.journalOversizedCount })}
              </p>
            ) : null}

            <div className="cloud-actions">
              <button type="button" className="cloud-btn cloud-btn-primary" onClick={onSyncNow} disabled={busy || syncing}>
                {syncing ? t("Abgleich läuft…") : t("Jetzt abgleichen")}
              </button>
            </div>

            <div className="cloud-actions">
              <button type="button" className="cloud-btn" onClick={onSignOut} disabled={busy}>
                {t("Abmelden")}
              </button>
            </div>
            {note ? (
              <p className={`cloud-status cloud-status-${note.tone}`} role="status">{note.text}</p>
            ) : null}
          </section>

          <section className="cloud-card cloud-card-warn" aria-label={t("Konto löschen")}>
            <div className="cloud-kicker cloud-kicker-warn">{t("Konto entfernen")}</div>
            <p className="cloud-text">
              {t("Du kannst dein gemeinsames Konto für Schlagfertig und Schlagfertig Live jederzeit dauerhaft löschen. Deine Daten auf diesem Gerät bleiben dabei erhalten.")}
            </p>
            <div className="cloud-actions">
              <button type="button" className="cloud-btn cloud-btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                {t("Konto löschen")}
              </button>
            </div>
          </section>
        </>
      ) : (
        <section className="cloud-card" aria-label={t("Anmelden")}>
          <div className="cloud-kicker">{t("Optionales Cloud-Konto")}</div>
          <h2 className="cloud-title">{t("Geräte verbinden")}</h2>
          <p className="cloud-text">
            {t("Ohne Konto bleibt alles lokal und offline auf deinem Gerät. Mit einem gemeinsamen Konto für Schlagfertig und Schlagfertig Live lassen sich Songabläufe und Journal über deine Geräte hinweg abgleichen.")}
          </p>

          <div className="cloud-actions">
            <button type="button" className="cloud-btn cloud-btn-apple" onClick={onApple} disabled={busy}>
              <AppleIcon />
              <span>{t("Mit Apple anmelden")}</span>
            </button>
          </div>

          <div className="cloud-divider" role="separator">
            <span>{t("oder per E-Mail-Link")}</span>
          </div>

          <form className="cloud-form" onSubmit={onMagicLink} noValidate>
            <label className="cloud-label" htmlFor="cloud-email">{t("E-Mail-Adresse")}</label>
            <input
              id="cloud-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              className="cloud-input"
              placeholder={t("name@beispiel.de")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
            />
            <button type="submit" className="cloud-btn cloud-btn-primary" disabled={busy}>
              {busy ? t("Wird gesendet…") : t("Anmeldelink senden")}
            </button>
          </form>

          <p className="cloud-text" style={{ marginTop: 12, fontSize: 13 }}>
            {t("Nutzt du schon Schlagfertig Live? Gib einfach dieselbe E-Mail-Adresse ein — dann landest du im selben Konto, ganz ohne Passwort.")}
          </p>

          {note ? (
            <p className={`cloud-status cloud-status-${note.tone}`} role="status">{note.text}</p>
          ) : null}
        </section>
      )}

      {confirmDelete ? (
        <div
          className="modal help-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-del-title"
          onClick={() => { if (!busy) setConfirmDelete(false); }}
        >
          <div className="modal-card help-card" onClick={(e) => e.stopPropagation()}>
            <div className="cloud-kicker cloud-kicker-warn">{t("Achtung")}</div>
            <div id="cloud-del-title" className="modal-head" style={{ marginBottom: 10 }}>
              {t("Konto dauerhaft löschen?")}
            </div>
            <p className="cloud-text">
              {t("Dein gemeinsames Konto für")} <strong>Schlagfertig</strong> {t("und")} <strong>Schlagfertig Live</strong> {t("wird dauerhaft gelöscht — inklusive aller gespeicherten Cloud-Daten (Bands, Songs, Setlists, Songabläufe und Journal).")}
            </p>
            <p className="cloud-text">
              {t("Deine Daten auf diesem Gerät bleiben komplett erhalten.")}
            </p>
            <div className="cloud-modal-actions">
              <button type="button" className="cloud-btn cloud-btn-danger-solid" onClick={onConfirmDelete} disabled={busy}>
                {busy ? t("Konto wird gelöscht…") : t("Konto endgültig löschen")}
              </button>
              <button type="button" className="cloud-btn" onClick={() => setConfirmDelete(false)} disabled={busy}>
                {t("Abbrechen")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
