-- Schlagfertig: optionales Cloud-Konto, Schritt 1 (Datenbank-Vorlage, Entwurf).
-- NOCH NICHT AUSFÜHREN. Erst nach Toms ausdrücklichem Go einmal im Ganzen im SQL-Fenster
-- des gemeinsamen Supabase-Projekts (auch Schlagfertig Live) laufen lassen.
--
-- Legt nur zwei NEUE Tabellen für Schlagfertig an: Songabläufe (inkl. Skizzen) und Journal.
-- Präfix sft_, damit es keine Verwechslung mit den sf_-Regeln von Schlagfertig Live gibt.
-- Bestehende Tabellen, Funktionen und Regeln von Schlagfertig Live werden NICHT angefasst.
-- Wird das gemeinsame Konto gelöscht (Live: delete_own_account löscht auth.users),
-- verschwinden diese Zeilen über ON DELETE CASCADE automatisch mit.
-- Zweimal ausführen ist ungefährlich (if not exists / drop if exists).

begin;

-- ---------------------------------------------------------------- Tabellen

create table if not exists public.sft_songs (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  id         text        not null check (char_length(id) between 1 and 160),
  data       jsonb       check (data is null or octet_length(data::text) <= 200000),
  updated_at bigint      not null check (updated_at >= 0),
  deleted    boolean     not null default false,
  server_at  timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.sft_journal (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('diary', 'hw', 'card')),
  id         text        not null check (char_length(id) between 1 and 160),
  data       jsonb       check (data is null or octet_length(data::text) <= 50000),
  updated_at bigint      not null check (updated_at >= 0),
  deleted    boolean     not null default false,
  server_at  timestamptz not null default now(),
  primary key (user_id, kind, id)
);

comment on table public.sft_songs is 'Schlagfertig (optionales Cloud-Konto): Songabläufe inkl. Skizzen je Nutzer. Nicht Teil von Schlagfertig Live.';
comment on table public.sft_journal is 'Schlagfertig (optionales Cloud-Konto): Journal (diary = Tagebuch, hw = Hausaufgaben, card = Karteikasten) je Nutzer. Nicht Teil von Schlagfertig Live.';

-- Indizes für den schrittweisen Abgleich (nur Änderungen seit dem letzten Abgleich).
-- Der Fremdschlüssel user_id steht jeweils vorne und ist damit auch für ON DELETE CASCADE abgedeckt.
create index if not exists sft_songs_user_server_idx   on public.sft_songs   (user_id, server_at);
create index if not exists sft_journal_user_server_idx on public.sft_journal (user_id, server_at);

-- ---------------------------------------------------------------- Server-Zeitstempel

create or replace function public.sft_touch_server_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.sft_touch_server_at() from public, anon, authenticated;

drop trigger if exists sft_songs_touch_server_at on public.sft_songs;
create trigger sft_songs_touch_server_at
  before insert or update on public.sft_songs
  for each row execute function public.sft_touch_server_at();

drop trigger if exists sft_journal_touch_server_at on public.sft_journal;
create trigger sft_journal_touch_server_at
  before insert or update on public.sft_journal
  for each row execute function public.sft_touch_server_at();

-- ---------------------------------------------------------------- Zeilenregeln (RLS)

alter table public.sft_songs   enable row level security;
alter table public.sft_journal enable row level security;

drop policy if exists sft_songs_select on public.sft_songs;
create policy sft_songs_select on public.sft_songs
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists sft_songs_insert on public.sft_songs;
create policy sft_songs_insert on public.sft_songs
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists sft_songs_update on public.sft_songs;
create policy sft_songs_update on public.sft_songs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists sft_songs_delete on public.sft_songs;
create policy sft_songs_delete on public.sft_songs
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists sft_journal_select on public.sft_journal;
create policy sft_journal_select on public.sft_journal
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists sft_journal_insert on public.sft_journal;
create policy sft_journal_insert on public.sft_journal
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists sft_journal_update on public.sft_journal;
create policy sft_journal_update on public.sft_journal
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists sft_journal_delete on public.sft_journal;
create policy sft_journal_delete on public.sft_journal
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- Rechte

revoke all on public.sft_songs, public.sft_journal from anon, public;
grant select, insert, update, delete on public.sft_songs, public.sft_journal to authenticated;

commit;
