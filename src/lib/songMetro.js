// Metronom aus dem Songablauf: Das Metronom der App geht von 30 bis 260 BPM, das Song-Tempo von 20 bis 400.
// Liegt das Song-Tempo außerhalb, startet das Metronom an der Grenze und zeigt einen kurzen Hinweis.
export const METRO_MIN = 30;
export const METRO_MAX = 260;

// Liefert { bpm, clamped } mit clamped = "high" (über 260), "low" (unter 30) oder null.
// Ohne gültiges Song-Tempo: null (dann gibt es keinen Metronom-Knopf).
export function songMetroTempo(songBpm) {
  const n = typeof songBpm === "string" && /^\d{1,3}$/.test(songBpm.trim()) ? Number(songBpm) : songBpm;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const r = Math.round(n);
  if (r <= 0) return null;
  if (r > METRO_MAX) return { bpm: METRO_MAX, clamped: "high" };
  if (r < METRO_MIN) return { bpm: METRO_MIN, clamped: "low" };
  return { bpm: r, clamped: null };
}
