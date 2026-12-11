import { getLang, t } from "./i18n.js";
import { NEWS_MEDIA } from "./newsMedia.js";

// Kurze Bildfolgen für „Neu in Schlagfertig“ und die Neuigkeiten-Seite. Die Dateien liegen in public/news/
// (nicht im App-Paket), werden erst geladen, wenn die Stelle sichtbar wird (loading="lazy"), und stehen
// je Sprache da. Bei „Bewegung reduzieren“ zeigt der Browser stattdessen das Standbild.
export default function NewsMedia({ id }) {
  const m = NEWS_MEDIA[id];
  if (!m) return null;
  const l = getLang() === "en" ? "en" : "de";
  const base = `${import.meta.env.BASE_URL}news/${m.file}-${l}`;
  return (
    <figure className="news-media">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet={`${base}-still.webp`} type="image/webp" />
        <img src={`${base}.webp`} width={m.width} height={m.height} loading="lazy" decoding="async" alt={t(m.alt)} />
      </picture>
    </figure>
  );
}
