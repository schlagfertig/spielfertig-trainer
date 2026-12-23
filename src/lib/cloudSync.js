// Optionales Cloud-Konto (Schritt 3 + Schritt 4): Abgleich für Songabläufe (inkl. Skizzen) und Journal
// (Tagebuch, Hausaufgaben, Karteikasten).
// Offline-first: Ohne Anmeldung, ohne Env-Vars oder offline passiert kein Cloud-Traffic.
// Reine Logik ohne React-Abhängigkeit, damit node --test sie direkt laden kann.
import { loadSession, saveSession } from "./session.js";
import { SONGS_KEY, normalizeSongs } from "./songs.js";
import { MAX_ENTRIES, normalizeLog } from "./practiceLog.js";
import { CARD_KEY, HW_KEY, MAX_ITEMS, normalizeCards, normalizeHw } from "./journal.js";
import { getCloudClient, getCloudSession, isCloudConfigured, onCloudAuthChange } from "./cloudAuth.js";

export const SYNC_META_KEY = "sync";
export const DIARY_KEY = "diary";
export const SONGS_SYNCED_EVENT = "sf-songs-synced";
export const JOURNAL_SYNCED_EVENT = "sf-journal-synced";
export const SYNC_STATUS_EVENT = "sf-cloud-sync-status";
export const MAX_SONG_BYTES = 200000;    // DB-Limit public.sft_songs: octet_length(data::text) <= 200000
export const MAX_JOURNAL_BYTES = 50000;  // DB-Limit public.sft_journal: octet_length(data::text) <= 50000
export const MAX_ID_LEN = 160;           // DB-Limit: char_length(id) between 1 and 160
export const MAX_SONG_ID_LEN = MAX_ID_LEN;
export const JOURNAL_KINDS = ["diary", "hw", "card"];
export const SYNC_DEBOUNCE_MS = 2500;

const encoder = new TextEncoder();

export const journalMetaKey = (kind, id) => `${kind}:${id}`;

export function emptySyncMeta() {
  return {
    v: 1,
    userId: null,
    songsLastServerAt: null,
    journalLastServerAt: null,
    lastSyncedAt: 0,
    songs: {},
    journal: {},
  };
}

function normEntryMap(rawMap) {
  const out = {};
  if (!rawMap || typeof rawMap !== "object") return out;
  for (const [key, entry] of Object.entries(rawMap)) {
    if (!key || !entry || typeof entry !== "object") continue;
    out[key] = {
      updatedAt: Math.max(0, Number(entry.updatedAt) || 0),
      deleted: !!entry.deleted,
      dirty: !!entry.dirty,
      synced: !!entry.synced,
    };
  }
  return out;
}

export function normalizeSyncMeta(raw) {
  if (!raw || typeof raw !== "object") return emptySyncMeta();
  return {
    v: 1,
    userId: typeof raw.userId === "string" && raw.userId ? raw.userId : null,
    songsLastServerAt: typeof raw.songsLastServerAt === "string" && raw.songsLastServerAt ? raw.songsLastServerAt : null,
    journalLastServerAt: typeof raw.journalLastServerAt === "string" && raw.journalLastServerAt ? raw.journalLastServerAt : null,
    lastSyncedAt: Math.max(0, Number(raw.lastSyncedAt) || 0),
    songs: normEntryMap(raw.songs),
    journal: normEntryMap(raw.journal),
  };
}

export function loadSyncMeta() {
  return normalizeSyncMeta(loadSession(SYNC_META_KEY, null));
}

export function saveSyncMeta(meta) {
  saveSession(SYNC_META_KEY, normalizeSyncMeta(meta));
}

// Setzt nur die Sync-Metadaten zurück (z. B. beim Abmelden). Lokale Songs & Journal bleiben unangetastet.
export function resetSyncMeta() {
  saveSyncMeta(emptySyncMeta());
}

export function jsonByteLength(obj) {
  try {
    return encoder.encode(JSON.stringify(obj)).length;
  } catch {
    return Infinity;
  }
}

export const songByteLength = jsonByteLength;

export function validateSongForCloud(song) {
  if (!song || typeof song !== "object") return { ok: false, reason: "invalid" };
  const id = typeof song.id === "string" ? song.id : "";
  if (id.length < 1 || id.length > MAX_ID_LEN) return { ok: false, reason: "id_length" };
  const bytes = jsonByteLength(song);
  if (bytes > MAX_SONG_BYTES) return { ok: false, reason: "too_large", bytes };
  return { ok: true, bytes };
}

export function validateJournalItemForCloud(kind, id, item) {
  if (!JOURNAL_KINDS.includes(kind)) return { ok: false, reason: "invalid_kind" };
  if (typeof id !== "string" || id.length < 1 || id.length > MAX_ID_LEN) return { ok: false, reason: "id_length" };
  if (!item || typeof item !== "object") return { ok: false, reason: "invalid" };
  const bytes = jsonByteLength(item);
  if (bytes > MAX_JOURNAL_BYTES) return { ok: false, reason: "too_large", bytes };
  return { ok: true, bytes };
}

function loadLocalSongs() {
  return normalizeSongs(loadSession(SONGS_KEY, { songs: [] }));
}

function saveLocalSongs(songs) {
  saveSession(SONGS_KEY, { songs });
}

function loadLocalJournal() {
  return {
    diary: normalizeLog(loadSession(DIARY_KEY, { entries: [] })).entries,
    hw: normalizeHw(loadSession(HW_KEY, { items: [] })).items,
    card: normalizeCards(loadSession(CARD_KEY, { cards: [] })).cards,
  };
}

function countLocalJournal() {
  const j = loadLocalJournal();
  return j.diary.length + j.hw.length + j.card.length;
}

function journalItemId(kind, item) {
  if (!item || typeof item !== "object") return "";
  if (kind === "diary") return typeof item.id === "string" ? item.id : "";
  if (kind === "hw") return typeof item.key === "string" ? item.key : "";
  if (kind === "card") return item.rud != null ? String(item.rud) : "";
  return "";
}

function journalItemTimestamp(kind, item, fallback = 0) {
  if (!item || typeof item !== "object") return fallback;
  if (kind === "diary") return Math.max(0, Number(item.at) || fallback);
  if (kind === "hw") return Math.max(0, Number(item.doneAt) || 0, Number(item.lastAt) || 0, Number(item.at) || 0, fallback);
  if (kind === "card") return Math.max(0, Number(item.lastAt) || 0, Number(item.at) || 0, fallback);
  return fallback;
}

function maxIso(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

// ---- Lokale Diffs: Songs ----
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
        songsMeta[id] = { updatedAt, deleted: false, dirty: true, synced: !!cur?.synced };
        changed = true;
      }
    }
  }

  for (const [id] of prevById.entries()) {
    if (nextById.has(id)) continue;
    const cur = songsMeta[id];
    if (cur?.synced) {
      songsMeta[id] = { updatedAt: Math.max(now, (cur.updatedAt || 0) + 1), deleted: true, dirty: true, synced: true };
      changed = true;
    } else if (cur) {
      delete songsMeta[id];
      changed = true;
    }
  }

  return { meta: { ...meta, songs: songsMeta }, changed };
}

// ---- Lokale Diffs: Journal (diary | hw | card) ----
export function applyLocalJournalDiff(metaRaw, kind, prevItems, nextItems, now = Date.now()) {
  if (!JOURNAL_KINDS.includes(kind)) return { meta: normalizeSyncMeta(metaRaw), changed: false };
  const meta = normalizeSyncMeta(metaRaw);
  const journalMeta = { ...meta.journal };
  const prevById = new Map((prevItems || []).map((x) => [journalItemId(kind, x), x]).filter(([id]) => !!id));
  const nextById = new Map((nextItems || []).map((x) => [journalItemId(kind, x), x]).filter(([id]) => !!id));
  let changed = false;

  for (const [id, item] of nextById.entries()) {
    const prev = prevById.get(id);
    const mk = journalMetaKey(kind, id);
    const cur = journalMeta[mk];
    const same = prev && JSON.stringify(prev) === JSON.stringify(item);
    if (!same) {
      const updatedAt = Math.max(now, journalItemTimestamp(kind, item, now), (cur?.updatedAt || 0) + 1);
      journalMeta[mk] = { updatedAt, deleted: false, dirty: true, synced: !!cur?.synced };
      changed = true;
    }
  }

  for (const [id] of prevById.entries()) {
    if (nextById.has(id)) continue;
    const mk = journalMetaKey(kind, id);
    const cur = journalMeta[mk];
    if (cur?.synced) {
      journalMeta[mk] = { updatedAt: Math.max(now, (cur.updatedAt || 0) + 1), deleted: true, dirty: true, synced: true };
      changed = true;
    } else if (cur) {
      delete journalMeta[mk];
      changed = true;
    }
  }

  return { meta: { ...meta, journal: journalMeta }, changed };
}

// ---- Merge: Songs ----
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
        if (localSong) { byId.delete(id); changedLocal = true; }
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
      songsMeta[id] = { updatedAt: localUpdated, deleted: !localSong && !!localEntry?.deleted, dirty: true, synced: true };
    } else if (localUpdated >= 0) {
      songsMeta[id] = { updatedAt: localUpdated, deleted: !localSong && (remoteDeleted || !!localEntry?.deleted), dirty: false, synced: true };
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

// ---- Merge: Journal (diary, hw, card) ----
function normalizeRemoteJournalItem(kind, id, data) {
  if (!data || typeof data !== "object") return null;
  if (kind === "diary") {
    return normalizeLog({ entries: [{ ...data, id }] }).entries[0] || null;
  }
  if (kind === "hw") {
    return normalizeHw({ items: [{ ...data, key: id }] }).items[0] || null;
  }
  if (kind === "card") {
    return normalizeCards({ cards: [{ ...data, rud: Number(id) }] }).cards[0] || null;
  }
  return null;
}

export function mergeJournalData({ local, remoteRows, meta: metaRaw }) {
  const meta = normalizeSyncMeta(metaRaw);
  const journalMeta = { ...meta.journal };
  const maps = {
    diary: new Map((local?.diary || []).map((x) => [journalItemId("diary", x), x]).filter(([id]) => !!id)),
    hw: new Map((local?.hw || []).map((x) => [journalItemId("hw", x), x]).filter(([id]) => !!id)),
    card: new Map((local?.card || []).map((x) => [journalItemId("card", x), x]).filter(([id]) => !!id)),
  };
  const changedKinds = { diary: false, hw: false, card: false };
  let nextLastServerAt = meta.journalLastServerAt;

  for (const row of remoteRows || []) {
    if (!row || !JOURNAL_KINDS.includes(row.kind) || typeof row.id !== "string" || !row.id) continue;
    if (row.server_at) nextLastServerAt = maxIso(nextLastServerAt, row.server_at);
    const { kind, id } = row;
    const mk = journalMetaKey(kind, id);
    const remoteUpdated = Math.max(0, Number(row.updated_at) || 0);
    const remoteDeleted = !!row.deleted;
    const map = maps[kind];
    const localItem = map.get(id) || null;
    const localEntry = journalMeta[mk] || null;
    const localUpdated = localItem
      ? Math.max(localEntry?.updatedAt || 0, journalItemTimestamp(kind, localItem, 0))
      : localEntry?.deleted
        ? localEntry.updatedAt
        : -1;

    if (remoteUpdated > localUpdated) {
      if (remoteDeleted) {
        if (localItem) { map.delete(id); changedKinds[kind] = true; }
        journalMeta[mk] = { updatedAt: remoteUpdated, deleted: true, dirty: false, synced: true };
      } else {
        const clean = normalizeRemoteJournalItem(kind, id, row.data);
        if (clean) {
          map.set(id, clean);
          changedKinds[kind] = true;
          journalMeta[mk] = { updatedAt: Math.max(remoteUpdated, journalItemTimestamp(kind, clean, 0)), deleted: false, dirty: false, synced: true };
        }
      }
    } else if (localUpdated > remoteUpdated) {
      journalMeta[mk] = { updatedAt: localUpdated, deleted: !localItem && !!localEntry?.deleted, dirty: true, synced: true };
    } else if (localUpdated >= 0) {
      journalMeta[mk] = { updatedAt: localUpdated, deleted: !localItem && (remoteDeleted || !!localEntry?.deleted), dirty: false, synced: true };
    }
  }

  const toPush = [];
  for (const kind of JOURNAL_KINDS) {
    for (const [id, item] of maps[kind].entries()) {
      const mk = journalMetaKey(kind, id);
      const entry = journalMeta[mk];
      const updatedAt = Math.max(entry?.updatedAt || 0, journalItemTimestamp(kind, item, 0));
      if (!entry || !entry.synced || entry.dirty || updatedAt > entry.updatedAt) {
        toPush.push({ kind, id, data: item, updated_at: updatedAt, deleted: false });
        journalMeta[mk] = { updatedAt, deleted: false, dirty: true, synced: !!entry?.synced };
      }
    }
  }

  for (const [mk, entry] of Object.entries(journalMeta)) {
    if (!entry.deleted || !entry.dirty) continue;
    const sep = mk.indexOf(":");
    if (sep <= 0) continue;
    const kind = mk.slice(0, sep);
    const id = mk.slice(sep + 1);
    if (!JOURNAL_KINDS.includes(kind) || maps[kind].has(id)) continue;
    toPush.push({ kind, id, data: null, updated_at: entry.updatedAt, deleted: true });
  }

  const diaryList = [...maps.diary.values()].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, MAX_ENTRIES);
  const hwList = [...maps.hw.values()].slice(0, MAX_ITEMS);
  const cardList = [...maps.card.values()].slice(0, MAX_ITEMS);

  return {
    merged: { diary: diaryList, hw: hwList, card: cardList },
    changedKinds,
    changedLocal: changedKinds.diary || changedKinds.hw || changedKinds.card,
    toPush,
    nextMeta: { ...meta, journalLastServerAt: nextLastServerAt, journal: journalMeta },
  };
}

// ---- Laufzeit-Status für die UI ----
let syncStatus = {
  state: "idle", // "idle" | "syncing" | "ok" | "offline" | "error"
  lastSyncedAt: 0,
  songCount: 0,
  journalCount: 0,
  oversizedCount: 0,
  journalOversizedCount: 0,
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
    return {
      ...syncStatus,
      lastSyncedAt: meta.lastSyncedAt,
      songCount: loadLocalSongs().length,
      journalCount: countLocalJournal(),
    };
  }
  return { ...syncStatus };
}

export function onSyncStatusChange(fn) {
  if (typeof fn !== "function") return () => {};
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

export function resetSyncRuntimeForTests() {
  syncStatus = { state: "idle", lastSyncedAt: 0, songCount: 0, journalCount: 0, oversizedCount: 0, journalOversizedCount: 0, message: "" };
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

function prepareMetaForUser(userId) {
  let meta = loadSyncMeta();
  if (meta.userId && meta.userId !== userId) {
    meta = { ...emptySyncMeta(), userId };
  } else if (!meta.userId) {
    meta = { ...meta, userId };
  }
  return meta;
}

async function resolveAuthAndClient(opts) {
  const songCount = loadLocalSongs().length;
  const journalCount = countLocalJournal();
  if (!opts.client && !isCloudConfigured(opts.env)) {
    emitStatus({ state: "idle", songCount, journalCount, oversizedCount: 0, journalOversizedCount: 0, message: "" });
    return { ok: false, reason: "unconfigured" };
  }
  if (!isOnlineNow(opts.online)) {
    const meta = loadSyncMeta();
    emitStatus({ state: "offline", lastSyncedAt: meta.lastSyncedAt, songCount, journalCount, message: "" });
    return { ok: false, reason: "offline" };
  }
  const client = opts.client || (await getCloudClient(opts));
  if (!client) {
    emitStatus({ state: "idle", songCount, journalCount, message: "" });
    return { ok: false, reason: "unconfigured" };
  }
  const sess = await getCloudSession({ client });
  const user = sess?.user || null;
  if (!user?.id) {
    emitStatus({ state: "idle", songCount, journalCount, oversizedCount: 0, journalOversizedCount: 0, message: "" });
    return { ok: false, reason: "signed_out" };
  }
  return { ok: true, client, user, songCount, journalCount };
}

async function runSongsSync(client, user, opts) {
  const localSongs = loadLocalSongs();
  const meta = prepareMetaForUser(user.id);

  let query = client
    .from("sft_songs")
    .select("id, data, updated_at, deleted, server_at")
    .eq("user_id", user.id);
  if (meta.songsLastServerAt) query = query.gt("server_at", meta.songsLastServerAt);
  const { data: remoteRows, error: pullErr } = await query.order("server_at", { ascending: true });
  if (pullErr) return { ok: false, reason: "error", message: pullErr.message || "pull_error" };

  const merged = mergeSongLists({ localSongs, remoteRows: remoteRows || [], meta });
  const nextMeta = merged.nextMeta;

  const validRows = [];
  const oversized = [];
  for (const item of merged.toPush) {
    if (item.deleted) {
      if (item.id.length >= 1 && item.id.length <= MAX_ID_LEN) {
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
    if (pushErr) return { ok: false, reason: "error", message: pushErr.message || "push_error" };
    for (const row of validRows) {
      const cur = nextMeta.songs[row.id];
      if (cur) nextMeta.songs[row.id] = { ...cur, dirty: false, synced: true };
    }
    for (const pr of pushedRows || []) {
      if (pr?.server_at) nextMeta.songsLastServerAt = maxIso(nextMeta.songsLastServerAt, pr.server_at);
    }
  }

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

  return {
    ok: true,
    pulled: (remoteRows || []).length,
    pushed: validRows.length,
    changedLocal: merged.changedLocal,
    oversized,
    songCount: merged.mergedSongs.length,
    lastSyncedAt: now,
  };
}

async function runJournalSync(client, user, opts) {
  const local = loadLocalJournal();
  const meta = prepareMetaForUser(user.id);

  let query = client
    .from("sft_journal")
    .select("kind, id, data, updated_at, deleted, server_at")
    .eq("user_id", user.id);
  if (meta.journalLastServerAt) query = query.gt("server_at", meta.journalLastServerAt);
  const { data: remoteRows, error: pullErr } = await query.order("server_at", { ascending: true });
  if (pullErr) return { ok: false, reason: "error", message: pullErr.message || "pull_error" };

  const merged = mergeJournalData({ local, remoteRows: remoteRows || [], meta });
  const nextMeta = merged.nextMeta;

  const validRows = [];
  const oversized = [];
  for (const item of merged.toPush) {
    if (item.deleted) {
      if (JOURNAL_KINDS.includes(item.kind) && item.id.length >= 1 && item.id.length <= MAX_ID_LEN) {
        validRows.push({ user_id: user.id, kind: item.kind, id: item.id, data: null, updated_at: item.updated_at, deleted: true });
      }
      continue;
    }
    const v = validateJournalItemForCloud(item.kind, item.id, item.data);
    if (!v.ok) {
      if (v.reason === "too_large") oversized.push(journalMetaKey(item.kind, item.id));
      continue;
    }
    validRows.push({ user_id: user.id, kind: item.kind, id: item.id, data: item.data, updated_at: item.updated_at, deleted: false });
  }

  if (validRows.length > 0) {
    const { data: pushedRows, error: pushErr } = await client
      .from("sft_journal")
      .upsert(validRows, { onConflict: "user_id,kind,id" })
      .select("kind, id, server_at");
    if (pushErr) return { ok: false, reason: "error", message: pushErr.message || "push_error" };
    for (const row of validRows) {
      const mk = journalMetaKey(row.kind, row.id);
      const cur = nextMeta.journal[mk];
      if (cur) nextMeta.journal[mk] = { ...cur, dirty: false, synced: true };
    }
    for (const pr of pushedRows || []) {
      if (pr?.server_at) nextMeta.journalLastServerAt = maxIso(nextMeta.journalLastServerAt, pr.server_at);
    }
  }

  if (merged.changedLocal) {
    if (merged.changedKinds.diary) saveSession(DIARY_KEY, { v: 1, entries: merged.merged.diary });
    if (merged.changedKinds.hw) saveSession(HW_KEY, { v: 1, items: merged.merged.hw });
    if (merged.changedKinds.card) saveSession(CARD_KEY, { v: 1, cards: merged.merged.card });
    try {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(JOURNAL_SYNCED_EVENT, { detail: merged.changedKinds }));
        window.dispatchEvent(new CustomEvent("sf-journal"));
      }
    } catch { /* kein Fenster */ }
  }

  const now = opts.now ?? Date.now();
  nextMeta.lastSyncedAt = now;
  nextMeta.userId = user.id;
  saveSyncMeta(nextMeta);

  const journalCount = merged.merged.diary.length + merged.merged.hw.length + merged.merged.card.length;
  return {
    ok: true,
    pulled: (remoteRows || []).length,
    pushed: validRows.length,
    changedLocal: merged.changedLocal,
    oversized,
    journalCount,
    lastSyncedAt: now,
  };
}

let inFlight = null;

export async function syncSongsNow(opts = {}) {
  const ready = await resolveAuthAndClient(opts);
  if (!ready.ok) return ready;
  emitStatus({ state: "syncing", songCount: ready.songCount, journalCount: ready.journalCount, message: "" });
  try {
    const res = await runSongsSync(ready.client, ready.user, opts);
    if (!res.ok) {
      emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: ready.songCount, journalCount: ready.journalCount, message: res.message || "sync_error" });
      return res;
    }
    emitStatus({
      state: "ok",
      lastSyncedAt: res.lastSyncedAt,
      songCount: res.songCount,
      journalCount: countLocalJournal(),
      oversizedCount: res.oversized.length,
      message: "",
    });
    return res;
  } catch (e) {
    const msg = e?.message || "sync_error";
    emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: ready.songCount, journalCount: ready.journalCount, message: msg });
    return { ok: false, reason: "error", message: msg };
  }
}

export async function syncJournalNow(opts = {}) {
  const ready = await resolveAuthAndClient(opts);
  if (!ready.ok) return ready;
  emitStatus({ state: "syncing", songCount: ready.songCount, journalCount: ready.journalCount, message: "" });
  try {
    const res = await runJournalSync(ready.client, ready.user, opts);
    if (!res.ok) {
      emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: ready.songCount, journalCount: ready.journalCount, message: res.message || "sync_error" });
      return res;
    }
    emitStatus({
      state: "ok",
      lastSyncedAt: res.lastSyncedAt,
      songCount: loadLocalSongs().length,
      journalCount: res.journalCount,
      journalOversizedCount: res.oversized.length,
      message: "",
    });
    return res;
  } catch (e) {
    const msg = e?.message || "sync_error";
    emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: ready.songCount, journalCount: ready.journalCount, message: msg });
    return { ok: false, reason: "error", message: msg };
  }
}

export async function syncAllNow(opts = {}) {
  if (inFlight && !opts.client) return inFlight;

  const run = async () => {
    const ready = await resolveAuthAndClient(opts);
    if (!ready.ok) return ready;
    emitStatus({ state: "syncing", songCount: ready.songCount, journalCount: ready.journalCount, message: "" });
    try {
      const sRes = await runSongsSync(ready.client, ready.user, opts);
      if (!sRes.ok) {
        emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: ready.songCount, journalCount: ready.journalCount, message: sRes.message || "sync_error" });
        return sRes;
      }
      const jRes = await runJournalSync(ready.client, ready.user, opts);
      if (!jRes.ok) {
        emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: sRes.songCount, journalCount: ready.journalCount, message: jRes.message || "sync_error" });
        return jRes;
      }
      emitStatus({
        state: "ok",
        lastSyncedAt: jRes.lastSyncedAt,
        songCount: sRes.songCount,
        journalCount: jRes.journalCount,
        oversizedCount: sRes.oversized.length,
        journalOversizedCount: jRes.oversized.length,
        message: "",
      });
      return {
        ok: true,
        songs: sRes,
        journal: jRes,
        songCount: sRes.songCount,
        journalCount: jRes.journalCount,
        lastSyncedAt: jRes.lastSyncedAt,
      };
    } catch (e) {
      const msg = e?.message || "sync_error";
      emitStatus({ state: "error", lastSyncedAt: loadSyncMeta().lastSyncedAt, songCount: ready.songCount, journalCount: ready.journalCount, message: msg });
      return { ok: false, reason: "error", message: msg };
    }
  };

  if (opts.client) return run();
  inFlight = run().finally(() => { inFlight = null; });
  return inFlight;
}

let debounceTimer = null;

export function scheduleCloudSync(delayMs = SYNC_DEBOUNCE_MS) {
  if (!isCloudConfigured()) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    syncAllNow().catch(() => {});
  }, delayMs);
}

export const scheduleSongsSync = scheduleCloudSync;

export function noteLocalSongsChanged(prevSongs, nextSongs, now = Date.now()) {
  const { meta, changed } = applyLocalSongsDiff(loadSyncMeta(), prevSongs, nextSongs, now);
  if (changed) saveSyncMeta(meta);
  if (changed) scheduleCloudSync();
}

export function noteLocalJournalChanged(kind, prevItems, nextItems, now = Date.now()) {
  const { meta, changed } = applyLocalJournalDiff(loadSyncMeta(), kind, prevItems, nextItems, now);
  if (changed) saveSyncMeta(meta);
  if (changed) scheduleCloudSync();
}

// Lebenszyklus in App.jsx: App-Start, Login/Logout, Vordergrund & Wieder-Online.
export function startCloudSyncLifecycle() {
  if (!isCloudConfigured()) return () => {};
  let alive = true;
  let unsubAuth = () => {};

  syncAllNow().catch(() => {});

  onCloudAuthChange((event) => {
    if (!alive) return;
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
      syncAllNow().catch(() => {});
    } else if (event === "SIGNED_OUT") {
      resetSyncMeta();
      emitStatus({
        state: "idle",
        lastSyncedAt: 0,
        songCount: loadLocalSongs().length,
        journalCount: countLocalJournal(),
        oversizedCount: 0,
        journalOversizedCount: 0,
        message: "",
      });
    }
  }).then((off) => {
    if (alive) unsubAuth = off;
    else off();
  });

  const onVis = () => {
    if (document.visibilityState === "visible") syncAllNow().catch(() => {});
  };
  const onOnline = () => {
    syncAllNow().catch(() => {});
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
