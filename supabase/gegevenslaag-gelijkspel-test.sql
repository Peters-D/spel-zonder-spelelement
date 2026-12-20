-- Proef voor supabase/gegevenslaag-gelijkspel.sql. Draai in één aanroep: gegevenslaag.sql, gegevenslaag-gelijkspel.sql en dit bestand.
-- Eindigt met een fout met het verslag; daardoor wordt alles teruggedraaid. "0 fout(en)" bovenaan: alles slaagt.
create function public.__as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function public.__fout(q text, want text, label text) returns text language plpgsql as $$
begin
  execute q;
  return 'FOUT geen fout: ' || label;
exception when others then
  return case when sqlstate = want then 'ok   ' else 'FOUT ' end || label || ' (' || sqlstate || ')';
end $$;
create function public.__chk(c boolean, t text) returns text language sql as $$ select case when coalesce(c, false) then 'ok   ' else 'FOUT ' end || t $$;
do $t$
declare
  ua uuid := 'a0000000-0000-4000-8000-00000000000a'; ub uuid := 'b0000000-0000-4000-8000-00000000000b';
  uc uuid := 'c0000000-0000-4000-8000-00000000000c'; ud uuid := 'd0000000-0000-4000-8000-00000000000d';
  rep text := ''; r jsonb; grp uuid; gcode text; ma uuid; mb uuid; mc uuid; gm uuid; gm2 uuid; n int; s text; st text; sh boolean;
begin
  perform public.__as(ua); r := public.create_group('Vrienden', 'Anna'); reset role;
  grp := (r->>'group_id')::uuid; gcode := r->>'code'; ma := (r->>'member_id')::uuid;
  perform public.__as(ub); r := public.join_group(gcode, 'Bo'); reset role; mb := (r->>'member_id')::uuid;
  perform public.__as(uc); r := public.join_group(gcode, 'Cas'); reset role; mc := (r->>'member_id')::uuid;
  perform public.__as(ua); r := public.create_game(grp); gm := (r->>'game_id')::uuid; reset role;
  perform public.__as(ub); perform public.join_game(gm); reset role;
  perform public.__as(uc); perform public.join_game(gm); reset role;
  perform public.__as(ua); perform public.start_game(gm, 1); reset role;

  -- Wat nog steeds niet mag
  perform public.__as(ud);
  rep := rep || public.__fout(format('select public.finish_game(%L, %L::uuid[], false, 5, 1)', gm, '{}'), '42501', 'een buitenstaander meldt geen gelijkspel') || E'\n';
  reset role; perform public.__as(ub);
  rep := rep || public.__fout(format('select public.finish_game(%L, null, false, 5, 1)', gm), '22023', 'zonder lijst winnaars (null) is een fout') || E'\n';
  rep := rep || public.__fout(format('select public.finish_game(%L, %L::uuid[], true, 5, 1)', gm, '{}'), '22023', 'een gelijkspel kan niet gedeeld zijn') || E'\n';
  rep := rep || public.__fout(format('select public.finish_game(%L, %L::uuid[], false, -1, 1)', gm, '{}'), '22023', 'rondes blijven gecontroleerd bij een gelijkspel') || E'\n';
  rep := rep || public.__fout(format('select public.finish_game(%L, %L::uuid[], false, 5, 1)', gm, array[gen_random_uuid()]), '22023', 'een winnaar moet meedoen') || E'\n';
  select status into st from public.games where id = gm;
  rep := rep || public.__chk(st = 'playing', 'na al die weigeringen staat het spel nog open') || E'\n';

  -- Het gelijkspel zelf
  r := public.finish_game(gm, '{}', false, 12, 3); reset role;
  rep := rep || public.__chk(r->>'result' = 'finished', 'een gelijkspel sluit het spel af') || E'\n';
  select status, shared into st, sh from public.games where id = gm;
  rep := rep || public.__chk(st = 'finished' and sh = false, 'status finished, niet gedeeld') || E'\n';
  select count(*) into n from public.game_players where game_id = gm and outcome is not null;
  rep := rep || public.__chk(n = 0, 'niemand heeft een uitslag (' || n || ')') || E'\n';
  select rounds::text || '/' || battles::text into s from public.games where id = gm;
  rep := rep || public.__chk(s = '12/3', 'rondes en battles zijn opgeslagen (' || s || ')') || E'\n';
  -- De eerste melding telt: een late "winnaar" verandert niets.
  perform public.__as(ua); r := public.finish_game(gm, array[ma], false, 99, 99); reset role;
  rep := rep || public.__chk(r->>'result' = 'already', 'een tweede melding geeft already') || E'\n';
  select count(*) into n from public.game_players where game_id = gm and outcome is not null;
  rep := rep || public.__chk(n = 0, 'en verandert niets aan de uitslag') || E'\n';
  -- De ranglijst: iedereen heeft gespeeld, niemand heeft gewonnen
  perform public.__as(ua);
  select count(*) into n from public.standings where group_id = grp and played = 1 and wins = 0 and shared_wins = 0;
  rep := rep || public.__chk(n = 3, 'ranglijst: drie spelers met 1 gespeeld en 0 gewonnen (' || n || ')') || E'\n';
  -- Een volgend spel kan nu
  r := public.create_game(grp); gm2 := (r->>'game_id')::uuid; reset role;
  rep := rep || public.__chk(gm2 is not null, 'na het gelijkspel kan er een volgend spel komen') || E'\n';
  -- Een gewoon spel met winnaar werkt nog zoals eerst
  perform public.__as(ub); perform public.join_game(gm2); reset role;
  perform public.__as(ua); perform public.start_game(gm2, 1); r := public.finish_game(gm2, array[ma], false, 5, 1); reset role;
  select outcome into s from public.game_players where game_id = gm2 and member_id = ma;
  rep := rep || public.__chk(s = 'win', 'een spel met winnaar geeft nog steeds win') || E'\n';
  select outcome into s from public.game_players where game_id = gm2 and member_id = mb;
  rep := rep || public.__chk(s = 'lost', 'en de ander lost') || E'\n';

  n := (length(rep) - length(replace(rep, 'FOUT', ''))) / 4;
  raise exception E'%\n%', n || ' fout(en)', rep;
end $t$;
