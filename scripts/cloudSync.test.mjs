// Optionales Cloud-Konto (Schritt 3): Unit-Tests für Songabläufe-Sync (inkl. Skizzen, Tombstones, Limits).
import test from "node:test";
import assert from "node:assert/strict";
import {
  DIARY_KEY,
  MAX_JOURNAL_BYTES,
  MAX_SONG_BYTES,
  applyLocalJournalDiff,
  applyLocalSongsDiff,
  loadSyncMeta,
  mergeJournalData,
  mergeSongLists,
  noteLocalJournalChanged,
  noteLocalSongsChanged,
  resetSyncMeta,
  resetSyncRuntimeForTests,
  syncAllNow,
  syncJournalNow,
  syncSongsNow,
  validateJournalItemForCloud,
  validateSongForCloud,
} from "../src/lib/cloudSync.js";
import { CARD_KEY, HW_KEY } from "../src/lib/journal.js";
import { loadSession, saveSession } from "../src/lib/session.js";
import { SONGS_KEY } from "../src/lib/songs.js";

function withLocalStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  return {
    store,
    restore() {
      globalThis.localStorage = prev;
    },
  };
}

function makeFakeSupabase({ user = { id: "user-1", email: "tom@example.com" }, initialRows = [], initialJournalRows = [] } = {}) {
  const db = new Map(initialRows.map((r) => [r.id, { ...r }]));
  const journalDb = new Map(initialJournalRows.map((r) => [`${r.kind}:${r.id}`, { ...r }]));
  const log = [];
  let tick = 10;

  const client = {
    db,
    journalDb,
    log,
    auth: {
      async getSession() {
        return { data: { session: user ? { user } : null }, error: null };
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from(table) {
      log.push({ op: "from", table });
      const target = table === "sft_journal" ? journalDb : db;
      let eqUser = null;
      let gtServerAt = null;
      return {
        select() { return this; },
        eq(col, val) { if (col === "user_id") eqUser = val; return this; },
        gt(col, val) { if (col === "server_at") gtServerAt = val; return this; },
        async order() {
          log.push({ op: "pull", table, eqUser, gtServerAt });
          const rows = [...target.values()]
            .filter((r) => (!eqUser || r.user_id === eqUser) && (!gtServerAt || r.server_at > gtServerAt))
            .sort((a, b) => a.server_at.localeCompare(b.server_at));
          return { data: rows, error: null };
        },
        upsert(rows) {
          return {
            async select() {
              log.push({ op: "upsert", table, rows });
              const out = [];
              for (const row of rows) {
                tick += 1;
                const server_at = `2026-12-23T20:00:${String(tick).padStart(2, "0")}.000Z`;
                const saved = { ...row, server_at };
                const k = table === "sft_journal" ? `${row.kind}:${row.id}` : row.id;
                target.set(k, saved);
                out.push(table === "sft_journal" ? { kind: row.kind, id: row.id, server_at } : { id: row.id, server_at });
              }
              return { data: out, error: null };
            },
          };
        },
      };
    },
  };
  return client;
}

const sampleSong = (id, title, updated, withSketch = false) => ({
  id,
  title,
  artist: "Band",
  bpm: 120,
  created: 1000,
  updated,
  parts: [
    {
      id: `p-${id}`,
      type: "verse",
      name: "",
      bars: 8,
      text: "Groove",
      drums: "Rimshot",
      ...(withSketch ? { sketch: { r: 0.6, s: [[10, 20, 300, 400]], st: 1, ts: "4/4", n: [{ id: "h1", t: "d", x: 100, y: 200, s: 5 }], b: [["h1"]] } } : {}),
    },
  ],
});

test("offline oder abgemeldet: keinerlei Cloud-Requests", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    saveSession(SONGS_KEY, { songs: [sampleSong("s1", "Lokal", 1000)] });
    const clientSignedOut = makeFakeSupabase({ user: null });
    const r1 = await syncSongsNow({ client: clientSignedOut, online: true });
    assert.deepEqual(r1, { ok: false, reason: "signed_out" });
    assert.equal(clientSignedOut.log.length, 0);

    const clientOffline = makeFakeSupabase();
    const r2 = await syncSongsNow({ client: clientOffline, online: false });
    assert.deepEqual(r2, { ok: false, reason: "offline" });
    assert.equal(clientOffline.log.length, 0);
  } finally {
    env.restore();
  }
});

test("Erst-Sync führt lokale und Cloud-Songs inkl. Skizzen sauber zusammen", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const localSong = sampleSong("local-1", "Mein Song", 2000, true);
    const cloudSong = sampleSong("cloud-1", "Aus der Cloud", 2500, true);
    saveSession(SONGS_KEY, { songs: [localSong] });

    const client = makeFakeSupabase({
      initialRows: [
        { user_id: "user-1", id: "cloud-1", data: cloudSong, updated_at: 2500, deleted: false, server_at: "2026-12-23T19:50:00.000Z" },
      ],
    });

    const res = await syncSongsNow({ client, online: true, now: 5000 });
    assert.equal(res.ok, true);
    assert.equal(res.pulled, 1);
    assert.equal(res.pushed, 1);
    assert.equal(res.changedLocal, true);
    assert.equal(res.songCount, 2);

    const saved = loadSession(SONGS_KEY, { songs: [] }).songs;
    assert.equal(saved.length, 2);
    const pulled = saved.find((s) => s.id === "cloud-1");
    assert.equal(pulled.title, "Aus der Cloud");
    assert.deepEqual(pulled.parts[0].sketch.s, [[10, 20, 300, 400]]);
    assert.equal(pulled.parts[0].sketch.st, 1);

    // Lokaler Song inkl. Skizze in Cloud angekommen
    const pushed = client.db.get("local-1");
    assert.ok(pushed);
    assert.equal(pushed.deleted, false);
    assert.deepEqual(pushed.data.parts[0].sketch.s, [[10, 20, 300, 400]]);
  } finally {
    env.restore();
  }
});

test("Konfliktlösung: neueres updated_at gewinnt in beide Richtungen", () => {
  const sLocalOld = sampleSong("s1", "Alt lokal", 1000);
  const sRemoteNew = sampleSong("s1", "Neu Cloud", 3000);
  const sLocalNew = sampleSong("s2", "Neu lokal", 4000);
  const sRemoteOld = sampleSong("s2", "Alt Cloud", 2000);

  const m = mergeSongLists({
    localSongs: [sLocalOld, sLocalNew],
    remoteRows: [
      { id: "s1", data: sRemoteNew, updated_at: 3000, deleted: false, server_at: "2026-12-23T20:01:00.000Z" },
      { id: "s2", data: sRemoteOld, updated_at: 2000, deleted: false, server_at: "2026-12-23T20:02:00.000Z" },
    ],
    meta: null,
  });

  const byId = new Map(m.mergedSongs.map((s) => [s.id, s]));
  assert.equal(byId.get("s1").title, "Neu Cloud");
  assert.equal(byId.get("s2").title, "Neu lokal");
  assert.equal(m.toPush.length, 1);
  assert.equal(m.toPush[0].id, "s2");
});

test("Lösch-Tombstone: lokal gelöschter Song setzt deleted=true und kommt nicht zurück; remote deleted entfernt lokal", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const s1 = sampleSong("s1", "Wird lokal gelöscht", 2000);
    const s2 = sampleSong("s2", "Wird remote gelöscht", 2000);
    saveSession(SONGS_KEY, { songs: [s1, s2] });

    const client = makeFakeSupabase();
    // 1. Erst-Sync: beide hochgeladen
    const first = await syncSongsNow({ client, online: true, now: 3000 });
    assert.equal(first.ok, true);
    assert.equal(client.db.size, 2);

    // 2. Lokal s1 löschen -> Tombstone erzeugen
    const nextLocal = [s2];
    saveSession(SONGS_KEY, { songs: nextLocal });
    const diff = applyLocalSongsDiff(loadSyncMeta(), [s1, s2], nextLocal, 4000);
    assert.equal(diff.meta.songs.s1.deleted, true);
    assert.equal(diff.meta.songs.s1.dirty, true);
    noteLocalSongsChanged([s1, s2], nextLocal, 4000);

    // Remote löscht s2 mit neuerem Timestamp
    client.db.set("s2", {
      user_id: "user-1",
      id: "s2",
      data: null,
      updated_at: 5000,
      deleted: true,
      server_at: "2026-12-23T20:59:00.000Z",
    });

    // 3. Zweiter Sync: s1 -> deleted:true in Cloud; s2 -> lokal entfernt
    const second = await syncSongsNow({ client, online: true, now: 6000 });
    assert.equal(second.ok, true);
    assert.equal(client.db.get("s1").deleted, true);
    assert.equal(client.db.get("s1").data, null);
    assert.deepEqual(loadSession(SONGS_KEY, { songs: [] }).songs, []);

    // 4. Dritter Sync: s1 kommt nicht aus der Cloud zurück
    const third = await syncSongsNow({ client, online: true, now: 7000 });
    assert.equal(third.ok, true);
    assert.deepEqual(loadSession(SONGS_KEY, { songs: [] }).songs, []);
  } finally {
    env.restore();
  }
});

test("inkrementelles Pullen nutzt songsLastServerAt", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const s1 = sampleSong("s1", "Eins", 1000);
    saveSession(SONGS_KEY, { songs: [s1] });
    const client = makeFakeSupabase();

    await syncSongsNow({ client, online: true, now: 2000 });
    const pull1 = client.log.find((x) => x.op === "pull");
    assert.equal(pull1.gtServerAt, null);

    const lastAt = loadSyncMeta().songsLastServerAt;
    assert.ok(lastAt && lastAt.startsWith("2026-12-23T"));

    await syncSongsNow({ client, online: true, now: 3000 });
    const pulls = client.log.filter((x) => x.op === "pull");
    assert.equal(pulls.length, 2);
    assert.equal(pulls[1].gtServerAt, lastAt);
  } finally {
    env.restore();
  }
});

test("Schutz gegen zu große Payloads (> 200.000 Byte) lässt Sync nicht abstürzen", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const big = sampleSong("big-1", "Riesig", 2000);
    // Viele Teile erzeugen > 200 KB JSON
    big.parts = Array.from({ length: 450 }, (_, i) => ({
      id: `p${i}`,
      type: "verse",
      name: "",
      bars: 8,
      text: "x".repeat(450),
      drums: "y".repeat(100),
    }));
    const v = validateSongForCloud(big);
    assert.equal(v.ok, false);
    assert.equal(v.reason, "too_large");
    assert.ok(v.bytes > MAX_SONG_BYTES);

    const okSong = sampleSong("ok-1", "Normal", 2000);
    saveSession(SONGS_KEY, { songs: [big, okSong] });

    const client = makeFakeSupabase();
    const res = await syncSongsNow({ client, online: true, now: 3000 });
    assert.equal(res.ok, true);
    assert.deepEqual(res.oversized, ["big-1"]);
    assert.equal(res.pushed, 1);
    assert.ok(client.db.has("ok-1"));
    assert.ok(!client.db.has("big-1"));
  } finally {
    env.restore();
  }
});

test("resetSyncMeta beim Abmelden lässt sf.v1.songs unangetastet", () => {
  const env = withLocalStorage();
  try {
    saveSession(SONGS_KEY, { songs: [sampleSong("s1", "Bleibt da", 1000)] });
    resetSyncMeta();
    const songs = loadSession(SONGS_KEY, { songs: [] }).songs;
    assert.equal(songs.length, 1);
    assert.equal(songs[0].title, "Bleibt da");
    assert.equal(loadSyncMeta().userId, null);
  } finally {
    env.restore();
  }
});

// ---- Schritt 4: Journal-Sync (diary, hw, card) ----

const sampleDiary = (day, ex, item, sec, at) => ({
  id: `${day}|${ex}|${item ?? ""}`,
  day,
  ex,
  item: item ?? null,
  label: "Paradiddle",
  sec,
  bpm: 110,
  runs: 1,
  at,
  toast: true,
  slots: { evening: sec },
});

const sampleHw = (key, ex, label, at, done = false) => ({
  key,
  ex,
  item: 16,
  label,
  preset: { rud: 16, bpm: 90 },
  sessions: {},
  info: { bpm: 90 },
  view: ex,
  done,
  at,
  lastAt: 0,
  runs: 0,
  ...(done ? { doneAt: at + 10 } : {}),
});

const sampleCard = (rud, level, at, note = "") => ({
  rud,
  level,
  at,
  lastAt: 0,
  ...(note ? { note } : {}),
});

test("Journal Erst-Sync führt diary, hw und card ohne Datenverlust zusammen", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const localDiary = sampleDiary("2026-12-23", "rudiments", 16, 300, 2000);
    const localHw = sampleHw("rudiments|16", "rudiments", "Single Paradiddle", 2000);
    const localCard = sampleCard(16, "uebe", 2000, "Locker bleiben");
    saveSession(DIARY_KEY, { v: 1, entries: [localDiary] });
    saveSession(HW_KEY, { v: 1, items: [localHw] });
    saveSession(CARD_KEY, { v: 1, cards: [localCard] });

    const remoteDiary = sampleDiary("2026-12-22", "click", null, 600, 2500);
    const remoteCard = sampleCard(6, "sitzt", 2600);
    const client = makeFakeSupabase({
      initialJournalRows: [
        { user_id: "user-1", kind: "diary", id: remoteDiary.id, data: remoteDiary, updated_at: 2500, deleted: false, server_at: "2026-12-23T19:40:00.000Z" },
        { user_id: "user-1", kind: "card", id: "6", data: remoteCard, updated_at: 2600, deleted: false, server_at: "2026-12-23T19:41:00.000Z" },
      ],
    });

    const res = await syncJournalNow({ client, online: true, now: 5000 });
    assert.equal(res.ok, true);
    assert.equal(res.pulled, 2);
    assert.equal(res.pushed, 3);
    assert.equal(res.journalCount, 5);

    assert.equal(loadSession(DIARY_KEY, { entries: [] }).entries.length, 2);
    assert.equal(loadSession(HW_KEY, { items: [] }).items.length, 1);
    assert.equal(loadSession(CARD_KEY, { cards: [] }).cards.length, 2);
    assert.ok(client.journalDb.has("hw:rudiments|16"));
    assert.ok(client.journalDb.has("card:16"));
  } finally {
    env.restore();
  }
});

test("Journal Konfliktlösung: neueres updated_at gewinnt in beide Richtungen", () => {
  const hwLocalOld = sampleHw("rudiments|16", "rudiments", "Alt", 1000, false);
  const hwRemoteNew = sampleHw("rudiments|16", "rudiments", "Neu", 3000, true);
  const cardLocalNew = sampleCard(1, "sitzt", 4000, "Klappt");
  const cardRemoteOld = sampleCard(1, "neu", 2000);

  const m = mergeJournalData({
    local: { diary: [], hw: [hwLocalOld], card: [cardLocalNew] },
    remoteRows: [
      { kind: "hw", id: "rudiments|16", data: hwRemoteNew, updated_at: 3000, deleted: false, server_at: "2026-12-23T20:01:00.000Z" },
      { kind: "card", id: "1", data: cardRemoteOld, updated_at: 2000, deleted: false, server_at: "2026-12-23T20:02:00.000Z" },
    ],
    meta: null,
  });

  assert.equal(m.merged.hw[0].done, true);
  assert.equal(m.merged.card[0].level, "sitzt");
  assert.equal(m.toPush.length, 1);
  assert.equal(m.toPush[0].kind, "card");
  assert.equal(m.toPush[0].id, "1");
});

test("Journal Lösch-Tombstones in beide Richtungen & inkrementelles Pullen", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const hw1 = sampleHw("rudiments|1", "rudiments", "Single Stroke", 2000);
    const card1 = sampleCard(16, "uebe", 2000);
    saveSession(HW_KEY, { v: 1, items: [hw1] });
    saveSession(CARD_KEY, { v: 1, cards: [card1] });

    const client = makeFakeSupabase();
    await syncJournalNow({ client, online: true, now: 3000 });
    const lastAt = loadSyncMeta().journalLastServerAt;
    assert.ok(lastAt && lastAt.startsWith("2026-12-23T"));

    // Lokal hw1 löschen -> Tombstone
    saveSession(HW_KEY, { v: 1, items: [] });
    const d = applyLocalJournalDiff(loadSyncMeta(), "hw", [hw1], [], 4000);
    assert.equal(d.meta.journal["hw:rudiments|1"].deleted, true);
    noteLocalJournalChanged("hw", [hw1], [], 4000);

    // Remote löscht card1 mit neuerem Timestamp
    client.journalDb.set("card:16", {
      user_id: "user-1",
      kind: "card",
      id: "16",
      data: null,
      updated_at: 5000,
      deleted: true,
      server_at: "2026-12-23T20:59:00.000Z",
    });

    const res2 = await syncJournalNow({ client, online: true, now: 6000 });
    assert.equal(res2.ok, true);
    assert.equal(client.journalDb.get("hw:rudiments|1").deleted, true);
    assert.deepEqual(loadSession(HW_KEY, { items: [] }).items, []);
    assert.deepEqual(loadSession(CARD_KEY, { cards: [] }).cards, []);

    const journalPulls = client.log.filter((x) => x.op === "pull" && x.table === "sft_journal");
    assert.equal(journalPulls.length, 2);
    assert.equal(journalPulls[1].gtServerAt, lastAt);
  } finally {
    env.restore();
  }
});

test("Journal 50-KB-Schutz überspringt zu große Einträge ohne Absturz", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    const huge = { ...sampleHw("click|hold", "click", "Riesig", 2000), sessions: { click: { pad: "x".repeat(52000) } } };
    const v = validateJournalItemForCloud("hw", "click|hold", huge);
    assert.equal(v.ok, false);
    assert.equal(v.reason, "too_large");
    assert.ok(v.bytes > MAX_JOURNAL_BYTES);

    const normal = sampleCard(1, "neu", 2000);
    saveSession(HW_KEY, { v: 1, items: [huge] });
    saveSession(CARD_KEY, { v: 1, cards: [normal] });

    const client = makeFakeSupabase();
    const res = await syncJournalNow({ client, online: true, now: 3000 });
    assert.equal(res.ok, true);
    assert.deepEqual(res.oversized, ["hw:click|hold"]);
    assert.equal(res.pushed, 1);
    assert.ok(client.journalDb.has("card:1"));
    assert.ok(!client.journalDb.has("hw:click|hold"));
  } finally {
    env.restore();
  }
});

test("syncAllNow gleicht Songs + Journal zusammen ab und resetSyncMeta lässt lokale Journal-Daten unberührt", async () => {
  const env = withLocalStorage();
  resetSyncRuntimeForTests();
  try {
    saveSession(SONGS_KEY, { songs: [sampleSong("s1", "Song 1", 2000)] });
    saveSession(DIARY_KEY, { v: 1, entries: [sampleDiary("2026-12-23", "rudiments", 1, 180, 2000)] });
    saveSession(HW_KEY, { v: 1, items: [sampleHw("rudiments|1", "rudiments", "Single Stroke", 2000)] });
    saveSession(CARD_KEY, { v: 1, cards: [sampleCard(1, "uebe", 2000)] });

    const client = makeFakeSupabase();
    const res = await syncAllNow({ client, online: true, now: 4000 });
    assert.equal(res.ok, true);
    assert.equal(res.songCount, 1);
    assert.equal(res.journalCount, 3);
    assert.ok(client.db.has("s1"));
    assert.equal(client.journalDb.size, 3);

    resetSyncMeta();
    assert.equal(loadSession(SONGS_KEY, { songs: [] }).songs.length, 1);
    assert.equal(loadSession(DIARY_KEY, { entries: [] }).entries.length, 1);
    assert.equal(loadSession(HW_KEY, { items: [] }).items.length, 1);
    assert.equal(loadSession(CARD_KEY, { cards: [] }).cards.length, 1);
  } finally {
    env.restore();
  }
});
