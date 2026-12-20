-- Hoogstens één open spel per groep: create_game weigert een nieuw spel zolang de groep een spel in de lobby of een lopend spel heeft.
-- Vervolg op supabase/gegevenslaag.sql. NIET TOEGEPAST op het Supabase-project: de eigenaar past het toe, of vraagt er uitdrukkelijk om.
--
-- Waarom: de client controleert dit al, maar op een stand die verouderd kan zijn. Drukken twee spelers tegelijk op "Volgend spel", dan
-- komen er twee spellen in de lobby; het oudste valt dan uit beeld (de client toont alleen het nieuwste spel). De controle hoort
-- daarom in de database, onder de groepsvergrendeling die create_game al neemt.
--
-- Terugdraaien: draai de functie create_game uit gegevenslaag.sql opnieuw (create or replace). De rechten blijven staan.

create or replace function public.create_game(p_group uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_me uuid; v_game uuid; v_number int;
begin
  if v_uid is null then raise exception 'Niet aangemeld.' using errcode = '28000'; end if;
  v_me := public.my_member(p_group);
  if v_me is null then raise exception 'Je bent geen lid van deze groep.' using errcode = '42501'; end if;
  perform 1 from public.groups where id = p_group for update;
  if exists (select 1 from public.games where group_id = p_group and status in ('lobby', 'playing')) then
    raise exception 'Er wacht of loopt al een spel in deze groep.' using errcode = '55000';
  end if;
  select coalesce(max(number), 0) + 1 into v_number from public.games where group_id = p_group;
  insert into public.games (group_id, number, created_by) values (p_group, v_number, v_me) returning id into v_game;
  insert into public.game_players (game_id, member_id) values (v_game, v_me);
  return jsonb_build_object('game_id', v_game, 'number', v_number);
end $$;
