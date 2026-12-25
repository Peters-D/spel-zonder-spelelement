# Online spelen

Stand: 19 december 2026. Dit bestand beschrijft wat er nu is, wat er niet goed werkt, welke besluiten er zijn genomen en wat het plan is. Wat gecontroleerd is, staat erbij; wat niet, ook.

## 1. Wat er nu live is (het host-model)
Het online spelen draait rond een **kamer**: een rij in de database met een code van vijf tekens.
- Elk apparaat voert het hele spel zelf uit. Er gaat geen spelstand over de lijn, alleen een **stapnummer**.
- De **host** (wie de kamer maakte) bepaalt het tempo. Elke klik van de host verhoogt het stapnummer in de database (`rooms.step`). De andere apparaten zien dat en spelen dezelfde stappen na, met dezelfde seed. Missen ze stappen, dan spelen ze die in één keer in.
- Online zijn "stap terug" en doorspoelen uitgeschakeld.
- Spelers doen **anoniem** mee (anonieme aanmelding van Supabase). De sessie staat in de browser.

**De stroom, in `js/online.js`**
1. *Maken:* de host meldt zich anoniem aan, maakt een kamer (fase `lobby`) en zichzelf als speler op stoel 0.
2. *Meedoen:* met de code, alleen zolang de kamer in `lobby` is, op de eerste vrije stoel (hoogstens 8).
3. *Starten:* de host schrijft de fase `playing`, de namen, de regels, eigen regels en de seed naar `rooms.settings`, en het stapnummer 0.
4. *Spelen:* de host klikt, het stapnummer gaat omhoog, de anderen volgen via Realtime.
5. *Winnaar en volgend spel:* de winnaar zet één regel om. Een winnaar die geen host is, stuurt die keuze als bericht (broadcast) naar de host, die hem in de instellingen zet. Hetzelfde geldt voor een verzoek om het volgende spel.
6. *Vertrekken:* via de databasefunctie `leave_room` (zie hieronder): is de vertrekker host en zijn er anderen, dan krijgt de eerste speler (laagste stoel) de kamer; zit de host er alleen, dan verdwijnt de kamer.

## 2. Wat er in Supabase staat
Project `cdoylfnwkmtgpcttxjin` (eu-west-1). Gelezen met de beheertools, op 19 december 2026.

**Tabel `rooms`** (RLS aan): `code` (sleutel, 5 hoofdletters of cijfers), `host` (uuid, standaard de aanmelder), `phase` (`lobby`, `playing` of `finished`), `settings` (jsonb, kleiner dan 20 kB), `step` (geheel getal, minstens 0), `created_at`.

**Tabel `room_players`** (RLS aan): `room` (verwijst naar `rooms.code`, bij verwijderen van de kamer verdwijnen de spelers mee), `user_id` (uuid, standaard de aanmelder), `name` (1 tot 14 tekens), `seat` (mag leeg zijn), `joined_at`. Sleutel: `(room, user_id)`. Er is **geen** unieke index op `(room, seat)`.

**RLS-regels**

| Tabel | Lezen | Aanmaken | Wijzigen | Verwijderen |
|---|---|---|---|---|
| `rooms` | iedereen die is aangemeld | alleen met jezelf als host | alleen de host, en de gewijzigde rij moet ook van de host blijven | alleen de host |
| `room_players` | iedereen die is aangemeld | alleen je eigen rij | **geen regel**, dus niemand | alleen je eigen rij |

"Aangemeld" omvat ook anonieme gebruikers. **Realtime** staat aan voor beide tabellen.

**Functie `leave_room(p_code)`** (`supabase/online-leave-room.sql`, toegepast): regelt het vertrek in één keer. Dat moet aan de databasekant, omdat de RLS-regel van `rooms` een host zijn rol niet zelf laat overdragen.

**Gegevenslaag (nieuw, 19 december 2026):** de tabellen `groups`, `group_members`, `games`, `game_players`, `rule_changes`, `rule_catalog` en `member_claims`, de view `standings` en tien functies (zie `supabase/gegevenslaag.sql`). Alle tabellen hebben RLS; schrijven kan alleen via de functies. Het huidige online spel gebruikt ze niet.

**De SQL staat in de repository:** `supabase/online-tabellen.sql` legt `rooms`, `room_players`, de RLS-regels en de realtime-instelling vast, zoals ze op 19 december 2026 op het project stonden. Op een nieuw project voer je uit: `online-tabellen.sql`, `online-grants.sql` en `online-leave-room.sql`, in die volgorde. Gecontroleerd door het bestand lokaal in Postgres uit te voeren en de kolommen, controles, sleutels, indexen en regels te vergelijken met die van het project (dezelfde afdruk); de rechten (grants) zijn daarin niet vergeleken.

## 3. Bekende beperkingen
Gecontroleerd door de code en de database te lezen, behalve waar anders staat.
1. **Vertrek midden in een lopend spel.** De namenlijst van het spel (`rooms.settings.names`) blijft gelijk, de spelerslijst wordt korter. Gevolg: (a) een apparaat dat daarna ververst, kan niet meer terug het spel in (`onlineBeginGame` eist gelijke aantallen); (b) de winnaar wordt bepaald via de positie in de spelerslijst, dus na het vertrek van een speler met een lagere stoel kan de verkeerde speler de regelkeuze krijgen. Besluit: dit wordt niet opgelost in het huidige model (zie 4).
2. **Iedereen die is aangemeld, kan alle kamers lezen** en zich als speler aan elke kamer toevoegen, zonder controle op fase of aantal. Een negende speler, of een rij met een lege of ongeldige stoel (niet 0 tot 7), laat bij iedereen de controle van de spelerslijst falen. Een dubbele stoel valt niet op: die controleert de code niet. De kamercode is dus geen geheim.
3. **Winnaarskeuze en volgend spel** gaan via berichten waarin de afzender zelf opgeeft wie hij is. De host controleert dat, maar kan het niet bewijzen.
4. **Kamers worden nooit opgeruimd.** De fase `finished` wordt nergens gezet.
5. **Opnieuw meedoen met een andere naam** wordt stil genegeerd, omdat `room_players` geen wijzigregel heeft.
6. **Twee spelers die tegelijk meedoen** kunnen dezelfde stoel kiezen (geen unieke index), en dat valt niet op.
7. **Identiteit zit in de browser.** Wist iemand de browsergegevens of wisselt van apparaat, dan raakt hij zijn plek kwijt.
8. **Niet getest:** het gedrag met twee echte apparaten via Realtime (onder meer of een vertrek meteen in de lijst van de anderen verschijnt), en gelijktijdige acties.
9. **Externe code:** `supabase-js` komt van een CDN, zonder controlesom.

## 4. Besluiten
- **Het online model wordt herbouwd.** De precieze vorm is nog open (zie 6). De host-gestuurde opzet van nu is een tijdelijke live-modus.
- **Groepsspel: nieuw spel en lobby.** De client weigert een nieuw spel zolang er een spel wacht of loopt, maar zo'n controle op een verouderde stand houdt twee tegelijke klikken niet tegen; de echte controle staat in `supabase/gegevenslaag-nieuw-spel.sql` (**niet toegepast**). Vertrekt de maker van een spel uit de lobby en is de eigenaar van de groep niet in de buurt, dan kan niemand starten en ook geen nieuw spel maken: de anderen kunnen alleen vertrekken.
- **Vertrek midden in een spel** (punt 3.1) wordt niet gerepareerd in het huidige model; het is vastgelegd als beperking (PR #90).
- **Beginnen zonder e-mailaccounts.** Een lid is een naam in een groep, los van hoe iemand inlogt. Wist iemand zijn browser, dan koppelt de eigenaar het lid los en geeft een koppelcode aan de speler. Later inloggen met e-mail kan zonder het model te veranderen.
- **Het ontwerp van de gegevenslaag** (groepen, leden, spellen, uitslagen, regellogboek) staat in `supabase/gegevenslaag.sql`. Hij is op 19 december 2026 **toegepast** op het project (migratie `gegevenslaag`, op verzoek van de eigenaar); het spel gebruikt hem nog niet. Vooraf getest met 50 controles op het project (in een teruggedraaide transactie) en lokaal in Postgres; na het toepassen is alleen nagelopen dat de objecten, de rechten en de realtime-lijst kloppen, niet opnieuw de functies zelf.
- **De SQL staat in de repository, de uitvoering bij de eigenaar** (zie CONTRIBUTING.md, "Wijzigingen aan de database").

## 5. Het ontwerp voor de herbouw
De database (de gegevenslaag) staat er sinds 19 december 2026; de rest is alleen ontwerp en nog niet gebouwd.
- **Een groep met een vaste ledenlijst.** Spellen zijn van de groep. De scores, uitslagen en regelwijzigingen worden bewaard, zodat er een archief van een heel jaar ontstaat.
- **Geen host voor het tempo meer.** Elke speler heeft een eigen teller van bevestigde stappen (`game_players.steps`). Het spel gaat een stap verder als alle spelers die nog meedoen die stap hebben bevestigd. Elk apparaat rekent de stand zelf uit (seed, regels, tellers). Zo kan het live én over meerdere dagen. De spelmotor en het regelsysteem blijven zoals ze zijn.
- **Alle wijzigingen via databasefuncties.** Niemand schrijft rechtstreeks naar de tabellen; lezen mag alleen als je lid van de groep bent. Dat lost de punten 3.2 en 3.6 op.
- **De winnaar zet één regel om**, vastgelegd op de server (`choose_rule`), uit een bekende lijst van regels (`rule_catalog`).
- **Wat het archief bewaart:** per spel de datum, de deelnemers, de winnaar(s), het aantal rondes en battles, de regels bij de start en de seed. Bewaar de uitslag zelf en niet alleen de seed: een verandering in de spelmotor kan een oud spel anders laten uitpakken.
- **Nog niet in het ontwerp:** eigen regels en de symboolvolgorde opslaan, een tijdslimiet of overslaan voor spelers die niet reageren, meldingen, en de uitslag narekenen op de server (nu meldt een deelnemer hem, de eerste melding telt).

## 6. Open vragen voor de groep
1. Spelen we vooral tegelijk (live), over meerdere dagen, of allebei?
2. Wat gebeurt er als iemand niet reageert: wachten, overslaan na een tijd, of besluiten de rest door te gaan?
3. Willen we meldingen ("jij bent aan de beurt")? Zo ja, hoe: een appje, een link, of echte meldingen?
4. Wat willen we over een jaar kunnen terugzien, en hoe tellen we punten?
5. Blijven we bij anoniem met een koppelcode, of willen we later inloggen met e-mail?
6. Welke site is de echte: Vercel (`spel-zonder-spelelement.vercel.app`) of ook nog GitHub Pages? Opent de Vercel-site zonder Vercel-account (*Vercel Authentication* staat aan voor uitrollen zonder eigen domein; niet gecontroleerd)?

## 7. Mogelijke volgorde van werk
1. Gegevens en identiteit: de gegevenslaag is toegepast en de tabellen van het huidige model zijn vastgelegd als SQL (`supabase/online-tabellen.sql`).
2. Kamer en lobby via functies: aanmaken, meedoen, starten, vertrekken.
3. Spelen over meerdere dagen: de teller per speler, inhalen, "wacht op …". Het rekenwerk (`js/steps.js`) en een eerste aansluiting op de gegevenslaag (`js/groups.js`, alleen zichtbaar met `#groepen` achter het adres) staan er, met tests in de rooktest op een nagebootste database. Is het spel afgelopen, dan meldt een apparaat de uitslag met `finish_game`, zodra de hele tafel de laatste stap heeft bevestigd (de eerste melding telt; een gelijkspel zonder winnaar wordt met een lege lijst gemeld, maar de database accepteert dat pas na `supabase/gegevenslaag-gelijkspel.sql`, dat nog **niet is toegepast**; tot dan blijft zo'n spel open). Een klik werkt meteen op het eigen apparaat; de bevestigingen gaan daarna één voor één, op volgorde, naar de server. In het spelscherm staat op wie de tafel wacht, en na een fout de knop om opnieuw te synchroniseren (getest met een nagebootste server, niet op echte apparaten). Ook een speler die al af is, moet nog elke stap bevestigen. Nog niet gedaan: de regelkeuze van de winnaar (`choose_rule`), een volgend spel in de groep, vertrekken, en een proef met twee echte apparaten.
4. Spel afronden: de regelkeuze van de winnaar, het volgende spel, de uitslag naar het archief.
5. Archief: ranglijst en jaaroverzicht, met export (CSV) en een back-up (JSON) staan in `js/archive.js`, alleen zichtbaar met `#groepen`; de punten (2 voor een winst, 1 voor een gedeelde) bepaalt de client. Het jaar rekent op UTC. Niet geprobeerd met echte gegevens.

Bij elk stuk hoort een test op twee echte apparaten en een proef op de database (zie CONTRIBUTING.md).
