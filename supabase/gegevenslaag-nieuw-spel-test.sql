-- Proef voor supabase/gegevenslaag-nieuw-spel.sql. Draai in één aanroep: gegevenslaag.sql, gegevenslaag-nieuw-spel.sql en dit bestand.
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
  ua uuid := 'a0000000-0000-4000-8000-00000000000a'; ub uuid := 'b0000000-0000-4000-8000-00000000000b'; ud uuid := 'd0000000-0000-4000-8000-00000000000d';
  rep text := ''; r jsonb; grp uuid; gcode text; ma uuid; mb uuid; gm uuid; gm2 uuid; n int;
begin
  perform public.__as(ua); r := public.create_group('Vrienden', 'Anna'); reset role;
  grp := (r->>'group_id')::uuid; gcode := r->>'code'; ma := (r->>'member_id')::uuid;
  perform public.__as(ub); r := public.join_group(gcode, 'Bo'); reset role; mb := (r->>'member_id')::uuid;
  perform public.__as(ua); r := public.create_game(grp); gm := (r->>'game_id')::uuid; reset role;
  rep := rep || public.__chk(gm is not null, 'het eerste spel kan er komen') || E'\n';
  -- Een spel in de lobby: geen tweede
  perform public.__as(ub);
  rep := rep || public.__fout(format('select public.create_game(%L)', grp), '55000', 'met een spel in de lobby geen nieuw spel') || E'\n';
  perform public.join_game(gm); reset role;
  -- Een lopend spel: geen tweede
  perform public.__as(ua); perform public.start_game(gm, 1);
  rep := rep || public.__fout(format('select public.create_game(%L)', grp), '55000', 'met een lopend spel geen nieuw spel') || E'\n';
  reset role; perform public.__as(ud);
  rep := rep || public.__fout(format('select public.create_game(%L)', grp), '42501', 'een buitenstaander maakt geen spel') || E'\n';
  reset role;
  select count(*) into n from public.games where group_id = grp;
  rep := rep || public.__chk(n = 1, 'er is nog steeds één spel (' || n || ')') || E'\n';
  -- Na het einde kan het wel, en het nummer telt door
  perform public.__as(ua); perform public.finish_game(gm, array[ma], false, 5, 1);
  r := public.create_game(grp); gm2 := (r->>'game_id')::uuid; reset role;
  rep := rep || public.__chk(gm2 is not null and (r->>'number')::int = 2, 'na het einde kan spel 2 komen') || E'\n';
  -- Een leeggelopen lobby ruimt zichzelf op; daarna kan er weer een nieuw spel
  perform public.__as(ua); perform public.leave_game(gm2);
  r := public.create_game(grp); reset role;
  rep := rep || public.__chk((r->>'number')::int = 2, 'na het verlaten van een lege lobby kan er weer een spel komen') || E'\n';
  n := (length(rep) - length(replace(rep, 'FOUT', ''))) / 4;
  raise exception E'%\n%', n || ' fout(en)', rep;
end $t$;
