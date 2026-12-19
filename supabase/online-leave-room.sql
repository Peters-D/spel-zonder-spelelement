-- Een kamer verlaten, in één keer en aan de kant van de database.
--
-- Waarom een functie: de regels (RLS) van `rooms` laten alleen de huidige host de kamer wijzigen, en de gewijzigde rij moet nog steeds
-- van die host zijn. De host kan zijn rol dus niet zelf aan een ander geven, en de overdracht en het verwijderen van het
-- lidmaatschap kunnen zonder functie niet als één geheel gebeuren. Deze functie doet het wel, en alleen voor de aanroeper zelf.
--
-- Wat hij doet, voor de aangemelde gebruiker (ook een anonieme, die heeft de rol `authenticated`):
--   - is hij host en zijn er andere spelers: de eerste van hen (laagste stoel) wordt host, daarna verdwijnt hij uit de kamer;
--   - is hij host en zit hij er alleen: de kamer verdwijnt (de spelers verdwijnen mee, on delete cascade);
--   - is hij geen host: alleen zijn lidmaatschap verdwijnt;
--   - is hij geen lid (meer) van de kamer, of is de kamer er niet meer: er gebeurt niets (zo mag een tweede poging na een
--     verbroken verbinding gewoon).
-- Antwoord: { "result": "left" | "deleted" | "absent", "host": <nieuwe host, alleen bij left> }
--
-- Terugdraaien: drop function public.leave_room(text);
create or replace function public.leave_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_uid uuid := auth.uid();
  v_host uuid;
  v_successor uuid;
begin
  if v_uid is null then
    raise exception 'Niet aangemeld.' using errcode = '28000';
  end if;

  -- De kamer vergrendelen: een gelijktijdige join of leave wacht tot dit klaar is.
  select host into v_host from public.rooms where code = p_code for update;
  if not found then
    return jsonb_build_object('result', 'absent');
  end if;

  if v_host is distinct from v_uid and not exists (
    select 1 from public.room_players where room = p_code and user_id = v_uid
  ) then
    return jsonb_build_object('result', 'absent');
  end if;

  if v_host = v_uid then
    select user_id into v_successor
      from public.room_players
      where room = p_code and user_id <> v_uid
      order by seat nulls last, joined_at, user_id
      limit 1;
    if v_successor is null then
      delete from public.rooms where code = p_code;
      return jsonb_build_object('result', 'deleted');
    end if;
    update public.rooms set host = v_successor where code = p_code;
    v_host := v_successor;
  end if;

  delete from public.room_players where room = p_code and user_id = v_uid;
  return jsonb_build_object('result', 'left', 'host', v_host);
end
$body$;

revoke all on function public.leave_room(text) from public;
revoke all on function public.leave_room(text) from anon;
grant execute on function public.leave_room(text) to authenticated;
