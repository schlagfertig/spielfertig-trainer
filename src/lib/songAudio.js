// Lokaler Audio-Speicher für den Songablauf (IndexedDB, nur auf diesem Gerät).
// Strikt getrennt von sf.v1.songs, Cloud-Sync (sft_songs) und Teile-Links.
// Reine Hilfsfunktionen funktionieren ohne DOM / IndexedDB (für node --test).

export const DB_NAME = "sf_song_audio_v1";
export const DB_VERSION = 1;
export const STORE_NAME = "tracks";
export const MAX_AUDIO_BYTES = 60 * 1024 * 1024; // 60 MB
export const MAX_AUDIO_MB = Math.round(MAX_AUDIO_BYTES / (1024 * 1024));
export const AUDIO_ACCEPT = "audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac";

export const ALLOWED_EXTS = [
  ".mp3", ".m4a", ".wav", ".ogg", ".aac", ".flac", ".opus", ".webm", ".aif", ".aiff",
];

export const RATE_MIN = 0.6;
export const RATE_MAX = 1.1;
export const RATE_STEP = 0.05;
export const RATE_DEFAULT = 1.0;

export function formatTime(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return "0:00";
  const whole = Math.floor(n);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function clampRate(rate) {
  const n = Number(rate);
  if (!Number.isFinite(n)) return RATE_DEFAULT;
  const clamped = Math.min(RATE_MAX, Math.max(RATE_MIN, n));
  return Math.round(clamped * 100) / 100;
}

export function stepRate(rate, deltaSteps) {
  const base = clampRate(rate);
  const steps = Number(deltaSteps);
  if (!Number.isFinite(steps) || steps === 0) return base;
  return clampRate(Math.round((base + steps * RATE_STEP) * 100) / 100);
}

export function formatRate(rate) {
  return `${Math.round(clampRate(rate) * 100)} %`;
}

function hasAllowedExt(name) {
  const s = String(name || "").trim().toLowerCase();
  return ALLOWED_EXTS.some((ext) => s.endsWith(ext));
}

export function validateAudioFile(file) {
  if (!file || typeof file !== "object") return { ok: false, code: "empty" };
  const size = typeof file.size === "number" ? file.size : null;
  if (size !== null && size <= 0) return { ok: false, code: "empty" };
  if (size !== null && size > MAX_AUDIO_BYTES) return { ok: false, code: "too_large", maxMb: MAX_AUDIO_MB };

  const type = String(file.type || "").trim().toLowerCase();
  const extOk = hasAllowedExt(file.name);
  const typeOk = type.startsWith("audio/") || ((type === "video/mp4" || type === "application/ogg") && extOk);
  if (!typeOk && !extOk) return { ok: false, code: "type" };

  return { ok: true };
}

export function isAudioStorageSupported() {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

let dbPromise = null;

function openDb() {
  if (!isAudioStorageSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "songId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; resolve(null); };
      req.onblocked = () => { dbPromise = null; resolve(null); };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

export async function getSongAudio(songId) {
  if (!songId || typeof songId !== "string") return null;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(songId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSongAudio(songId, file) {
  const check = validateAudioFile(file);
  if (!check.ok) {
    const err = new Error(check.code);
    err.code = check.code;
    err.maxMb = check.maxMb;
    throw err;
  }
  if (!songId || typeof songId !== "string") {
    const err = new Error("bad_id");
    err.code = "bad_id";
    throw err;
  }
  const db = await openDb();
  if (!db) {
    const err = new Error("unavailable");
    err.code = "unavailable";
    throw err;
  }
  const record = {
    songId,
    name: String(file.name || "Audio").slice(0, 160),
    type: String(file.type || "audio/mpeg"),
    size: typeof file.size === "number" ? file.size : 0,
    blob: file,
    updatedAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => {
        const err = new Error("storage");
        err.code = "unavailable";
        reject(err);
      };
      tx.onabort = () => {
        const err = new Error("storage");
        err.code = "unavailable";
        reject(err);
      };
    } catch {
      const err = new Error("storage");
      err.code = "unavailable";
      reject(err);
    }
  });
}

export async function deleteSongAudio(songId) {
  if (!songId || typeof songId !== "string") return false;
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(songId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
