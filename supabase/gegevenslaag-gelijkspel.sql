-- Een spel zonder winnaar afsluiten (een gelijkspel: niemand houdt kaarten over).
-- Vervolg op supabase/gegevenslaag.sql. NIET TOEGEPAST op het Supabase-project: de eigenaar past het toe, of vraagt er uitdrukkelijk om.
--
-- Wat verandert er: finish_game accepteert nu een lege lijst winnaars. Het spel gaat op 'finished'; niemand krijgt een uitslag
-- (game_players.outcome blijft leeg), dus het telt als gespeeld in de ranglijst (standings) maar niemand wint of verliest.
-- Verder is alles zoals het was: de eerste melding telt, alleen een deelnemer meldt, "gedeeld" moet kloppen met het aantal
-- winnaars (bij nul dus onwaar), en winnaars moeten meedoen. Een spel dat nooit eindigt wordt hiermee niet afgesloten: dat vraagt
-- eerst een besluit over wie zo'n spel mag afbreken.
--
-- Terugdraaien: draai de functie finish_game uit gegevenslaag.sql opnieuw (create or replace). De rechten blijven staan.

create or replace function public.finish_game(p_game uuid, p_winners uuid[], p_shared boolean, p_rounds int, p_battles int) returns jsonb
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
  if p_winners is null then raise exception 'De lijst met winnaars ontbreekt.' using errcode = '22023'; end if;
  select count(distinct w.m) into v_n from unnest(p_winners) as w(m);
  if exists (select 1 from unnest(p_winners) as w(m) where not exists (select 1 from public.game_players gp where gp.game_id = p_game and gp.member_id = w.m)) then
    raise exception 'Een winnaar doet niet mee aan dit spel.' using errcode = '22023';
  end if;
  if v_shared <> (v_n > 1) then raise exception 'Gedeelde winst klopt niet met het aantal winnaars.' using errcode = '22023'; end if;
  if p_rounds is null or p_rounds not between 0 and 1000000 or p_battles is null or p_battles not between 0 and 1000000 then
    raise exception 'Ongeldig aantal rondes of battles.' using errcode = '22023';
  end if;
  -- Bij een gelijkspel (geen winnaars) blijft outcome leeg.
  if v_n > 0 then
    update public.game_players set outcome = case when member_id = any (p_winners) then (case when v_shared then 'shared' else 'win' end) else 'lost' end
      where game_id = p_game;
  end if;
  update public.games set status = 'finished', finished_at = now(), rounds = p_rounds, battles = p_battles, shared = v_shared where id = p_game;
  return jsonb_build_object('result', 'finished');
end $$;
