import { useEffect, useRef, useState } from "react";
import { TileIcon } from "./HomeIcons.jsx";
import { PaidMark } from "./PaidMark.jsx";
import { t } from "./i18n.js";
import { isDefaultOrder, loadHomeLayout, moveTile, normalizeOrder, saveHomeLayout, HOME_TILE_IDS } from "./homeOrder.js";

// Kacheln der Startseite: Standardansicht, „Kurzansicht“ (Symbol + Titel, zwei pro Zeile) und der Anpassen-Modus
// (Reihenfolge per Pfeilen, Kurzansicht an/aus, Zurücksetzen). Welche Kacheln es gibt, ob sie gesperrt sind und was
// beim Antippen passiert, bestimmt die App - hier wird nur sortiert und anders gezeigt.
// tile: { id, cls, kicker, title, lead, go, locked, pre, onClick }

function Chevron({ dir }) {
  const d = { up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", prev: "M15 6l-6 6 6 6", next: "M9 6l6 6-6 6" }[dir];
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

function Switch({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={on ? "dy-switch on" : "dy-switch"} onClick={() => onChange(!on)}>
      <span className="dy-knob" aria-hidden="true" />
    </button>
  );
}

export default function HomeTiles({ tiles, onEditChange }) {
  const [layout, setLayout] = useState(loadHomeLayout);
  const [editing, setEditing] = useState(false);
  const barRef = useRef(null);

  const known = HOME_TILE_IDS;
  const byId = new Map(tiles.map((x) => [x.id, x]));
  const order = normalizeOrder(layout.order, known);
  const shown = order.filter((id) => byId.has(id)).map((id) => byId.get(id));
  const isVisible = (id) => byId.has(id);

  function update(next) {
    const merged = { ...layout, ...next };
    setLayout(merged);
    saveHomeLayout(merged);
  }
  function move(id, dir) { update({ order: moveTile(order, id, dir, isVisible) }); }
  function setEdit(on) { setEditing(on); onEditChange?.(on); }

  useEffect(() => () => onEditChange?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!editing) return;
    // Beim Öffnen die Leiste nach oben holen (Einstieg und Tagesquest sind im Anpassen-Modus ausgeblendet).
    const r = window.requestAnimationFrame(() => barRef.current?.scrollIntoView?.({ block: "start" }));
    return () => window.cancelAnimationFrame(r);
  }, [editing]);

  const compact = layout.compact;
  const isDefault = isDefaultOrder(order) && !compact;

  function renderTile(x, i) {
    const lock = x.locked ? <span className="mini-lock"><PaidMark icon size={18} /></span> : null;
    if (editing) {
      const grid = compact;
      const first = i === 0;
      const last = i === shown.length - 1;
      return (
        <div key={x.id} className="card card-mini card-edit" data-tile={x.id}>
          <TileIcon name={x.id} />
          <div className="card-title">{x.title}</div>
          {lock}
          <div className="mini-move">
            <button type="button" className="mini-arrow" disabled={first} aria-label={t(grid ? "{name} nach vorn" : "{name} nach oben", { name: x.title })} onClick={() => move(x.id, -1)}>
              <Chevron dir={grid ? "prev" : "up"} />
            </button>
            <button type="button" className="mini-arrow" disabled={last} aria-label={t(grid ? "{name} nach hinten" : "{name} nach unten", { name: x.title })} onClick={() => move(x.id, 1)}>
              <Chevron dir={grid ? "next" : "down"} />
            </button>
          </div>
        </div>
      );
    }
    if (compact) {
      return (
        <button key={x.id} className={`card has-icon card-mini${x.cls ? ` ${x.cls}` : ""}`} type="button" data-tile={x.id} {...x.pre} onClick={x.onClick}>
          <TileIcon name={x.id} />
          <div className="card-title">{x.title}</div>
          {lock}
        </button>
      );
    }
    return (
      <button key={x.id} className={`card has-icon${x.cls ? ` ${x.cls}` : ""}`} type="button" data-tile={x.id} {...x.pre} onClick={x.onClick}>
        <TileIcon name={x.id} />
        <div className="card-kicker">{x.kicker}</div>
        <div className="card-title">{x.title}</div>
        <div className="card-lead">{x.lead}</div>
        <div className="card-go">{x.go}</div>
      </button>
    );
  }

  return (
    <>
      {editing ? (
        <section className="home-edit-panel" ref={barRef} aria-labelledby="home-edit-title">
          <h2 id="home-edit-title" className="home-edit-title">{t("Startseite anpassen")}</h2>
          <p className="home-edit-hint">{t("Mit den Pfeilen schiebst du eine Kachel an eine andere Stelle.")}</p>
          <div className="home-edit-switch">
            <div className="home-edit-switch-text">
              <div className="home-edit-switch-title">{t("Kurzansicht")}</div>
              <div className="home-edit-hint">{t("Nur Symbol und Titel, zwei Kacheln nebeneinander.")}</div>
            </div>
            <Switch on={compact} onChange={(v) => update({ compact: v })} label={t("Kurzansicht")} />
          </div>
          <div className="home-edit-actions">
            <button type="button" className="home-edit-btn" disabled={isDefault} onClick={() => update({ order: [...HOME_TILE_IDS], compact: false })}>{t("Zurücksetzen")}</button>
            <button type="button" className="home-edit-btn is-primary" onClick={() => setEdit(false)}>{t("Fertig")}</button>
          </div>
        </section>
      ) : (
        <div className="home-edit-row">
          <button type="button" className="home-edit-btn is-quiet" onClick={() => setEdit(true)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="M8 4v16M8 4L4.5 7.5M8 4l3.5 3.5M16 20V4M16 20l-3.5-3.5M16 20l3.5-3.5" />
            </svg>
            {t("Anpassen")}
          </button>
        </div>
      )}
      <div className={`cards${compact || editing ? " is-mini" : ""}${compact ? " is-grid" : ""}${editing ? " is-edit" : ""}`}>
        {shown.map(renderTile)}
      </div>
    </>
  );
}
