// Songablauf (Labs, Vollversion): Struktur eines Songs mittippen, während man ihn hört.
// Bausteine antippen -> Teil hängt hinten an; je Teil Takte (Schnelltasten, +/−, freie Zahl) und zwei Notizfelder.
// Alles bleibt lokal auf dem Gerät (sf.v1.songs), kein Server.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getLang, t } from "./i18n.js";
import { loadSession, saveSession } from "./session.js";
import {
  PART_TYPES, QUICK_BARS, SONGS_KEY, addPart, barsShort, duplicatePart, hasNotes, movePart, newSong, normalizeSongs, nudgeBars, parseBars,
  partAbbrevs, partLabel, removePart, removeSong, setField, sortSongs, totalBars, updatePart, MAX_FIELD, MAX_TITLE,
} from "./songs.js";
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
};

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

function PartRow({ part, index, last, confirming, onChange, onNudge, onMove, onDup, onAskDelete, onDelete, onCancelDelete }) {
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
      <label className="sg-field">
        <span>{t("Text / Lyrics")}</span>
        <textarea rows={2} maxLength={MAX_FIELD} placeholder={t("z. B. instrumental oder eine Textzeile")} value={part.text} onChange={(e) => onChange({ text: e.target.value })} />
      </label>
      <label className="sg-field">
        <span>{t("Drums")}</span>
        <textarea rows={2} maxLength={MAX_FIELD} placeholder={t("z. B. Ride, Crash auf 1 alle 2 Takte")} value={part.drums} onChange={(e) => onChange({ drums: e.target.value })} />
      </label>
    </li>
  );
}


function Overview({ song }) {
  const title = song.title.trim() || t("Ohne Titel");
  const artist = song.artist.trim();
  const abbrevs = partAbbrevs(song.parts, getLang());
  return (
    <div className="sg-sheet">
      <header className="sg-sheet-head">
        <h2>{title}</h2>
        {artist ? <p className="sg-sheet-artist">{artist}</p> : null}
        <p className="sg-sheet-sum">{barsText(totalBars(song))} · {partsText(song.parts.length)}</p>
      </header>
      <ol className="sg-sheet-rows">
        {song.parts.map((p, i) => {
          const text = String(p.text || "").trim();
          const drums = String(p.drums || "").trim();
          const full = displayName(p);
          return (
            <li key={p.id} className="sg-sheet-row">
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
    <div className={overview ? "sg-wrap is-sheet" : "sg-wrap"}>
      <div className="sg-nav">
        <button type="button" className="ghost sg-back" onClick={onBack}><Ico d={ICON.back} /> {t("Meine Songs")}</button>
        {count > 0 ? (
          <button type="button" className={overview ? "ghost sg-toggle on" : "ghost sg-toggle"} aria-pressed={overview} onClick={() => setOverview((v) => !v)}>
            {overview ? t("Bearbeiten") : t("Gesamtansicht")}
          </button>
        ) : null}
      </div>
      {overview ? <Overview song={song} /> : (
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
      </div>
      {count === 0 ? <p className="sg-empty">{t("Tippe unten auf einen Baustein, um den Ablauf aufzubauen.")}</p> : (
        <ol className="sg-list">
          {song.parts.map((p, i) => (
            <PartRow
              key={p.id}
              part={p}
              index={i}
              last={i === count - 1}
              confirming={confirmId === p.id}
              onChange={(patch) => onSong(updatePart(song, p.id, patch))}
              onNudge={(d) => onSong(nudgeBars(song, p.id, d))}
              onMove={(d) => onSong(movePart(song, p.id, d))}
              onDup={() => { const r = duplicatePart(song, p.id); scrollTo.current = r.part?.id || null; onSong(r.song); }}
              onAskDelete={() => (hasNotes(p) ? setConfirmId(p.id) : onSong(removePart(song, p.id)))}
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
    </div>
  );
}

function SongList({ songs, onOpen, onNew, onDelete }) {
  const [confirmId, setConfirmId] = useState(null);
  const list = sortSongs(songs);
  return (
    <div className="sg-wrap">
      <button type="button" className="sg-new" onClick={onNew}>+ {t("Neuer Song")}</button>
      {list.length === 0 ? <p className="sg-empty">{t("Noch keine Songs. Tippe auf „Neuer Song“ und tipp den Ablauf mit, während du den Song hörst.")}</p> : (
        <ul className="sg-songs">
          {list.map((s) => (
            <li key={s.id} className="dy-glass sg-song">
              <button type="button" className="sg-song-main" onClick={() => onOpen(s.id)}>
                <b>{s.title.trim() || t("Ohne Titel")}</b>
                {s.artist.trim() ? <span>{s.artist}</span> : null}
                <small>{partsText(s.parts.length)} · {barsText(totalBars(s))}</small>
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
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    saveSession(SONGS_KEY, { songs });
  }, [songs]);

  const song = songs.find((s) => s.id === openId) || null;
  const replace = (next) => setSongs((list) => list.map((s) => (s.id === next.id ? next : s)));

  if (song) {
    return <Editor key={song.id} song={song} fresh={fresh} onSong={replace} onBack={() => {
      // Ein neuer Song ohne Titel, Interpret und Teile wird beim Zurückgehen nicht aufgehoben.
      if (!song.title.trim() && !song.artist.trim() && song.parts.length === 0) setSongs((l) => removeSong(l, song.id));
      setFresh(false); setOpenId(null);
    }} />;
  }
  return (
    <SongList
      songs={songs}
      onOpen={(id) => { setFresh(false); setOpenId(id); }}
      onNew={() => { const s = newSong(); setSongs((l) => [...l, s]); setFresh(true); setOpenId(s.id); window.scrollTo(0, 0); }}
      onDelete={(id) => setSongs((l) => removeSong(l, id))}
    />
  );
}
