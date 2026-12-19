-- Proef voor supabase/gegevenslaag.sql. Draai dit samen met dat bestand, in één aanroep (eerst gegevenslaag.sql, direct daarna dit
-- bestand). De proef eindigt met een fout met het verslag; daardoor wordt alles teruggedraaid en blijft er niets achter.
-- Doe dit liefst in een testproject. "0 fout(en)" bovenaan het verslag betekent dat alle controles slagen.
-- De proef doet zich voor als vijf gebruikers (zoals de rol 'authenticated' met een eigen id) en probeert ook wat niet mag.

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
  ua uuid := 'a0000000-0000-4000-8000-00000000000a';
  ub uuid := 'b0000000-0000-4000-8000-00000000000b';
  uc uuid := 'c0000000-0000-4000-8000-00000000000c';
  uc2 uuid := 'c2000000-0000-4000-8000-0000000000c2';
  ud uuid := 'd0000000-0000-4000-8000-00000000000d';
  ue uuid := 'e0000000-0000-4000-8000-00000000000e';
  rep text := '';
  r jsonb; grp uuid; gcode text; ma uuid; mb uuid; mc uuid; gm uuid; gm2 uuid; n int; n2 int; s text;
begin
  perform public.__as(ua); r := public.create_group('Vrienden', 'Anna'); reset role;
  grp := (r->>'group_id')::uuid; gcode := r->>'code'; ma := (r->>'member_id')::uuid;
  rep := rep || public.__chk(gcode ~ '^[A-Z0-9]{5}$', 'groepscode ' || gcode) || E'\n';
  perform public.__as(ub); r := public.join_group(gcode, 'Bo'); reset role; mb := (r->>'member_id')::uuid;
  perform public.__as(uc); r := public.join_group(lower(gcode), 'Cas'); reset role; mc := (r->>'member_id')::uuid;
  select count(*) into n from public.group_members where group_id = grp;
  rep := rep || public.__chk(n = 3, 'drie leden, ook met kleine letters in de code (' || n || ')') || E'\n';

  perform public.__as(ud);
  rep := rep || public.__fout(format('select public.join_group(%L, %L)', gcode, 'bo'), '23505', 'naam al in gebruik (hoofdletterongevoelig)') || E'\n';
  rep := rep || public.__fout(format('select public.join_group(%L, %L)', 'ZZZZZ', 'Dirk'), 'P0002', 'onbekende groepscode') || E'\n';
  select count(*) into n from public.groups; select count(*) into n2 from public.group_members;
  rep := rep || public.__chk(n = 0 and n2 = 0, 'buitenstaander ziet geen groepen of leden (' || n || ', ' || n2 || ')') || E'\n';
  rep := rep || public.__fout(format('select public.create_game(%L)', grp), '42501', 'buitenstaander kan geen spel maken') || E'\n';
  reset role;

  perform public.__as(ua);
  rep := rep || public.__fout(format($q$insert into public.games (group_id, number, created_by) values (%L, 99, %L)$q$, grp, ma), '42501', 'direct invoegen in games geweigerd') || E'\n';
  rep := rep || public.__fout(format($q$update public.groups set rules = '{"x":true}' where id = %L$q$, grp), '42501', 'direct wijzigen van groepsregels geweigerd') || E'\n';
  rep := rep || public.__fout(format($q$update public.group_members set is_owner = true where id = %L$q$, mb), '42501', 'zelf eigenaar maken geweigerd') || E'\n';
  rep := rep || public.__fout(format($q$delete from public.games where group_id = %L$q$, grp), '42501', 'direct verwijderen geweigerd') || E'\n';
  select count(*) into n from public.groups;
  rep := rep || public.__chk(n = 1, 'lid ziet alleen de eigen groep (' || n || ')') || E'\n';
  reset role;
  set local role anon;
  begin perform count(*) from public.groups; rep := rep || E'FOUT anon mag lezen\n';
  exception when others then rep := rep || case when sqlstate = '42501' then 'ok   ' else 'FOUT ' end || 'anon mag niets lezen (' || sqlstate || E')\n'; end;
  begin perform public.create_group('x', 'y'); rep := rep || E'FOUT anon kan groep maken\n';
  exception when others then rep := rep || case when sqlstate = '42501' then 'ok   ' else 'FOUT ' end || 'anon kan geen groep maken (' || sqlstate || E')\n'; end;
  reset role;
  perform set_config('request.jwt.claim.sub', '', true); perform set_config('request.jwt.claims', '', true); set local role authenticated;
  rep := rep || public.__fout('select public.create_group(''x'', ''y'')', '28000', 'zonder aanmelding geweigerd') || E'\n';
  reset role;

  perform public.__as(ua); r := public.create_game(grp); reset role; gm := (r->>'game_id')::uuid;
  perform public.__as(ub); perform public.join_game(gm); reset role;
  perform public.__as(uc); perform public.join_game(gm); reset role;
  perform public.__as(ud);
  rep := rep || public.__fout(format('select public.join_game(%L)', gm), '42501', 'buitenstaander kan niet meedoen') || E'\n';
  reset role;
  perform public.__as(ub);
  rep := rep || public.__fout(format('select public.start_game(%L, 1)', gm), '42501', 'alleen maker of eigenaar start') || E'\n';
  reset role;
  perform public.__as(ua); perform public.start_game(gm, 1);
  rep := rep || public.__fout(format('select public.start_game(%L, 1)', gm), '55000', 'tweede start geweigerd') || E'\n';
  reset role;
  select status, length(seed) into s, n from public.games where id = gm;
  rep := rep || public.__chk(s = 'playing' and n = 64, 'spel bezig, seed van ' || n || ' tekens') || E'\n';
  select string_agg(seat::text, ',' order by seat) into s from public.game_players where game_id = gm;
  rep := rep || public.__chk(s = '0,1,2', 'stoelen ' || s) || E'\n';
  select seat into n from public.game_players where game_id = gm and member_id = ma;
  rep := rep || public.__chk(n = 0, 'de maker zit op stoel 0') || E'\n';

  perform public.__as(ua); r := public.create_game(grp); gm2 := (r->>'game_id')::uuid;
  rep := rep || public.__fout(format('select public.start_game(%L, 1)', gm2), '55000', 'start met één speler geweigerd') || E'\n';
  r := public.leave_game(gm2); reset role;
  rep := rep || public.__chk(r->>'result' = 'deleted', 'leeg spel verdwijnt na vertrek') || E'\n';

  perform public.__as(ub);
  r := public.confirm_step(gm, 1); r := public.confirm_step(gm, 1);
  rep := rep || public.__chk((r->>'steps')::int = 1, 'bevestigen is herhaalbaar') || E'\n';
  rep := rep || public.__fout(format('select public.confirm_step(%L, 3)', gm), '22023', 'een stap overslaan geweigerd') || E'\n';
  r := public.confirm_step(gm, 2);
  reset role;
  select steps into n from public.game_players where game_id = gm and member_id = mb;
  select coalesce(sum(steps), 0) into n2 from public.game_players where game_id = gm and member_id <> mb;
  rep := rep || public.__chk(n = 2 and n2 = 0, 'alleen de eigen teller staat op 2 (' || n || ', ' || n2 || ')') || E'\n';
  perform public.__as(ud);
  rep := rep || public.__fout(format('select public.confirm_step(%L, 1)', gm), '42501', 'buitenstaander kan niet bevestigen') || E'\n';
  reset role;

  perform public.__as(uc);
  rep := rep || public.__fout(format('select public.finish_game(%L, %L::uuid[], false, 10, 1)', gm, array[ma, mb]), '22023', 'gedeelde winst klopt met het aantal winnaars') || E'\n';
  r := public.finish_game(gm, array[ma], false, 120, 7);
  rep := rep || public.__chk(r->>'result' = 'finished', 'spel afgerond door een deelnemer') || E'\n';
  reset role;
  perform public.__as(ua); r := public.finish_game(gm, array[mb], false, 1, 1); reset role;
  rep := rep || public.__chk(r->>'result' = 'already', 'tweede melding verandert niets') || E'\n';
  select outcome into s from public.game_players where game_id = gm and member_id = ma;
  select count(*) into n from public.game_players where game_id = gm and outcome = 'lost';
  rep := rep || public.__chk(s = 'win' and n = 2, 'uitslag: Anna wint, twee verliezers') || E'\n';

  perform public.__as(ub);
  rep := rep || public.__fout(format('select public.choose_rule(%L, %L, true)', gm, 'battleDiscard'), '42501', 'verliezer kan geen regel omzetten') || E'\n';
  reset role;
  perform public.__as(ua); r := public.choose_rule(gm, 'battleDiscard', true);
  rep := rep || public.__fout(format('select public.choose_rule(%L, %L, false)', gm, 'battleDiscard'), '23505', 'tweede keuze voor hetzelfde spel geweigerd') || E'\n';
  reset role;
  perform public.__as(ua);
  rep := rep || public.__fout(format('select public.choose_rule(%L, %L, true)', gm, 'bestaatNiet'), '22023', 'onbekende regel geweigerd') || E'\n';
  rep := rep || public.__fout(format('select public.choose_rule(%L, %L, true)', gm, 'suitOrder'), '22023', 'suitOrder is geen aan/uit-regel') || E'\n';
  select count(*) into n from public.rule_catalog;
  rep := rep || public.__chk(n = 6, 'catalogus leesbaar voor leden (' || n || ' regels)') || E'\n';
  reset role;
  select rules->>'battleDiscard' into s from public.groups where id = grp;
  select count(*) into n from public.rule_changes where group_id = grp;
  rep := rep || public.__chk(s = 'true' and n = 1, 'groepsregels bijgewerkt en gelogd') || E'\n';
  perform public.__as(ua); r := public.create_game(grp); gm2 := (r->>'game_id')::uuid;
  rep := rep || public.__fout(format('select public.choose_rule(%L, %L, true)', gm2, 'x'), '55000', 'regel omzetten kan pas na afloop') || E'\n';
  reset role;
  perform public.__as(ub); perform public.join_game(gm2); reset role;
  perform public.__as(ua); perform public.start_game(gm2, 1); reset role;
  select settings->'rules'->>'battleDiscard' into s from public.games where id = gm2;
  rep := rep || public.__chk(s = 'true', 'volgend spel start met de nieuwe regels') || E'\n';

  perform public.__as(ua); select played, wins into n, n2 from public.standings where member_id = ma; reset role;
  rep := rep || public.__chk(n = 1 and n2 = 1, 'ranglijst: Anna 1 gespeeld, 1 gewonnen (' || n || ', ' || n2 || ')') || E'\n';
  perform public.__as(ua); select played, wins into n, n2 from public.standings where member_id = mb; reset role;
  rep := rep || public.__chk(n = 1 and n2 = 0, 'ranglijst: Bo 1 gespeeld, 0 gewonnen (' || n || ', ' || n2 || ')') || E'\n';

  perform public.__as(ub);
  rep := rep || public.__fout(format('select public.unlink_member(%L)', mc), '42501', 'niet-eigenaar kan niet loskoppelen') || E'\n';
  reset role;
  perform public.__as(ua); r := public.unlink_member(mc); s := r->>'claim_code';
  rep := rep || public.__chk(s ~ '^[A-HJ-NP-Z2-9]{6}$', 'eigenaar krijgt een koppelcode (' || s || ')') || E'\n';
  rep := rep || public.__fout(format('select public.unlink_member(%L)', ma), '22023', 'eigenaar kan zichzelf niet loskoppelen') || E'\n';
  reset role;
  perform public.__as(uc); select count(*) into n from public.groups; reset role;
  rep := rep || public.__chk(n = 0, 'losgekoppeld apparaat ziet de groep niet meer') || E'\n';
  perform public.__as(ud);
  rep := rep || public.__fout(format('select public.join_group(%L, %L)', gcode, 'cas'), '42501', 'losgekoppelde naam zonder koppelcode geweigerd') || E'\n';
  rep := rep || public.__fout(format('select public.join_group(%L, %L, %L)', gcode, 'cas', 'AAAAAA'), '42501', 'verkeerde koppelcode geweigerd') || E'\n';
  rep := rep || public.__fout('select count(*) from public.member_claims', '42501', 'koppelcodes zijn niet te lezen voor een client') || E'\n';
  reset role;
  perform public.__as(uc2); r := public.join_group(gcode, 'cas', lower(s)); select count(*) into n from public.groups; reset role;
  select count(*) into n2 from public.member_claims;
  rep := rep || public.__chk((r->>'member_id')::uuid = mc and n = 1 and n2 = 0, 'met de koppelcode pakt een nieuw apparaat hetzelfde lid weer op; de code is dan weg') || E'\n';
  perform public.__as(ua); r := public.unlink_member(mc); s := r->>'claim_code'; reset role;
  update public.member_claims set expires_at = now() - interval '1 minute' where member_id = mc;
  perform public.__as(ud);
  rep := rep || public.__fout(format('select public.join_group(%L, %L, %L)', gcode, 'cas', s), '42501', 'verlopen koppelcode geweigerd') || E'\n';
  reset role;

  perform public.__as(ue);
  for n in 1..5 loop perform public.create_group('Groep ' || n, 'Eva'); end loop;
  rep := rep || public.__fout(format('select public.create_group(%L, %L)', 'Groep 6', 'Eva'), '55000', 'zesde groep per gebruiker geweigerd') || E'\n';
  reset role;

  raise exception E'RAPPORT: % fout(en) (alles teruggedraaid)\n%', (length(rep) - length(replace(rep, 'FOUT', ''))) / 4, rep;
end
$t$;
