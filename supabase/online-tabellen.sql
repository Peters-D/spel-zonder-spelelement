-- De tabellen en regels van het online spelen met een host (js/online.js), zoals ze op het Supabase-project staan.
-- VASTGELEGD, niet nieuw: dit is uit het project afgelezen op 19 december 2026 (kolommen, controles, sleutels, RLS-regels, realtime).
-- Op het bestaande project hoef je dit NIET uit te voeren; het dient om een nieuw project (of een proef) op te bouwen.
--
-- Volgorde op een nieuw project:
--   1. dit bestand
--   2. supabase/online-grants.sql   (rechten voor de rol "authenticated"; anonieme aanmelding gebruikt die rol)
--   3. supabase/online-leave-room.sql  (de functie leave_room)
-- De gegevenslaag voor spelen in een groep (supabase/gegevenslaag.sql) is los hiervan.
--
-- Terugdraaien (alleen op een nieuw project of een proef; op het echte project niet doen, dit gooit alle kamers weg):
--   drop table public.room_players, public.rooms;   -- de tabellen verdwijnen daarbij ook uit de realtime-publicatie
--
-- Let op (zie docs/multiplayer.md, "Bekende beperkingen"): room_players heeft geen update-regel en geen unieke (room, seat), en de
-- stoel (seat) heeft hier geen grenzen; de client controleert dat. Dit bestand legt het zo vast als het is; verbeteringen horen in een
-- eigen wijziging.

create table public.rooms (
  code text primary key check (code ~ '^[A-Z0-9]{5}$'),
  host uuid not null default auth.uid(),
  phase text not null default 'lobby' check (phase in ('lobby', 'playing', 'finished')),
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 20000),
  step integer not null default 0 check (step >= 0),
  created_at timestamptz not null default now()
);

create table public.room_players (
  room text not null references public.rooms (code) on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null check (char_length(name) between 1 and 14),
  seat integer,
  joined_at timestamptz not null default now(),
  primary key (room, user_id)
);

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;

-- Wie is aangemeld (ook anoniem) mag alle kamers lezen; schrijven mag alleen de host (rooms) of de speler zelf (room_players).
create policy rooms_select on public.rooms for select to authenticated using (true);
create policy rooms_insert on public.rooms for insert to authenticated with check (host = auth.uid());
create policy rooms_update on public.rooms for update to authenticated using (host = auth.uid()) with check (host = auth.uid());
create policy rooms_delete on public.rooms for delete to authenticated using (host = auth.uid());
create policy players_select on public.room_players for select to authenticated using (true);
create policy players_insert on public.room_players for insert to authenticated with check (user_id = auth.uid());
create policy players_delete on public.room_players for delete to authenticated using (user_id = auth.uid());

-- Live bijwerken voor de spelers.
alter publication supabase_realtime add table public.rooms, public.room_players;
