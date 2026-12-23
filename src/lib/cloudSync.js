// Optionales Cloud-Konto (Schritt 3): Abgleich für Songabläufe inkl. Skizzen.
// Modular aufgebaut, damit Schritt 4 (Journal) hier direkt andocken kann.
// Offline-first: Ohne Anmeldung, ohne Env-Vars oder offline passiert kein Cloud-Traffic.
// Reine Logik ohne React-Abhängigkeit, damit node --test sie direkt laden kann.
import { loadSession, saveSession } from "./session.js";
import { SONGS_KEY, normalizeSongs } from "./songs.js";
import { getCloudClient, getCloudSession, isCloudConfigured, onCloudAuthChange } from "./cloudAuth.js";

export const SYNC_META_KEY = "sync";
export const SONGS_SYNCED_EVENT = "sf-songs-synced";
export const SYNC_STATUS_EVENT = "sf-cloud-sync-status";
export const MAX_SONG_BYTES = 200000; // DB-Limit public.sft_songs: octet_length(data::text) <= 200000
export const MAX_SONG_ID_LEN = 160;   // DB-Limit public.sft_songs: char_length(id) between 1 and 160
export const SYNC_DEBOUNCE_MS = 2500;

const encoder = new TextEncoder();

export function emptySyncMeta() {
  return { v: 1, userId: null, songsLastServerAt: null, lastSyncedAt: 0, songs: {} };
}

export function normalizeSyncMeta(raw) {
  if (!raw || typeof raw !== "object") return emptySyncMeta();
  const songs = {};
  if (raw.songs && typeof raw.songs === "object") {
    for (const [id, entry] of Object.entries(raw.songs)) {
      if (!id || !entry || typeof entry !== "object") continue;
      songs[id] = {
        updatedAt: Math.max(0, Number(entry.updatedAt) || 0),
        deleted: !!entry.deleted,
        dirty: !!entry.dirty,
        synced: !!entry.synced,
      };
    }
  }
  return {
    v: 1,
    userId: typeof raw.userId === "string" && raw.userId ? raw.userId : null,
    songsLastServerAt: typeof raw.songsLastServerAt === "string" && raw.songsLastServerAt ? raw.songsLastServerAt : null,
    lastSyncedAt: Math.max(0, Number(raw.lastSyncedAt) || 0),
    songs,
  };
}

export function loadSyncMeta() {
  return normalizeSyncMeta(loadSession(SYNC_META_KEY, null));
}

export function saveSyncMeta(meta) {
  saveSession(SYNC_META_KEY, normalizeSyncMeta(meta));
}

// Setzt nur die Sync-Metadaten zurück (z. B. beim Abmelden). Lokale Songabläufe (sf.v1.songs) bleiben unangetastet.
export function resetSyncMeta() {
  saveSyncMeta(emptySyncMeta());
}

export function songByteLength(song) {
  try {
    return encoder.encode(JSON.stringify(song)).length;
  } catch {
    return Infinity;
  }
}

export function validateSongForCloud(song) {
  if (!song || typeof song !== "object") return { ok: false, reason: "invalid" };
  const id = typeof song.id === "string" ? song.id : "";
  if (id.length < 1 || id.length > MAX_SONG_ID_LEN) return { ok: false, reason: "id_length" };
  const bytes = songByteLength(song);
  if (bytes > MAX_SONG_BYTES) return { ok: false, reason: "too_large", bytes };
  return { ok: true, bytes };
}

function loadLocalSongs() {
  return normalizeSongs(loadSession(SONGS_KEY, { songs: [] }));
}

function saveLocalSongs(songs) {
  saveSession(SONGS_KEY, { songs });
}

function maxIso(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

// Merkt sich lokale Änderungen und Lösch-Tombstones in sf.v1.sync.
// Ein lokal gelöschter Song, der schon synchronisiert war, bekommt einen Tombstone (deleted: true, dirty: true).
export function applyLocalSongsDiff(metaRaw, prevSongs, nextSongs, now = Date.now()) {
  const meta = normalizeSyncMeta(metaRaw);
  const songsMeta = { ...meta.songs };
  const prevById = new Map((prevSongs || []).map((s) => [s.id, s]));
  const nextById = new Map((nextSongs || []).map((s) => [s.id, s]));
  let changed = false;

  for (const [id, song] of nextById.entries()) {
    const prev = prevById.get(id);
    const cur = songsMeta[id];
    const updatedAt = Math.max(0, Number(song.updated) || now);
    if (!prev || prev.updated !== song.updated || prev !== song) {
      if (!cur || cur.deleted || cur.updatedAt !== updatedAt || !cur.synced) {
        songsMeta[id] = {
          updatedAt,
          deleted: false,
          dirty: true,
          synced: !!cur?.synced,
        };
        changed = true;
      }
    }
  }

  for (const [id] of prevById.entries()) {
    if (nextById.has(id)) continue;
    const cur = songsMeta[id];
    if (cur?.synced) {
      // Bereits synchronisierter Song wurde lokal gelöscht -> Tombstone setzen.
      songsMeta[id] = {
        updatedAt: Math.max(now, (cur.updatedAt || 0) + 1),
        deleted: true,
        dirty: true,
        synced: true,
      };
      changed = true;
    } else if (cur) {
      // Noch nie in der Cloud gewesen -> einfach lokal aus den Metadaten entfernen.
      delete songsMeta[id];
      changed = true;
    }
  }

  return { meta: { ...meta, songs: songsMeta }, changed };
}

// Reine Merge-Funktion für Erst-Sync und inkrementellen Abgleich:
// - Nur lokal -> toPush
// - Nur in der Cloud (deleted = false) -> lokal übernehmen
// - Auf beiden Seiten -> höheres updated_at gewinnt (Last-Write-Wins); neueres deleted = true entfernt lokal
export function mergeSongLists({ localSongs, remoteRows, meta: metaRaw }) {
  const meta = normalizeSyncMeta(metaRaw);
  const songsMeta = { ...meta.songs };
  const byId = new Map((localSongs || []).map((s) => [s.id, s]));
  let changedLocal = false;
  let nextLastServerAt = meta.songsLastServerAt;

  for (const row of remoteRows || []) {
    if (!row || typeof row.id !== "string" || !row.id) continue;
    if (row.server_at) nextLastServerAt = maxIso(nextLastServerAt, row.server_at);
    const id = row.id;
    const remoteUpdated = Math.max(0, Number(row.updated_at) || 0);
    const remoteDeleted = !!row.deleted;
    const localSong = byId.get(id) || null;
    const localEntry = songsMeta[id] || null;
    const localUpdated = localSong
      ? Math.max(0, Number(localSong.updated) || 0)
      : localEntry?.deleted
        ? localEntry.updatedAt
        : -1;

    if (remoteUpdated > localUpdated) {
      if (remoteDeleted) {
        if (localSong) {
          byId.delete(id);
          changedLocal = true;
        }
        songsMeta[id] = { updatedAt: remoteUpdated, deleted: true, dirty: false, synced: true };
      } else if (row.data && typeof row.data === "object") {
        const normalized = normalizeSongs({ songs: [{ ...row.data, id, updated: remoteUpdated }] })[0];
        if (normalized) {
          byId.set(id, normalized);
          changedLocal = true;
          songsMeta[id] = { updatedAt: remoteUpdated, deleted: false, dirty: false, synced: true };
        }
      }
    } else if (localUpdated > remoteUpdated) {
      // Lokale Fassung (oder lokaler Tombstone) ist neuer -> zum Hochladen vormerken.
      songsMeta[id] = {
        updatedAt: localUpdated,
        deleted: !localSong && !!localEntry?.deleted,
        dirty: true,
        synced: true,
      };
    } else if (localUpdated >= 0) {
      // Gleicher Stand auf beiden Seiten.
      songsMeta[id] = {
        updatedAt: localUpdated,
        deleted: !localSong && (remoteDeleted || !!localEntry?.deleted),
        dirty: false,
        synced: true,
      };
    }
  }

  const toPush = [];
  for (const [id, song] of byId.entries()) {
    const entry = songsMeta[id];
    const updatedAt = Math.max(0, Number(song.updated) || 0);
    if (!entry || !entry.synced || entry.dirty || updatedAt > entry.updatedAt) {
      toPush.push({ id, data: song, updated_at: updatedAt, deleted: false });
      songsMeta[id] = { updatedAt, deleted: false, dirty: true, synced: !!entry?.synced };
    }
  }

  for (const [id, entry] of Object.entries(songsMeta)) {
    if (entry.deleted && entry.dirty && !byId.has(id)) {
      toPush.push({ id, data: null, updated_at: entry.updatedAt, deleted: true });
    }
  }

  return {
    mergedSongs: [...byId.values()],
    changedLocal,
    toPush,
    nextMeta: { ...meta, songsLastServerAt: nextLastServerAt, songs: songsMeta },
  };
}

// ---- Laufzeit-Status für die UI ----
let syncStatus = {
  state: "idle", // "idle" | "syncing" | "ok" | "offline" | "error"
  lastSyncedAt: 0,
  songCount: 0,
  oversizedCount: 0,
  message: "",
};

const statusListeners = new Set();

function emitStatus(patch) {
  syncStatus = { ...syncStatus, ...patch };
  for (const fn of statusListeners) {
    try { fn(syncStatus); } catch { /* ignore */ }
  }
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(SYNC_STATUS_EVENT, { detail: syncStatus }));
    }
  } catch { /* kein Fenster (Test) */ }
}

export function getSyncStatus() {
  if (syncStatus.state === "idle" && !syncStatus.lastSyncedAt) {
    const meta = loadSyncMeta();
    const count = loadLocalSongs().length;
    return { ...syncStatus, lastSyncedAt: meta.lastSyncedAt, songCount: count };
  }
  return { ...syncStatus };
}

export function onSyncStatusChange(fn) {
  if (typeof fn !== "function") return () => {};
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

export function resetSyncRuntimeForTests() {
  syncStatus = { state: "idle", lastSyncedAt: 0, songCount: 0, oversizedCount: 0, message: "" };
  inFlight = null;
  if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
}

function isOnlineNow(onlineOpt) {
  if (typeof onlineOpt === "boolean") return onlineOpt;
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  } catch { /* ignore */ }
  return true;
}

let inFlight = null;

export async function syncSongsNow(opts = {}) {
  if (inFlight && !opts.client) return inFlight;

  const run = async () => {
    const localSongs = loadLocalSongs();

    if (!opts.client && !isCloudConfigured(opts.env)) {
      emitStatus({ state: "idle", songCount: localSongs.length, oversizedCount: 0, message: "" });
      return { ok: false, reason: "unconfigured" };
    }

    if (!isOnlineNow(opts.online)) {
      const meta = loadSyncMeta();
      emitStatus({ state: "offline", lastSyncedAt: meta.lastSyncedAt, songCount: localSongs.length, message: "" });
      return { ok: false, reason: "offline" };
    }

    const client = opts.client || (await getCloudClient(opts));
    if (!client) {
      emitStatus({ state: "idle", songCount: localSongs.length, message: "" });
      return { ok: false, reason: "unconfigured" };
    }

    const sess = await getCloudSession({ client });
    const user = sess?.user || null;
    if (!user?.id) {
      emitStatus({ state: "idle", songCount: localSongs.length, oversizedCount: 0, message: "" });
      return { ok: false, reason: "signed_out" };
    }

    let meta = loadSyncMeta();
    // Nutzerwechsel: nur Sync-Metadaten zurücksetzen, lokale Songabläufe bleiben erhalten und werden zusammengeführt.
    if (meta.userId && meta.userId !== user.id) {
      meta = { ...emptySyncMeta(), userId: user.id };
    } else if (!meta.userId) {
      meta = { ...meta, userId: user.id };
    }

    emitStatus({ state: "syncing", songCount: localSongs.length, message: "" });

    try {
      // 1. Pull (inkrementell über songsLastServerAt, nutzt Index (user_id, server_at))
      let query = client
        .from("sft_songs")
        .select("id, data, updated_at, deleted, server_at")
        .eq("user_id", user.id);
      if (meta.songsLastServerAt) {
        query = query.gt("server_at", meta.songsLastServerAt);
      }
      const { data: remoteRows, error: pullErr } = await query.order("server_at", { ascending: true });
      if (pullErr) {
        emitStatus({ state: "error", lastSyncedAt: meta.lastSyncedAt, songCount: localSongs.length, message: pullErr.message || "pull_error" });
        return { ok: false, reason: "error", message: pullErr.message || "pull_error" };
      }

      // 2. Merge
      const merged = mergeSongLists({ localSongs, remoteRows: remoteRows || [], meta });
      const nextMeta = merged.nextMeta;

      // 3. Push (mit Größen- und ID-Prüfung gegen DB-Check)
      const validRows = [];
      const oversized = [];
      for (const item of merged.toPush) {
        if (item.deleted) {
          if (item.id.length >= 1 && item.id.length <= MAX_SONG_ID_LEN) {
            validRows.push({ user_id: user.id, id: item.id, data: null, updated_at: item.updated_at, deleted: true });
          }
          continue;
        }
        const v = validateSongForCloud(item.data);
        if (!v.ok) {
          if (v.reason === "too_large") oversized.push(item.id);
          continue;
        }
        validRows.push({ user_id: user.id, id: item.id, data: item.data, updated_at: item.updated_at, deleted: false });
      }

      if (validRows.length > 0) {
        const { data: pushedRows, error: pushErr } = await client
          .from("sft_songs")
          .upsert(validRows, { onConflict: "user_id,id" })
          .select("id, server_at");
        if (pushErr) {
          emitStatus({ state: "error", lastSyncedAt: meta.lastSyncedAt, songCount: merged.mergedSongs.length, message: pushErr.message || "push_error" });
          return { ok: false, reason: "error", message: pushErr.message || "push_error" };
        }
        for (const row of validRows) {
          const cur = nextMeta.songs[row.id];
          if (cur) nextMeta.songs[row.id] = { ...cur, dirty: false, synced: true };
        }
        for (const pr of pushedRows || []) {
          if (pr?.server_at) nextMeta.songsLastServerAt = maxIso(nextMeta.songsLastServerAt, pr.server_at);
        }
      }

      // 4. Lokale Songs + Metadaten sichern
      if (merged.changedLocal) {
        saveLocalSongs(merged.mergedSongs);
        try {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent(SONGS_SYNCED_EVENT, { detail: { count: merged.mergedSongs.length } }));
          }
        } catch { /* kein Fenster */ }
      }

      const now = opts.now ?? Date.now();
      nextMeta.lastSyncedAt = now;
      nextMeta.userId = user.id;
      saveSyncMeta(nextMeta);

      emitStatus({
        state: "ok",
        lastSyncedAt: now,
        songCount: merged.mergedSongs.length,
        oversizedCount: oversized.length,
        message: "",
      });

      return {
        ok: true,
        pulled: (remoteRows || []).length,
        pushed: validRows.length,
        changedLocal: merged.changedLocal,
        oversized,
        songCount: merged.mergedSongs.length,
        lastSyncedAt: now,
      };
    } catch (e) {
      const msg = e?.message || "sync_error";
      emitStatus({ state: "error", lastSyncedAt: meta.lastSyncedAt, songCount: localSongs.length, message: msg });
      return { ok: false, reason: "error", message: msg };
    }
  };

  if (opts.client) return run();
  inFlight = run().finally(() => { inFlight = null; });
  return inFlight;
}

let debounceTimer = null;

export function scheduleSongsSync(delayMs = SYNC_DEBOUNCE_MS) {
  if (!isCloudConfigured()) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    syncSongsNow().catch(() => {});
  }, delayMs);
}

// Von Songablauf.jsx nach jeder lokalen Änderung (Bearbeiten, Skizze, Import, Löschen) aufgerufen.
export function noteLocalSongsChanged(prevSongs, nextSongs, now = Date.now()) {
  const { meta, changed } = applyLocalSongsDiff(loadSyncMeta(), prevSongs, nextSongs, now);
  if (changed) saveSyncMeta(meta);
  if (changed) scheduleSongsSync();
}

// Lebenszyklus in App.jsx: App-Start, Login/Logout, Vordergrund & Wieder-Online.
export function startCloudSyncLifecycle() {
  if (!isCloudConfigured()) return () => {};
  let alive = true;
  let unsubAuth = () => {};

  // Sofortiger Erst-Check beim App-Start (nur wenn angemeldet)
  syncSongsNow().catch(() => {});

  onCloudAuthChange((event) => {
    if (!alive) return;
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
      syncSongsNow().catch(() => {});
    } else if (event === "SIGNED_OUT") {
      resetSyncMeta();
      emitStatus({ state: "idle", lastSyncedAt: 0, songCount: loadLocalSongs().length, oversizedCount: 0, message: "" });
    }
  }).then((off) => {
    if (alive) unsubAuth = off;
    else off();
  });

  const onVis = () => {
    if (document.visibilityState === "visible") syncSongsNow().catch(() => {});
  };
  const onOnline = () => {
    syncSongsNow().catch(() => {});
  };

  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  if (typeof window !== "undefined") window.addEventListener("online", onOnline);

  return () => {
    alive = false;
    unsubAuth();
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
    if (typeof window !== "undefined") window.removeEventListener("online", onOnline);
  };
}
