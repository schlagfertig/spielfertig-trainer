// Kompakte Audio-Player-Leiste für den Songablauf (Editor + sticky Gesamtansicht).
// Spielt nur die lokal in IndexedDB abgelegte Datei dieses Songs ab.
import { useEffect, useRef, useState } from "react";
import { t } from "./i18n.js";
import {
  AUDIO_ACCEPT, MAX_AUDIO_MB, RATE_DEFAULT, RATE_MAX, RATE_MIN,
  clampRate, deleteSongAudio, formatRate, formatTime, getSongAudio, saveSongAudio, stepRate,
} from "./songAudio.js";

const AudioIco = ({ d, size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={d} />
  </svg>
);

const PlayIco = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M8 5.5v13l11-6.5z" />
  </svg>
);

const PauseIco = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
    <rect x="6" y="5" width="4.5" height="14" rx="1.2" />
    <rect x="13.5" y="5" width="4.5" height="14" rx="1.2" />
  </svg>
);

const ICON = {
  music: "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  replace: "M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
};

function errorText(code, maxMb = MAX_AUDIO_MB) {
  if (code === "type") return t("Bitte wähle eine Audiodatei (z. B. MP3, M4A oder WAV).");
  if (code === "too_large") return t("Die Datei ist zu groß (maximal {mb} MB).", { mb: maxMb });
  if (code === "empty") return t("Die Audiodatei ist leer.");
  if (code === "unavailable") return t("Lokaler Audiospeicher ist in diesem Browser nicht verfügbar.");
  return t("Die Audiodatei konnte nicht geladen werden.");
}

function applyPlaybackRate(el, rate) {
  if (!el) return;
  const r = clampRate(rate);
  if ("preservesPitch" in el) el.preservesPitch = true;
  if ("webkitPreservesPitch" in el) el.webkitPreservesPitch = true;
  if ("mozPreservesPitch" in el) el.mozPreservesPitch = true;
  el.playbackRate = r;
}

// Lädt und verwaltet die lokale Audiodatei eines Songs inkl. Object-URL-Aufräumen.
export function useSongAudio(songId) {
  const [track, setTrack] = useState(null); // { songId, name, type, size, blob, updatedAt } | null
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr("");
    getSongAudio(songId).then((rec) => {
      if (!alive) return;
      setTrack(rec);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [songId]);

  useEffect(() => {
    if (!track?.blob) {
      setUrl("");
      return undefined;
    }
    const nextUrl = URL.createObjectURL(track.blob);
    setUrl(nextUrl);
    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [track]);

  async function pickFile(file) {
    if (!file) return false;
    setErr("");
    try {
      const saved = await saveSongAudio(songId, file);
      setTrack(saved);
      return true;
    } catch (e) {
      setErr(errorText(e?.code, e?.maxMb));
      return false;
    }
  }

  async function remove() {
    setErr("");
    await deleteSongAudio(songId);
    setTrack(null);
  }

  return { track, url, loading, err, setErr, pickFile, remove };
}

export function SongAudioPlayer({ audio, mode = "editor" }) {
  const { track, url, loading, err, setErr, pickFile, remove } = audio;
  const audioRef = useRef(null);
  const fileRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(RATE_DEFAULT);
  const [confirmDel, setConfirmDel] = useState(false);

  // Beim Wechsel der URL Zustand sauber zurücksetzen und vorherige Wiedergabe stoppen.
  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setConfirmDel(false);
    return () => {
      if (el) el.pause();
    };
  }, [url]);

  // Tempo mit Tonhöhen-Erhalt auf das <audio>-Element anwenden.
  useEffect(() => {
    applyPlaybackRate(audioRef.current, rate);
  }, [rate, url]);

  function openPicker() {
    setErr("");
    if (fileRef.current) {
      fileRef.current.value = "";
      fileRef.current.click();
    }
  }

  async function onFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    await pickFile(file);
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el || !url) return;
    if (el.paused) {
      applyPlaybackRate(el, rate);
      const p = el.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => setErr(t("Die Audiodatei konnte nicht geladen werden.")));
      }
    } else {
      el.pause();
    }
  }

  function jump(deltaSec) {
    const el = audioRef.current;
    if (!el || !url) return;
    const max = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const next = Math.max(0, Math.min(max || 0, (el.currentTime || 0) + deltaSec));
    el.currentTime = next;
    setCurrent(next);
  }

  function onSeek(e) {
    const el = audioRef.current;
    const val = Number(e.target.value);
    if (!el || !Number.isFinite(val)) return;
    el.currentTime = val;
    setCurrent(val);
  }

  function changeRate(deltaSteps) {
    setRate((r) => stepRate(r, deltaSteps));
  }

  function resetRate() {
    setRate(RATE_DEFAULT);
  }

  async function doRemove() {
    const el = audioRef.current;
    if (el) el.pause();
    setConfirmDel(false);
    await remove();
  }

  // In der Gesamtansicht ohne Datei bleibt die Ansicht komplett sauber.
  if (mode === "overview") {
    if (!track || !url) return null;
  }

  const isEditor = mode === "editor";
  const rateModified = Math.round(rate * 100) !== 100;
  const maxSeek = duration > 0 ? duration : 0;

  // Editor ohne Datei: dezenter Hinzufügen-Button + Lokal-Hinweis
  if (isEditor && !track) {
    return (
      <div className="dy-glass sg-audio sg-audio-empty">
        <input ref={fileRef} type="file" accept={AUDIO_ACCEPT} className="sg-audio-file" onChange={onFileChange} />
        <button type="button" className="sg-audio-add" onClick={openPicker} disabled={loading}>
          <AudioIco d={ICON.music} />
          <span>{loading ? t("Audiodatei wird geladen…") : t("Audiodatei hinzufügen")}</span>
        </button>
        <p className="sg-audio-hint">{t("Bleibt lokal auf diesem Gerät")}</p>
        {err ? <p className="sg-audio-err" role="alert">{err}</p> : null}
      </div>
    );
  }

  return (
    <section
      className={isEditor ? "dy-glass sg-audio sg-audio-card" : "sg-audio sg-audio-sticky"}
      aria-label={t("Audio-Player")}
    >
      {isEditor ? (
        <input ref={fileRef} type="file" accept={AUDIO_ACCEPT} className="sg-audio-file" onChange={onFileChange} />
      ) : null}
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          applyPlaybackRate(el, rate);
          setDuration(Number.isFinite(el.duration) ? el.duration : 0);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime || 0)}
        onPlay={(e) => { applyPlaybackRate(e.currentTarget, rate); setPlaying(true); }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => { setPlaying(false); setErr(t("Die Audiodatei konnte nicht geladen werden.")); }}
      />

      <div className="sg-audio-top">
        <span className="sg-audio-name" title={track.name}>
          <AudioIco d={ICON.music} size={15} />
          <span>{track.name}</span>
        </span>
        {isEditor ? (
          <div className="sg-audio-acts">
            <button type="button" className="sg-audio-mini" onClick={openPicker} title={t("Audiodatei austauschen")} aria-label={t("Audiodatei austauschen")}>
              <AudioIco d={ICON.replace} size={15} />
              <span>{t("Austauschen")}</span>
            </button>
            <button type="button" className="sg-audio-mini sg-audio-del" onClick={() => setConfirmDel(true)} title={t("Entfernen")} aria-label={t("Entfernen")}>
              <AudioIco d={ICON.trash} size={15} />
            </button>
          </div>
        ) : null}
      </div>

      {isEditor && confirmDel ? (
        <div className="sg-confirm sg-audio-confirm" role="alert">
          <span>{t("Audiodatei entfernen?")}</span>
          <button type="button" className="sg-btn sg-btn-main" onClick={doRemove}>{t("Ja, entfernen")}</button>
          <button type="button" className="sg-btn" onClick={() => setConfirmDel(false)}>{t("Abbrechen")}</button>
        </div>
      ) : null}

      <div className="sg-audio-seek">
        <span className="sg-audio-time">{formatTime(current)}</span>
        <input
          type="range"
          className="sg-audio-range"
          min={0}
          max={maxSeek}
          step={0.1}
          value={Math.min(current, maxSeek || 0)}
          disabled={maxSeek <= 0}
          aria-label={t("Wiedergabeposition")}
          onChange={onSeek}
        />
        <span className="sg-audio-time">{formatTime(duration)}</span>
      </div>

      <div className="sg-audio-ctrl">
        <div className="sg-audio-trans">
          <button type="button" className="sg-audio-jump" onClick={() => jump(-5)} aria-label={t("5 Sekunden zurück")}>−5s</button>
          <button type="button" className="sg-audio-play" onClick={togglePlay} aria-label={playing ? t("Pausieren") : t("Abspielen")}>
            {playing ? <PauseIco /> : <PlayIco />}
          </button>
          <button type="button" className="sg-audio-jump" onClick={() => jump(5)} aria-label={t("5 Sekunden vor")}>+5s</button>
        </div>

        <div className="sg-audio-rate" role="group" aria-label={t("Abspieltempo")}>
          <button type="button" className="sg-audio-rbtn" onClick={() => changeRate(-1)} disabled={rate <= RATE_MIN} aria-label={t("Tempo verringern")}>−</button>
          <button
            type="button"
            className={rateModified ? "sg-audio-rval on" : "sg-audio-rval"}
            onClick={resetRate}
            title={t("Tempo auf 100 % zurücksetzen")}
            aria-label={`${t("Abspieltempo")}: ${formatRate(rate)}. ${t("Tempo auf 100 % zurücksetzen")}`}
          >
            {formatRate(rate)}
          </button>
          <button type="button" className="sg-audio-rbtn" onClick={() => changeRate(1)} disabled={rate >= RATE_MAX} aria-label={t("Tempo erhöhen")}>+</button>
        </div>
      </div>

      {err ? <p className="sg-audio-err" role="alert">{err}</p> : null}
    </section>
  );
}
