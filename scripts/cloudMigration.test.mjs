// Cloud-Konto Schritt 1: Die Datenbank-Vorlage (supabase/migrations) wird nur statisch geprüft.
// Sie wird hier NICHT ausgeführt - das passiert erst nach Toms Go im Supabase-Projekt.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FILE = new URL("../supabase/migrations/20261223_sft_cloud_sync.sql", import.meta.url);
const raw = readFileSync(FILE, "utf8");
// Kommentare entfernen, damit Prüfungen nur echte Anweisungen sehen.
const sql = raw.replace(/--[^\n]*/g, "").toLowerCase().replace(/\s+/g, " ");

const TABLES = ["sft_songs", "sft_journal"];
// Tabellen von Schlagfertig Live im gemeinsamen Projekt - dürfen nicht vorkommen.
const LIVE_TABLES = ["bands", "songs", "gigs", "playlists", "playlist_songs", "band_members", "invites", "playlist_set_drummers"];

test("Vorlage ist als Entwurf markiert und läuft in einer Transaktion", () => {
  assert.match(raw, /NOCH NICHT AUSFÜHREN/);
  assert.match(sql, /^ begin; /);
  assert.match(sql, / commit; $/);
});

test("beide neuen Tabellen sft_songs und sft_journal werden angelegt", () => {
  for (const tb of TABLES) assert.match(sql, new RegExp(`create table if not exists public\\.${tb} \\(`));
  const created = [...sql.matchAll(/create table (?:if not exists )?([a-z_.]+)/g)].map((m) => m[1]);
  assert.deepEqual(created.sort(), TABLES.map((tb) => `public.${tb}`).sort());
});

test("Spalten und Schutzgrenzen wie geplant", () => {
  for (const tb of TABLES) {
    const body = sql.split(`public.${tb} (`)[1].split(");")[0];
    assert.match(body, /user_id uuid not null references auth\.users ?\(id\) on delete cascade/);
    assert.match(body, /id text not null check \(char_length\(id\) between 1 and 160\)/);
    assert.match(body, /updated_at bigint not null check \(updated_at >= 0\)/);
    assert.match(body, /deleted boolean not null default false/);
    assert.match(body, /server_at timestamptz not null default now\(\)/);
  }
  assert.match(sql, /data jsonb check \(data is null or octet_length\(data::text\) <= 200000\)/);
  assert.match(sql, /data jsonb check \(data is null or octet_length\(data::text\) <= 50000\)/);
  assert.match(sql, /primary key \(user_id, id\)/);
  assert.match(sql, /kind text not null check \(kind in \('diary', 'hw', 'card'\)\)/);
  assert.match(sql, /primary key \(user_id, kind, id\)/);
});

test("Indizes für den schrittweisen Abgleich", () => {
  for (const tb of TABLES) assert.match(sql, new RegExp(`create index if not exists ${tb}_user_server_idx on public\\.${tb} \\(user_id, server_at\\)`));
});

test("RLS ist an und jede Aktion hat eine eigene Regel nur für eigene Zeilen", () => {
  for (const tb of TABLES) {
    assert.ok(sql.includes(`alter table public.${tb} enable row level security`));
    assert.match(sql, new RegExp(`create policy ${tb}_select on public\\.${tb} for select to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`));
    assert.match(sql, new RegExp(`create policy ${tb}_insert on public\\.${tb} for insert to authenticated with check \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`));
    assert.match(sql, new RegExp(`create policy ${tb}_update on public\\.${tb} for update to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = user_id\\) with check \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`));
    assert.match(sql, new RegExp(`create policy ${tb}_delete on public\\.${tb} for delete to authenticated using \\(\\(select auth\\.uid\\(\\)\\) = user_id\\)`));
  }
  const policies = [...sql.matchAll(/create policy /g)].length;
  assert.equal(policies, 8);
  assert.doesNotMatch(sql, /auth\.role\(\)/);
  assert.doesNotMatch(sql, / to anon/);
});

test("keine Rechte für anon oder public, angemeldete Nutzer dürfen lesen und schreiben", () => {
  assert.match(sql, /revoke all on public\.sft_songs, public\.sft_journal from anon, public;/);
  assert.match(sql, /grant select, insert, update, delete on public\.sft_songs, public\.sft_journal to authenticated;/);
});

test("Server-Zeitstempel per Trigger mit festem search_path", () => {
  assert.match(sql, /create or replace function public\.sft_touch_server_at\(\) returns trigger language plpgsql set search_path = ''/);
  assert.match(sql, /new\.server_at := (pg_catalog\.)?now\(\)/);
  for (const tb of TABLES) {
    assert.match(sql, new RegExp(`create trigger ${tb}_touch_server_at before insert or update on public\\.${tb} for each row execute function public\\.sft_touch_server_at\\(\\)`));
  }
  assert.doesNotMatch(sql, /security definer/);
});

test("keine Live-Tabellen, Live-Funktionen oder bestehende Objekte werden angefasst", () => {
  for (const tb of LIVE_TABLES) {
    assert.doesNotMatch(sql, new RegExp(`(public\\.)?\\b${tb}\\b`), `Live-Tabelle ${tb} kommt vor`);
  }
  assert.doesNotMatch(sql, /delete_own_account|band_rank|band_role|is_band_member/);
  // Kein alter/drop auf etwas anderem als den neuen Tabellen (außer drop ... if exists der eigenen Trigger/Regeln).
  for (const m of sql.matchAll(/alter table (?:if exists )?(?:only )?([a-z_.]+)/g)) {
    assert.ok(TABLES.map((tb) => `public.${tb}`).includes(m[1]), `alter table auf ${m[1]}`);
  }
  assert.doesNotMatch(sql, /drop table|drop function|drop schema|truncate/);
  for (const m of sql.matchAll(/drop (?:trigger|policy) if exists ([a-z_]+) on ([a-z_.]+)/g)) {
    assert.ok(TABLES.map((tb) => `public.${tb}`).includes(m[2]), `drop auf ${m[2]}`);
  }
});
