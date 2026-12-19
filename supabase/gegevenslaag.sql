-- De gegevenslaag voor spelen in een vaste groep: groepen, leden, spellen, uitslagen en het logboek van regelwijzigingen.
-- TOEGEPAST op het Supabase-project cdoylfnwkmtgpcttxjin op 19 december 2026 (migratie "gegevenslaag"); de site gebruikt hem nog niet. Proef: zie supabase/gegevenslaag-test.sql.
--
-- Uitgangspunten
--   - Niemand schrijft rechtstreeks naar de tabellen. Alle wijzigingen lopen via de functies onderaan (security definer), die zelf
--     controleren wie je bent en wat je mag. Lezen mag alleen als je lid van de groep bent; wie de groepscode niet kent, ziet niets.
--   - Een lid is een naam in een groep. Hoe iemand inlogt (nu: een anonieme sessie) staat los daarvan in group_members.user_id.
--     Wist iemand zijn browser, dan koppelt de eigenaar het lid los (unlink_member) en krijgt een koppelcode terug (drie dagen
--     geldig, alleen de eigenaar ziet hem); de speler pakt het lid met dezelfde naam weer op met die code (join_group). Zonder
--     code kan niemand een losgekoppelde naam overnemen, ook niet met de groepscode. Later inloggen met e-mail kan zonder dit
--     model te veranderen.
--   - Een winnaar kan alleen een regel omzetten die in rule_catalog staat (de aan/uit-regels van het spel, zie js/rules.js).
--     Komt er een regel bij in het spel, dan hoort er hier een rij bij. Eigen regels en de symboolvolgorde volgen later.
--   - Een gebruiker kan hoogstens 5 groepen maken.
--   - Elke speler heeft een eigen teller (game_players.steps): zijn bevestigde stappen. De server houdt niet bij wie er in het spel nog
--     meedoet; de apparaten rekenen de stand zelf uit uit de seed, de regels en de tellers.
--   - De uitslag meldt een deelnemer (finish_game); de eerste melding telt. Dat is vertrouwen onder vrienden, geen controle.
--
-- Terugdraaien: drop view public.standings; drop table public.rule_changes, public.game_players, public.games, public.group_members,
--   public.groups; en de functies hieronder (drop function public.<naam>).

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{5}$'),
  name text not null check (char_length(name) between 1 and 40),
  rules jsonb not null default '{}'::jsonb check (jsonb_typeof(rules) = 'object' and pg_column_size(rules) < 20000),
  created_at timestamptz not null default now()
);
create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 14),
  user_id uuid,
  is_owner boolean not null default false,
  joined_at timestamptz not null default now()
);
create unique index group_members_name_key on public.group_members (group_id, lower(name));
create unique index group_members_user_key on public.group_members (group_id, user_id) where user_id is not null;
create table public.games (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  number int not null,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  created_by uuid not null references public.group_members (id),
  seed text,
  settings jsonb,
  engine_version int check (engine_version between 1 and 1000),
  rounds int check (rounds >= 0),
  battles int check (battles >= 0),
  shared boolean,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  unique (group_id, number)
);
create table public.game_players (
  game_id uuid not null references public.games (id) on delete cascade,
  member_id uuid not null references public.group_members (id),
  seat int check (seat between 0 and 7),
  steps int not null default 0 check (steps between 0 and 100000),
  outcome text check (outcome in ('win', 'shared', 'lost')),
  joined_at timestamptz not null default clock_timestamp(),
  primary key (game_id, member_id),
  unique (game_id, seat)
);
create table public.rule_changes (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  game_id uuid not null unique references public.games (id) on delete cascade,
  member_id uuid not null references public.group_members (id),
  rule_id text not null check (rule_id ~ '^[A-Za-z0-9_-]{1,60}$'),
  turned_on boolean not null,
  created_at timestamptz not null default now()
);

-- De regels van het spel die een winnaar aan of uit kan zetten (js/rules.js, RULES). De symboolvolgorde (suitOrder) hoort er niet bij.
create table public.rule_catalog (id text primary key check (id ~ '^[A-Za-z0-9_-]{1,60}$'));
insert into public.rule_catalog (id) values ('twoBeatsAce'), ('battleFirst'), ('battleDiscard'), ('secondChance'), ('royalFamily'), ('suitBreak');
-- Koppelcodes voor losgekoppelde leden. Geen enkele client kan deze tabel lezen of schrijven; alleen de functies hieronder.
create table public.member_claims (
  member_id uuid primary key references public.group_members (id) on delete cascade,
  code text not null,
  expires_at timestamptz not null
);

-- ---- wie ben je? (voor de leesregels en de functies) ----
create function public.is_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid())
$$;
create function public.is_game_member(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.games g join public.group_members m on m.group_id = g.group_id
                 where g.id = p_game and m.user_id = auth.uid())
$$;
create function public.my_member(p_group uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.group_members where group_id = p_group and user_id = auth.uid()
$$;

-- ---- lezen: alleen leden van de groep; schrijven: nergens rechtstreeks ----
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.rule_changes enable row level security;
alter table public.rule_catalog enable row level security;
alter table public.member_claims enable row level security;
create policy catalog_select on public.rule_catalog for select to authenticated using (true);
create policy groups_select on public.groups for select to authenticated using (public.is_group_member(id));
create policy members_select on public.group_members for select to authenticated using (public.is_group_member(group_id));
create policy games_select on public.games for select to authenticated using (public.is_group_member(group_id));
create policy players_select on public.game_players for select to authenticated using (public.is_game_member(game_id));
create policy rule_changes_select on public.rule_changes for select to authenticated using (public.is_group_member(group_id));
revoke all on table public.groups, public.group_members, public.games, public.game_players, public.rule_changes, public.rule_catalog, public.member_claims from public, anon, authenticated;
grant select on table public.groups, public.group_members, public.games, public.game_players, public.rule_changes, public.rule_catalog to authenticated;

-- De ranglijst: per lid het aantal gespeelde, gewonnen en gedeeld gewonnen spellen. De punten (bijvoorbeeld 2 en 1) bepaalt de client.
create view public.standings with (security_invoker = true) as
select m.group_id, m.id as member_id, m.name,
       count(g.id) as played,
       count(gp.outcome) filter (where gp.outcome = 'win') as wins,
       count(gp.outcome) filter (where gp.outcome = 'shared') as shared_wins
from public.group_members m
left join public.game_players gp on gp.member_id = m.id
left join public.games g on g.id = gp.game_id and g.status = 'finished'
group by m.group_id, m.id, m.name;
revoke all on public.standings from public, anon, authenticated;
grant select on public.standings to authenticated;

-- ---- de functies ----
-- Foutcodes: 28000 niet aangemeld, 42501 niet toegestaan, P0002 niet gevonden, 22023 ongeldige invoer, 23505 bestaat al,
-- 55000 kan nu niet (verkeerde stand van het spel, of een limiet bereikt).

create function public.create_group(p_name text, p_my_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_me text := btrim(coalesce(p_my_name, ''));
  v_code text; v_group uuid; v_member uuid; v_try int := 0;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'De naam van de groep moet 1 tot 40 tekens lang zijn.' using errcode = '22023'; end if;
  if char_length(v_me) not between 1 and 14 then raise exception 'Je naam moet 1 tot 14 tekens lang zijn.' using errcode = '22023'; end if;
  if (select count(*) from public.group_members where user_id = v_uid and is_owner) >= 5 then
    raise exception 'Je hebt al 5 groepen gemaakt.' using errcode = '55000';
  end if;
  loop
    v_try := v_try + 1;
    select string_agg(substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 1 + floor(random() * 36)::int, 1), '') into v_code from generate_series(1, 5);
    begin
      insert into public.groups (code, name) values (v_code, v_name) returning id into v_group;
      exit;
    exception when unique_violation then
      if v_try >= 10 then raise exception 'Er kon geen unieke groepscode worden gemaakt.' using errcode = '23505'; end if;
    end;
  end loop;
  insert into public.group_members (group_id, name, user_id, is_owner) values (v_group, v_me, v_uid, true) returning id into v_member;
  return jsonb_build_object('group_id', v_group, 'code', v_code, 'member_id', v_member);
end $$;

create function public.join_group(p_code text, p_my_name text, p_claim text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_me text := btrim(coalesce(p_my_name, ''));
  v_group public.groups; v_member public.group_members;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  if char_length(v_me) not between 1 and 14 then raise exception 'Je naam moet 1 tot 14 tekens lang zijn.' using errcode = '22023'; end if;
  select * into v_group from public.groups where code = upper(btrim(coalesce(p_code, '')));
  if not found then raise exception 'Groep niet gevonden.' using errcode = 'P0002'; end if;
  select * into v_member from public.group_members where group_id = v_group.id and user_id = v_uid;
  if found then return jsonb_build_object('group_id', v_group.id, 'member_id', v_member.id, 'name', v_member.name); end if;
  select * into v_member from public.group_members where group_id = v_group.id and lower(name) = lower(v_me) for update;
  if found then
    if v_member.user_id is not null then
      raise exception 'Deze naam is al in gebruik. Vraag de eigenaar van de groep om je los te koppelen en om een koppelcode.' using errcode = '23505';
    end if;
    if not exists (select 1 from public.member_claims where member_id = v_member.id and code = upper(btrim(coalesce(p_claim, ''))) and expires_at > now()) then
      raise exception 'Voor deze naam is een koppelcode nodig: die ontbreekt, klopt niet of is verlopen. Vraag de eigenaar van de groep erom.' using errcode = '42501';
    end if;
    update public.group_members set user_id = v_uid where id = v_member.id;
    delete from public.member_claims where member_id = v_member.id;
  else
    if (select count(*) from public.group_members where group_id = v_group.id) >= 20 then
      raise exception 'Deze groep zit vol (20 leden).' using errcode = '55000';
    end if;
    insert into public.group_members (group_id, name, user_id) values (v_group.id, v_me, v_uid) returning * into v_member;
  end if;
  return jsonb_build_object('group_id', v_group.id, 'member_id', v_member.id, 'name', v_member.name);
end $$;

create function public.unlink_member(p_member uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_m public.group_members; v_claim text; v_until timestamptz := now() + interval '3 days';
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_m from public.group_members where id = p_member for update;
  if not found then raise exception 'Lid niet gevonden.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.group_members where group_id = v_m.group_id and user_id = v_uid and is_owner) then
    raise exception 'Alleen de eigenaar van de groep kan een lid loskoppelen.' using errcode = '42501';
  end if;
  if v_m.user_id = v_uid then raise exception 'Je kunt jezelf niet loskoppelen.' using errcode = '22023'; end if;
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') into v_claim from generate_series(1, 6);
  update public.group_members set user_id = null where id = p_member;
  insert into public.member_claims (member_id, code, expires_at) values (p_member, v_claim, v_until)
    on conflict (member_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  return jsonb_build_object('result', 'unlinked', 'claim_code', v_claim, 'expires_at', v_until);
end $$;

create function public.create_game(p_group uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_me uuid; v_game uuid; v_number int;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  v_me := public.my_member(p_group);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  perform 1 from public.groups where id = p_group for update;
  select coalesce(max(number), 0) + 1 into v_number from public.games where group_id = p_group;
  insert into public.games (group_id, number, created_by) values (p_group, v_number, v_me) returning id into v_game;
  insert into public.game_players (game_id, member_id) values (v_game, v_me);
  return jsonb_build_object('game_id', v_game, 'number', v_number);
end $$;

create function public.join_game(p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_g public.games; v_me uuid;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_g from public.games where id = p_game for update;
  if not found then raise exception 'Spel niet gevonden.' using errcode = 'P0002'; end if;
  v_me := public.my_member(v_g.group_id);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  if v_g.status <> 'lobby' then raise exception 'Dit spel is al gestart.' using errcode = '55000'; end if;
  if exists (select 1 from public.game_players where game_id = p_game and member_id = v_me) then return jsonb_build_object('result', 'already'); end if;
  if (select count(*) from public.game_players where game_id = p_game) >= 8 then raise exception 'Dit spel zit vol (8 spelers).' using errcode = '55000'; end if;
  insert into public.game_players (game_id, member_id) values (p_game, v_me);
  return jsonb_build_object('result', 'joined');
end $$;

create function public.leave_game(p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_g public.games; v_me uuid; v_left int;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_g from public.games where id = p_game for update;
  if not found then return jsonb_build_object('result', 'absent'); end if;
  v_me := public.my_member(v_g.group_id);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  if v_g.status <> 'lobby' then raise exception 'Een gestart spel kun je niet verlaten.' using errcode = '55000'; end if;
  delete from public.game_players where game_id = p_game and member_id = v_me;
  select count(*) into v_left from public.game_players where game_id = p_game;
  if v_left = 0 then delete from public.games where id = p_game; return jsonb_build_object('result', 'deleted'); end if;
  return jsonb_build_object('result', 'left');
end $$;

create function public.start_game(p_game uuid, p_engine_version int default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_g public.games; v_me uuid; v_owner boolean; v_n int; v_rules jsonb; v_seed text;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_g from public.games where id = p_game for update;
  if not found then raise exception 'Spel niet gevonden.' using errcode = 'P0002'; end if;
  v_me := public.my_member(v_g.group_id);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  select is_owner into v_owner from public.group_members where id = v_me;
  if v_g.created_by <> v_me and not v_owner then raise exception 'Alleen de maker van het spel of de eigenaar van de groep kan starten.' using errcode = '42501'; end if;
  if v_g.status <> 'lobby' then raise exception 'Dit spel is al gestart.' using errcode = '55000'; end if;
  if p_engine_version is null or p_engine_version not between 1 and 1000 then raise exception 'Ongeldige versie van de spelmotor.' using errcode = '22023'; end if;
  select count(*) into v_n from public.game_players where game_id = p_game;
  if v_n < 2 then raise exception 'Er zijn minstens 2 spelers nodig.' using errcode = '55000'; end if;
  select rules into v_rules from public.groups where id = v_g.group_id;
  v_seed := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.game_players gp set seat = x.rn - 1
    from (select member_id, row_number() over (order by joined_at, member_id) as rn from public.game_players where game_id = p_game) x
    where gp.game_id = p_game and gp.member_id = x.member_id;
  update public.games set status = 'playing', seed = v_seed, settings = jsonb_build_object('rules', v_rules),
    engine_version = p_engine_version, started_at = now() where id = p_game;
  return jsonb_build_object('seed', v_seed, 'players', v_n);
end $$;

create function public.confirm_step(p_game uuid, p_step int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_g public.games; v_me uuid; v_steps int;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_g from public.games where id = p_game;
  if not found then raise exception 'Spel niet gevonden.' using errcode = 'P0002'; end if;
  v_me := public.my_member(v_g.group_id);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  if v_g.status <> 'playing' then raise exception 'Dit spel is niet bezig.' using errcode = '55000'; end if;
  select steps into v_steps from public.game_players where game_id = p_game and member_id = v_me for update;
  if not found then raise exception 'Je doet niet mee aan dit spel.' using errcode = '42501'; end if;
  if p_step is null or p_step < 1 then raise exception 'Ongeldige stap.' using errcode = '22023'; end if;
  if p_step <= v_steps then return jsonb_build_object('steps', v_steps); end if;
  if p_step > v_steps + 1 then raise exception 'Stap % kan nog niet: je staat op stap %.', p_step, v_steps using errcode = '22023'; end if;
  update public.game_players set steps = p_step where game_id = p_game and member_id = v_me;
  return jsonb_build_object('steps', p_step);
end $$;

create function public.finish_game(p_game uuid, p_winners uuid[], p_shared boolean, p_rounds int, p_battles int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_g public.games; v_me uuid; v_n int; v_shared boolean := coalesce(p_shared, false);
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_g from public.games where id = p_game for update;
  if not found then raise exception 'Spel niet gevonden.' using errcode = 'P0002'; end if;
  v_me := public.my_member(v_g.group_id);
  if v_me is null or not exists (select 1 from public.game_players where game_id = p_game and member_id = v_me) then
    raise exception 'Je doet niet mee aan dit spel.' using errcode = '42501';
  end if;
  if v_g.status = 'finished' then return jsonb_build_object('result', 'already'); end if;
  if v_g.status <> 'playing' then raise exception 'Dit spel is niet bezig.' using errcode = '55000'; end if;
  if p_winners is null or cardinality(p_winners) = 0 then raise exception 'Er moet minstens één winnaar zijn.' using errcode = '22023'; end if;
  select count(distinct w.m) into v_n from unnest(p_winners) as w(m);
  if exists (select 1 from unnest(p_winners) as w(m) where not exists (select 1 from public.game_players gp where gp.game_id = p_game and gp.member_id = w.m)) then
    raise exception 'Een winnaar doet niet mee aan dit spel.' using errcode = '22023';
  end if;
  if v_shared <> (v_n > 1) then raise exception 'Gedeelde winst klopt niet met het aantal winnaars.' using errcode = '22023'; end if;
  if p_rounds is null or p_rounds not between 0 and 1000000 or p_battles is null or p_battles not between 0 and 1000000 then
    raise exception 'Ongeldig aantal rondes of battles.' using errcode = '22023';
  end if;
  update public.game_players set outcome = case when member_id = any (p_winners) then (case when v_shared then 'shared' else 'win' end) else 'lost' end
    where game_id = p_game;
  update public.games set status = 'finished', finished_at = now(), rounds = p_rounds, battles = p_battles, shared = v_shared where id = p_game;
  return jsonb_build_object('result', 'finished');
end $$;

create function public.choose_rule(p_game uuid, p_rule_id text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_g public.games; v_me uuid; v_out text;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  select * into v_g from public.games where id = p_game for update;
  if not found then raise exception 'Spel niet gevonden.' using errcode = 'P0002'; end if;
  v_me := public.my_member(v_g.group_id);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  if v_g.status <> 'finished' then raise exception 'Het spel is nog niet afgelopen.' using errcode = '55000'; end if;
  select outcome into v_out from public.game_players where game_id = p_game and member_id = v_me;
  if v_out is null or v_out not in ('win', 'shared') then raise exception 'Alleen een winnaar kan een regel omzetten.' using errcode = '42501'; end if;
  if p_rule_id is null or p_rule_id !~ '^[A-Za-z0-9_-]{1,60}$' or p_on is null then raise exception 'Ongeldige regelkeuze.' using errcode = '22023'; end if;
  if not exists (select 1 from public.rule_catalog where id = p_rule_id) then raise exception 'Onbekende regel: %.', p_rule_id using errcode = '22023'; end if;
  if exists (select 1 from public.rule_changes where game_id = p_game) then raise exception 'Voor dit spel is al een regel omgezet.' using errcode = '23505'; end if;
  update public.groups set rules = jsonb_set(rules, array[p_rule_id], to_jsonb(p_on), true) where id = v_g.group_id;
  insert into public.rule_changes (group_id, game_id, member_id, rule_id, turned_on) values (v_g.group_id, p_game, v_me, p_rule_id, p_on);
  return jsonb_build_object('rules', (select rules from public.groups where id = v_g.group_id));
end $$;

-- ---- rechten op de functies: alleen ingelogde gebruikers (ook anonieme); my_member is alleen voor intern gebruik ----
do $g$
declare f record;
begin
  for f in select p.oid::regprocedure::text as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('create_group','join_group','unlink_member','create_game','join_game','leave_game','start_game','confirm_step','finish_game','choose_rule','is_group_member','is_game_member','my_member')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname <> 'my_member' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $g$;

-- Live bijwerken voor de leden (de leesregels hierboven bepalen wie wat ontvangt).
alter publication supabase_realtime add table public.groups, public.group_members, public.games, public.game_players, public.rule_changes;
