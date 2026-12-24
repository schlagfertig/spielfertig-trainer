// Songablauf (Labs, Vollversion): Struktur eines Songs mittippen, während man ihn hört.
// Bausteine antippen -> Teil hängt hinten an; je Teil Takte (Schnelltasten, +/−, freie Zahl) und zwei Notizfelder.
// Alles bleibt lokal auf dem Gerät (sf.v1.songs), kein Server.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getLang, t } from "./i18n.js";
import { loadSession, saveSession } from "./session.js";
import {
  PART_TYPES, QUICK_BARS, SONGS_KEY, addPart, barsShort, duplicatePart, hasNotes, movePart, newSong, normalizeSongs, nudgeBars, parseBars,
  parseBpm, partAbbrevs, partLabel, removePart, setSketch, removeSong, setField, sortSongs, totalBars, updatePart, MAX_FIELD, MAX_TITLE,
} from "./songs.js";
import { MAX_LINK, ShareError, buildShareLink, decodePayload, encodeSong, extractPayload, hasPendingShare, importSong, packSong, shareMessage, takePendingShare, uniqueTitle } from "./songShare.js";
import { shareLink } from "./shareLink.js";
import { buildLiveLink, isNativeApp, openInLive } from "./liveHandoff.js";
import { SongMetroButton, SongMetronome } from "./SongMetronome.jsx";
import { SketchButton, SketchPad } from "./SongSketch.jsx";
import { hasSketch } from "./songSketch.js";
import { SONGS_SYNCED_EVENT, noteLocalSongsChanged } from "./cloudSync.js";
import { deleteSongAudio } from "./songAudio.js";
import { SongAudioPlayer, useSongAudio } from "./SongAudioPlayer.jsx";
import "../styles-songs.css";

const loadSongs = () => normalizeSongs(loadSession(SONGS_KEY, { songs: [] }));

const barsText = (n) => (n === 1 ? t("1 Takt") : t("{n} Takte", { n }));
const partsText = (n) => (n === 1 ? t("1 Teil") : t("{n} Teile", { n }));
const nameOf = (p) => (p.type === "custom" ? p.name : t(partLabel(p.type)));
const displayName = (p) => (p.type === "custom" ? (String(p.name).trim() || t("Eigener Teil")) : t(partLabel(p.type)));
const wrapName = (s) => String(s).replaceAll("/", "/\u200b");
const shortBars = (n) => barsShort(n, getLang());

const Ico = ({ d }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>
);
const ICON = {
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  copy: "M9 9h10v11H9zM5 15V4h10",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
  back: "M15 6l-6 6 6 6",
  share: "M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7",
};

const SHARE_ERRORS = {
  bad: "Dieser Link ist ungültig oder beschädigt. Lass ihn dir bitte noch einmal schicken.",
  big: "Dieser Songablauf ist zu groß zum Importieren.",
  newer: "Dieser Link stammt aus einer neueren Version von Schlagfertig. Bitte aktualisiere die App.",
  support: "Dieses Gerät kann den Link nicht entpacken. Bitte aktualisiere iOS bzw. deinen Browser.",
};

// Link zum aktuellen Song vorab bauen (kurz verzögert), damit der Tipp auf „Teilen“ ohne Wartezeit das Blatt öffnet.
function useShareUrl(song, opts = {}, active = true) {
  const [res, setRes] = useState({ sig: "", status: "idle", url: "" });
  const sig = JSON.stringify(packSong(song, opts));
  useEffect(() => {
    if (!active || song.parts.length === 0) return undefined;
    let stop = false;
    const id = window.setTimeout(() => {
      encodeSong(song, opts).then((payload) => {
        const url = buildShareLink(payload);
        if (!stop) setRes({ sig, status: url.length > MAX_LINK ? "big" : "ready", url });
      }).catch((e) => { if (!stop) setRes({ sig, status: e instanceof ShareError && e.code === "big" ? "big" : "error", url: "" }); });
    }, 250);
    return () => { stop = true; window.clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return !active || song.parts.length === 0 || res.sig !== sig ? { status: "idle", url: "" } : res;
}

// Ansichts-Schalter der Gesamtansicht (app-weit gemerkt): Skizzen und Drum-Notizen ein/aus. Nur Anzeige, nichts wird gelöscht.
const VIEW_KEY = "songView";
function loadView() {
  const v = loadSession(VIEW_KEY, {});
  return { sketches: v.sketches !== false, drums: v.drums !== false };
}

// Kleiner Schalter im App-Stil (Teal = an), mit Beschriftung.
function MiniSwitch({ on, label, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={on ? "sg-msw on" : "sg-msw"} onClick={() => onChange(!on)}>
      <span className="sg-msw-track" aria-hidden="true"><span className="sg-msw-knob" /></span>
      <span>{label}</span>
    </button>
  );
}

// Vor dem Teilen: wählen, ob Skizzen und Drum-Notizen mitgeschickt werden.
function ShareDialog({ song, onClose, onDone }) {
  const hasAnySketch = song.parts.some((p) => hasSketch(p));
  const [sketches, setSketches] = useState(true);
  const [drums, setDrums] = useState(true);
  const opts = { sketches: sketches && hasAnySketch, drums };
  const share = useShareUrl(song, opts);
  async function go() {
    if (share.status !== "ready") return;
    const r = await shareLink({ url: share.url, title: song.title.trim() || t("Ohne Titel"), text: shareMessage(song, getLang()) });
    onDone(r, share.url);
  }
  const tooBig = share.status === "big";
  // Ein-Tipp-Übergabe an Schlagfertig Live: nur in der App (im Browser gibt es Live nicht).
  const [liveMsg, setLiveMsg] = useState("");
  const native = isNativeApp();
  async function toLive() {
    if (share.status !== "ready") return;
    const payload = extractPayload(share.url);
    const r = payload ? await openInLive(buildLiveLink(payload)) : "failed";
    if (r === "opened") { onClose(); return; }
    setLiveMsg(r === "failed"
      ? t("Schlagfertig Live ließ sich nicht öffnen. Teile stattdessen den Link.")
      : t("Schlagfertig Live ist auf diesem Gerät nicht installiert. Du kannst stattdessen den Link teilen."));
  }
  return createPortal(
    <div className="sg-share-back" onClick={onClose}>
      <div className="sg-share-dlg" role="dialog" aria-modal="true" aria-label={t("Songablauf teilen")} onClick={(e) => e.stopPropagation()}>
        <p className="sg-share-title">{t("Songablauf teilen")}</p>
        <p className="sg-share-sub">{t("Was soll mitgeschickt werden?")}</p>
        <div className="sg-share-opts">
          {hasAnySketch ? <MiniSwitch on={sketches} label={t("Skizzen")} onChange={setSketches} /> : null}
          <MiniSwitch on={drums} label={t("Drum-Notizen")} onChange={setDrums} />
        </div>
        {tooBig ? (
          <p className="sg-flash" role="alert">
            {opts.sketches ? t("Mit Skizzen ist der Link zu lang. Schalte „Skizzen“ aus.") : t("Dieser Ablauf ist zu lang, um ihn als Link zu teilen.")}
          </p>
        ) : null}
        {share.status === "error" ? <p className="sg-flash" role="alert">{t("Der Link konnte nicht erstellt werden.")}</p> : null}
        {native ? (
          <button type="button" className="sg-btn sg-live-btn" onClick={toLive} disabled={share.status !== "ready"}>{t("An Schlagfertig Live senden")}</button>
        ) : null}
        {liveMsg ? <p className="sg-flash" role="status">{liveMsg}</p> : null}
        <div className="sg-share-btns">
          <button type="button" className="sg-btn" onClick={onClose}>{t("Abbrechen")}</button>
          <button type="button" className="sg-btn sg-btn-main" onClick={go} disabled={share.status !== "ready"}>{t("Teilen")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Taktzahl frei eintippen: Feld darf beim Tippen leer sein, gilt ab einer gültigen Zahl (>= 1) sofort; beim Verlassen springt es auf den letzten gültigen Wert.
function BarsField({ value, onChange }) {
  // Entwurf gilt nur, solange die Taktzahl dazu passt; ändert sie sich von außen (+/−, Schnelltasten), zählt wieder der echte Wert.
  const [draft, setDraft] = useState(null);
  const shown = draft && draft.v === value ? draft.raw : String(value);
  return (
    <input
      className="sg-bars-in"
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      maxLength={3}
      autoComplete="off"
      value={shown}
      aria-label={t("Takte")}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const raw = e.target.value.replace(/\D/g, "").slice(0, 3);
        const n = parseBars(raw);
        setDraft({ raw, v: n ?? value });
        if (n !== null) onChange(n);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
    />
  );
}

// Tempo (BPM) frei eintippen, optional. Beim Tippen darf das Feld leer oder unvollständig sein („1“ von „120“).
// Übernommen wird nur eine gültige Zahl 20–400. Beim Verlassen des Feldes: leeres Feld löscht das Tempo,
// eine ungültige Zahl („5“, „999“) springt auf den zuletzt gültigen Wert zurück.
function BpmField({ value, onChange }) {
  const saved = value == null ? "" : String(value);
  const [draft, setDraft] = useState(null);
  const shown = draft && draft.v === saved ? draft.raw : saved;
  return (
    <div className="sg-bpm">
      <input
        className="sg-bpm-in"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        enterKeyHint="done"
        maxLength={3}
        autoComplete="off"
        value={shown}
        placeholder={t("z. B. 120")}
        id="sg-bpm-input"
        aria-label={t("Tempo (BPM)")}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const raw = e.target.value.replace(/\D/g, "").slice(0, 3);
          const n = parseBpm(raw);
          if (n !== null) { setDraft(null); onChange(n); return; }
          setDraft({ raw, v: raw === "" ? "" : saved });
          if (raw === "") onChange(null);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
    </div>
  );
}

function PartRow({ part, index, last, confirming, onSketch, onChange, onNudge, onMove, onDup, onAskDelete, onDelete, onCancelDelete }) {
  const label = nameOf(part);
  return (
    <li className="dy-glass sg-part" data-part={part.id}>
      <div className="sg-part-head">
        <span className="sg-no" aria-hidden="true">{index + 1}</span>
        {part.type === "custom" ? (
          <input
            className="sg-name-in"
            data-name={part.id}
            type="text"
            maxLength={60}
            placeholder={t("Name des Teils")}
            aria-label={t("Name des Teils")}
            value={part.name}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        ) : <b className="sg-name">{label}</b>}
        <div className="sg-acts">
          <button type="button" className="sg-ic" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`${t("Nach oben")}: ${label}`} title={t("Nach oben")}><Ico d={ICON.up} /></button>
          <button type="button" className="sg-ic" disabled={last} onClick={() => onMove(1)} aria-label={`${t("Nach unten")}: ${label}`} title={t("Nach unten")}><Ico d={ICON.down} /></button>
          <button type="button" className="sg-ic" onClick={onDup} aria-label={`${t("Duplizieren")}: ${label}`} title={t("Duplizieren")}><Ico d={ICON.copy} /></button>
          <button type="button" className="sg-ic sg-ic-del" onClick={onAskDelete} aria-label={`${t("Löschen")}: ${label}`} title={t("Löschen")}><Ico d={ICON.trash} /></button>
        </div>
      </div>
      {confirming ? (
        <div className="sg-confirm" role="alert">
          <span>{t("Teil löschen?")}</span>
          <button type="button" className="sg-btn sg-btn-main" onClick={onDelete}>{t("Ja, löschen")}</button>
          <button type="button" className="sg-btn" onClick={onCancelDelete}>{t("Abbrechen")}</button>
        </div>
      ) : null}
      <div className="sg-bars">
        <span className="sg-bars-lbl">{t("Takte")}</span>
        <div className="sg-step">
          <button type="button" className="sg-pm" onClick={() => onNudge(-1)} aria-label={t("Einen Takt weniger")}>−</button>
          <BarsField value={part.bars} onChange={(n) => onChange({ bars: n })} />
          <button type="button" className="sg-pm" onClick={() => onNudge(1)} aria-label={t("Einen Takt mehr")}>+</button>
        </div>
        <div className="sg-quick" role="group" aria-label={t("Schnellwahl Takte")}>
          {QUICK_BARS.map((n) => (
            <button key={n} type="button" className={part.bars === n ? "sg-q on" : "sg-q"} aria-pressed={part.bars === n} onClick={() => onChange({ bars: n })}>{n}</button>
          ))}
        </div>
      </div>
      <div className="sg-part-fields">
        <label className="sg-field">
        <span>{t("Text / Lyrics")}</span>
        <textarea rows={2} maxLength={MAX_FIELD} placeholder={t("z. B. instrumental oder eine Textzeile")} value={part.text} onChange={(e) => onChange({ text: e.target.value })} />
        </label>
        <label className="sg-field">
        <span>{t("Drums")}</span>
        <textarea rows={2} maxLength={MAX_FIELD} placeholder={t("z. B. Ride, Crash auf 1 alle 2 Takte")} value={part.drums} onChange={(e) => onChange({ drums: e.target.value })} />
        </label>
      </div>
      <SketchButton part={part} name={label} onOpen={onSketch} />
    </li>
  );
}


function Overview({ song, onMetro, onSketch, view, onView }) {
  const showSk = !view || view.sketches;
  const showDr = !view || view.drums;
  const title = song.title.trim() || t("Ohne Titel");
  const artist = song.artist.trim();
  const abbrevs = partAbbrevs(song.parts, getLang());
  return (
    <div className="sg-sheet">
      <header className="sg-sheet-head">
        <h2>{title}</h2>
        {artist ? <p className="sg-sheet-artist">{artist}</p> : null}
        <div className="sg-sheet-sumrow">
          <p className="sg-sheet-sum">{barsText(totalBars(song))} · {partsText(song.parts.length)}{song.bpm ? ` · ${song.bpm} BPM` : ""}</p>
          {onMetro ? <SongMetroButton bpm={song.bpm} onOpen={onMetro} /> : null}
        </div>
        {view && onView ? (
          <div className="sg-view-opts" role="group" aria-label={t("Anzeige")}>
            <MiniSwitch on={view.sketches} label={t("Skizzen")} onChange={(v) => onView({ ...view, sketches: v })} />
            <MiniSwitch on={view.drums} label={t("Drum-Notizen")} onChange={(v) => onView({ ...view, drums: v })} />
          </div>
        ) : null}
      </header>
      <ol className="sg-sheet-rows">
        {song.parts.map((p, i) => {
          const text = String(p.text || "").trim();
          const drums = showDr ? String(p.drums || "").trim() : "";
          const sk = showSk && hasSketch(p);
          const full = displayName(p);
          return (
            <li key={p.id} className={sk ? "sg-sheet-row has-sk" : "sg-sheet-row"}>
              <span className="sg-sheet-part">
                <span className="sg-sheet-abbr" title={full}>{abbrevs[i]}</span>
                <span className="sg-sheet-full">{wrapName(full)}</span>
              </span>
              <span className="sg-sheet-bars">
                <span className="sg-sheet-bars-sm">{barsShort(p.bars, "de")}</span>
                <span className="sg-sheet-bars-lg">{shortBars(p.bars)}</span>
              </span>
              <span className="sg-sheet-notes">
                {text ? <span className="sg-sheet-text">{text}</span> : null}
                {drums ? (
                  <span className="sg-sheet-drums">
                    <span className="sg-sheet-drums-sm" aria-label={t("Drums")}>Dr</span>
                    <span className="sg-sheet-drums-lg">{t("Drums")}</span>
                    {" "}{drums}
                  </span>
                ) : null}
              </span>
              {sk ? <SketchButton part={p} name={full} onOpen={() => onSketch(p.id)} small /> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Editor({ song, onBack, onSong, fresh }) {
  const [confirmId, setConfirmId] = useState(null);
  const [overview, setOverview] = useState(false);
  const scrollTo = useRef(null); // Teil, das nach dem Anhängen/Duplizieren ins Bild soll
  const focusName = useRef(null);
  const count = song.parts.length;
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const [shareShown, setShareShown] = useState("");
  const [view, setView] = useState(loadView);
  const changeView = (v) => { setView(v); saveSession(VIEW_KEY, v); };
  // Metronom im Song-Tempo (kleines Fenster über dem Song)
  const [metro, setMetro] = useState(false);
  // Skizze pro Teil: id des Teils, dessen Malfeld offen ist
  const [sketchId, setSketchId] = useState(null);
  // Lokale Audiodatei pro Song (nur auf diesem Gerät, IndexedDB)
  const audio = useSongAudio(song.id);
  const sketchPart = sketchId ? song.parts.find((p) => p.id === sketchId) : null;

  function openShare() {
    setShareMsg(""); setShareShown("");
    setShareOpen(true);
  }
  function shareDone(r, url) {
    setShareOpen(false);
    if (r === "copied") setShareMsg(t("Link kopiert. Du kannst ihn jetzt einfügen und verschicken."));
    else if (r === "failed") { setShareMsg(t("Kopieren hat nicht geklappt. Halte den Link gedrückt und kopiere ihn.")); setShareShown(url); }
  }

  useLayoutEffect(() => {
    if (scrollTo.current) {
      const el = document.querySelector(`[data-part="${scrollTo.current}"]`);
      scrollTo.current = null;
      el?.scrollIntoView({ block: "end", behavior: "smooth" });
    }
    if (focusName.current) {
      const f = document.querySelector(`[data-name="${focusName.current}"]`);
      focusName.current = null;
      f?.focus({ preventScroll: true });
    }
  }, [count]);

  function add(type) {
    const r = addPart(song, type);
    scrollTo.current = r.part.id;
    if (type === "custom") focusName.current = r.part.id;
    onSong(r.song);
  }

  return (
    <div className={overview ? (audio.track ? "sg-wrap is-sheet has-audio" : "sg-wrap is-sheet") : "sg-wrap"}>
      <div className="sg-nav">
        <button type="button" className="ghost sg-back" onClick={onBack}><Ico d={ICON.back} /> {t("Meine Songs")}</button>
        {count > 0 ? (
          <div className="sg-nav-r">
            <button type="button" className="ghost sg-toggle sg-share" onClick={openShare}>
              <Ico d={ICON.share} /> {t("Teilen")}
            </button>
            <button type="button" className={overview ? "ghost sg-toggle on" : "ghost sg-toggle"} aria-pressed={overview} onClick={() => setOverview((v) => !v)}>
              {overview ? t("Bearbeiten") : t("Gesamtansicht")}
            </button>
          </div>
        ) : null}
      </div>
      {shareMsg ? <p className="sg-flash" role="status">{shareMsg}</p> : null}
      {shareShown ? <input className="sg-link-show" readOnly value={shareShown} aria-label={t("Link zum Teilen")} onFocus={(e) => e.target.select()} /> : null}
      {overview ? (
        <>
          <Overview song={song} onMetro={() => setMetro(true)} onSketch={setSketchId} view={view} onView={changeView} />
          <SongAudioPlayer audio={audio} mode="overview" />
        </>
      ) : (
      <>
      <div className="dy-glass sg-head">
        <label className="sg-field">
          <span>{t("Titel")}</span>
          <input type="text" maxLength={MAX_TITLE} autoFocus={fresh} autoComplete="off" value={song.title} placeholder={t("Titel des Songs")} onChange={(e) => onSong(setField(song, "title", e.target.value))} />
        </label>
        <label className="sg-field">
          <span>{t("Interpret")}</span>
          <input type="text" maxLength={MAX_TITLE} autoComplete="off" value={song.artist} onChange={(e) => onSong(setField(song, "artist", e.target.value))} />
        </label>
        <div className="sg-field sg-field-bpm">
          <label className="sg-bpm-label" htmlFor="sg-bpm-input">{t("Tempo (BPM)")}</label>
          <div className="sg-bpm-row">
            <BpmField value={song.bpm} onChange={(n) => onSong(setField(song, "bpm", n))} />
            <SongMetroButton bpm={song.bpm} onOpen={() => setMetro(true)} />
          </div>
        </div>
      </div>
      <SongAudioPlayer audio={audio} mode="editor" />
      {count === 0 ? <p className="sg-empty">{t("Tippe unten auf einen Baustein, um den Ablauf aufzubauen.")}</p> : (
        <ol className="sg-list">
          {song.parts.map((p, i) => (
            <PartRow
              key={p.id}
              part={p}
              index={i}
              last={i === count - 1}
              confirming={confirmId === p.id}
              onSketch={() => setSketchId(p.id)}
              onChange={(patch) => onSong(updatePart(song, p.id, patch))}
              onNudge={(d) => onSong(nudgeBars(song, p.id, d))}
              onMove={(d) => onSong(movePart(song, p.id, d))}
              onDup={() => { const r = duplicatePart(song, p.id); scrollTo.current = r.part?.id || null; onSong(r.song); }}
              onAskDelete={() => (hasNotes(p) || hasSketch(p) ? setConfirmId(p.id) : onSong(removePart(song, p.id)))}
              onDelete={() => { setConfirmId(null); onSong(removePart(song, p.id)); }}
              onCancelDelete={() => setConfirmId(null)}
            />
          ))}
        </ol>
      )}
      <div className="sg-dock">
        <div className="sg-total" aria-live="polite">
          <b>{t("Gesamt")}: {barsText(totalBars(song))}</b>
          <span>{partsText(count)}</span>
        </div>
        <div className="sg-chips" role="group" aria-label={t("Bausteine")}>
          {PART_TYPES.map((p) => (
            <button key={p.id} type="button" className={p.id === "custom" ? "sg-chip is-custom" : "sg-chip"} onClick={() => add(p.id)}>
              {p.id === "custom" ? `+ ${t("Eigener")}` : t(p.label)}
            </button>
          ))}
        </div>
      </div>
      </>
      )}
      {metro && song.bpm ? <SongMetronome songBpm={song.bpm} onClose={() => setMetro(false)} /> : null}
      {shareOpen ? <ShareDialog song={song} onClose={() => setShareOpen(false)} onDone={shareDone} /> : null}
      {sketchPart ? (
        <SketchPad
          key={sketchPart.id}
          part={sketchPart}
          name={displayName(sketchPart)}
          onClose={() => setSketchId(null)}
          onSave={(sk) => { onSong(setSketch(song, sketchPart.id, sk)); setSketchId(null); }}
        />
      ) : null}
    </div>
  );
}

function PasteImport({ onPayload }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const [err, setErr] = useState("");
  if (!open) return <button type="button" className="sg-paste-toggle" onClick={() => setOpen(true)}>{t("Songablauf-Link einfügen")}</button>;
  function check() {
    const payload = extractPayload(val);
    if (!payload) { setErr(t("Das sieht nicht nach einem Songablauf-Link aus.")); return; }
    setErr(""); onPayload(payload);
  }
  return (
    <div className="dy-glass sg-paste">
      <label className="sg-field">
        <span>{t("Link einfügen")}</span>
        <textarea rows={2} value={val} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={t("Link, den dir jemand geschickt hat")} onChange={(e) => { setVal(e.target.value); setErr(""); }} />
      </label>
      {err ? <p className="sg-flash" role="alert">{err}</p> : null}
      <div className="sg-paste-btns">
        <button type="button" className="sg-btn sg-btn-main" onClick={check} disabled={!val.trim()}>{t("Prüfen")}</button>
        <button type="button" className="sg-btn" onClick={() => { setOpen(false); setVal(""); setErr(""); }}>{t("Abbrechen")}</button>
      </div>
    </div>
  );
}

function ImportPreview({ incoming, songs, onImport, onCancel }) {
  const song = incoming.song;
  const clash = song && uniqueTitle(song.title, songs) !== song.title.trim();
  return (
    <div className="sg-wrap sg-import">
      <h2 className="sg-import-h">{t("Songablauf importieren?")}</h2>
      {incoming.status === "loading" ? <p className="sg-empty">{t("Link wird geprüft …")}</p> : null}
      {incoming.status === "error" ? (
        <>
          <p className="sg-flash" role="alert">{t(SHARE_ERRORS[incoming.code] || SHARE_ERRORS.bad)}</p>
          <button type="button" className="sg-new" onClick={onCancel}>{t("Zu meinen Songs")}</button>
        </>
      ) : null}
      {song ? (
        <>
          <Overview song={song} />
          <p className="sg-note sg-import-note">
            {clash ? t("Du hast schon einen Song mit diesem Namen. Er wird als „{name}“ neu hinzugefügt, nichts wird überschrieben.", { name: uniqueTitle(song.title, songs) }) : t("Er wird als neuer Song hinzugefügt. Nichts wird überschrieben.")}
          </p>
          <div className="sg-import-btns">
            <button type="button" className="sg-new sg-import-go" onClick={onImport}>{t("Importieren")}</button>
            <button type="button" className="sg-btn sg-import-no" onClick={onCancel}>{t("Verwerfen")}</button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function SongList({ songs, onOpen, onNew, onDelete, onPayload }) {
  const [confirmId, setConfirmId] = useState(null);
  const list = sortSongs(songs);
  return (
    <div className="sg-wrap">
      <button type="button" className="sg-new" onClick={onNew}>+ {t("Neuer Song")}</button>
      <PasteImport onPayload={onPayload} />
      {list.length === 0 ? <p className="sg-empty">{t("Noch keine Songs. Tippe auf „Neuer Song“ und tipp den Ablauf mit, während du den Song hörst.")}</p> : (
        <ul className="sg-songs">
          {list.map((s) => (
            <li key={s.id} className="dy-glass sg-song">
              <button type="button" className="sg-song-main" onClick={() => onOpen(s.id)}>
                <b>{s.title.trim() || t("Ohne Titel")}</b>
                {s.artist.trim() ? <span>{s.artist}</span> : null}
                <small>{partsText(s.parts.length)} · {barsText(totalBars(s))}{s.bpm ? ` · ${s.bpm} BPM` : ""}</small>
              </button>
              {confirmId === s.id ? (
                <div className="sg-confirm" role="alert">
                  <span>{t("Song löschen?")}</span>
                  <button type="button" className="sg-btn sg-btn-main" onClick={() => { setConfirmId(null); onDelete(s.id); }}>{t("Ja, löschen")}</button>
                  <button type="button" className="sg-btn" onClick={() => setConfirmId(null)}>{t("Abbrechen")}</button>
                </div>
              ) : (
                <button type="button" className="sg-ic sg-ic-del" onClick={() => setConfirmId(s.id)} aria-label={`${t("Löschen")}: ${s.title.trim() || t("Ohne Titel")}`} title={t("Löschen")}><Ico d={ICON.trash} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="sg-note">{t("Deine Songs bleiben auf diesem Gerät.")}</p>
    </div>
  );
}

export default function Songablauf() {
  const [songs, setSongs] = useState(loadSongs);
  const [openId, setOpenId] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [incoming, setIncoming] = useState(null); // { status: loading | ok | error, song?, code? }
  const first = useRef(true);
  const fromSync = useRef(false);
  const prevSongs = useRef(songs);
  const seq = useRef(0);

  // Nutzlast prüfen (entpacken, bereinigen) und als Vorschau zeigen. Neueste Anfrage gewinnt.
  function startImport(payload) {
    const n = ++seq.current;
    setIncoming({ status: "loading" });
    decodePayload(payload).then(
      (song) => { if (n === seq.current) setIncoming({ status: "ok", song }); },
      (e) => { if (n === seq.current) setIncoming({ status: "error", code: e instanceof ShareError ? e.code : "bad" }); },
    );
  }
  useEffect(() => {
    const check = () => { if (hasPendingShare()) startImport(takePendingShare()); };
    check();
    window.addEventListener("sf-share-link", check);
    return () => window.removeEventListener("sf-share-link", check);
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; prevSongs.current = songs; return; }
    if (fromSync.current) { fromSync.current = false; prevSongs.current = songs; return; }
    saveSession(SONGS_KEY, { songs });
    noteLocalSongsChanged(prevSongs.current, songs);
    prevSongs.current = songs;
  }, [songs]);

  useEffect(() => {
    const onSynced = () => {
      fromSync.current = true;
      setSongs(loadSongs());
    };
    window.addEventListener(SONGS_SYNCED_EVENT, onSynced);
    return () => window.removeEventListener(SONGS_SYNCED_EVENT, onSynced);
  }, []);

  const song = songs.find((s) => s.id === openId) || null;
  const replace = (next) => setSongs((list) => list.map((s) => (s.id === next.id ? next : s)));

  if (incoming) {
    return (
      <ImportPreview
        incoming={incoming}
        songs={songs}
        onCancel={() => { seq.current += 1; setIncoming(null); }}
        onImport={() => {
          const r = importSong(songs, incoming.song);
          seq.current += 1;
          setSongs(r.songs); setIncoming(null); setFresh(false); setOpenId(r.song.id);
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  if (song) {
    return <Editor key={song.id} song={song} fresh={fresh} onSong={replace} onBack={() => {
      // Ein neuer Song ohne Titel, Interpret und Teile wird beim Zurückgehen nicht aufgehoben.
      if (!song.title.trim() && !song.artist.trim() && !song.bpm && song.parts.length === 0) { deleteSongAudio(song.id); setSongs((l) => removeSong(l, song.id)); }
      setFresh(false); setOpenId(null);
    }} />;
  }
  return (
    <SongList
      songs={songs}
      onOpen={(id) => { setFresh(false); setOpenId(id); }}
      onNew={() => { const s = newSong(); setSongs((l) => [...l, s]); setFresh(true); setOpenId(s.id); window.scrollTo(0, 0); }}
      onDelete={(id) => { deleteSongAudio(id); setSongs((l) => removeSong(l, id)); }}
      onPayload={startImport}
    />
  );
}
