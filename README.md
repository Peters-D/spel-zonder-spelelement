# Spel zonder spelelement

Een kaartspel in de stijl van "oorlogje" voor 2 tot 8 spelers, in de browser. Spelers maken geen keuzes: zodra de kaarten gedeeld zijn, ligt de uitkomst vast. Vandaar de naam.

## Dit repository in het kort

- **Wat:** een kaartspel voor 2 tot 8 spelers in de browser, met een regelsysteem waarmee spelers zelf regels kunnen toevoegen, en een online-modus (Supabase). Gewone JavaScript, HTML en CSS: geen build-stap en geen framework.
- **Waar het draait:** de site staat op https://spel-zonder-spelelement.vercel.app (Vercel). De database voor online spelen staat bij Supabase. Zie [Hoe het draait](#hoe-het-draait).
- **Werken aan dit project:** lees [AGENTS.md](AGENTS.md) (voor AI's en mensen: de harde afspraken) en [CONTRIBUTING.md](CONTRIBUTING.md) (werkwijze, pull requests en reviews).
- **Online spelen:** hoe het nu werkt, de bekende beperkingen en het plan voor de herbouw staan in [docs/multiplayer.md](docs/multiplayer.md).
- **Spelregels en regelsysteem:** hieronder. Het regel-gedeelte van dit bestand wordt automatisch gemaakt.

<!-- REGELS:BEGIN -->
<!-- Dit deel is automatisch gemaakt uit js/rules.js met `node tools/build-readme.js`. Niet met de hand aanpassen. -->

## Spelregels

### Basisregels

Bij een voorbeeld staan de open kaarten in de volgorde van de spelers (speler 1, speler 2, enzovoort). Bij een voorbeeld met stapels staat van elke speler de bovenste kaart voorop.

- **Delen.** Een gewoon kaartspel van 52 kaarten wordt geschud en om de beurt zo gelijk mogelijk verdeeld over de spelers. Bij welke speler het delen begint, is ook toeval; zo krijgt niet steeds dezelfde speler een kaart extra als de kaarten niet precies opgaan. Iedere speler krijgt een gesloten stapel. Spelers maken geen keuzes: zodra de kaarten zijn gedeeld, ligt de uitkomst vast. Met dezelfde seed wordt altijd hetzelfde spel gedeeld.
- **Een ronde.** Elke speler die nog kaarten heeft, legt de bovenste kaart van de eigen stapel open op tafel. Alle open kaarten vormen samen de pot. De winnaar van de ronde krijgt de hele pot en legt die onderop de eigen stapel: eerst de eigen kaart waarmee de ronde begon, daarna de andere kaarten in de volgorde waarin ze zijn gelegd. De pot wordt niet geschud. Zo maakt het niet uit waar je aan tafel zit.
- **Wie wint een ronde?** De hoogste kaart wint. De volgorde van laag naar hoog is 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K, A. De kleur van een kaart telt niet mee, tenzij een extra regel dat zegt.
  - Voorbeeld: `A · K · Q` – De Aas is het hoogst en wint.
- **Battle.** Hebben twee of meer spelers dezelfde hoogste kaart, dan is er een battle. Alleen die spelers leggen een nieuwe kaart open (bovenop de pot); de andere spelers doen niet meer mee en hun kaarten blijven in de pot. De hoogste nieuwe kaart wint de hele pot. Zijn die weer gelijk, dan volgt een nieuwe battle. Heeft een speler in een battle geen kaart meer om te leggen, dan ligt die speler eruit. Vallen zo alle spelers in de battle af, dan dingen de overige spelers met hun open kaart mee naar de pot: de hoogste kaart wint, en bij gelijke kaarten volgt een battle.
  - Voorbeeld: `K · K · 5` – Twee Heren: die twee battlen. De 5 doet niet mee.
- **Uitgeschakeld en winnen.** Een speler zonder kaarten ligt eruit. Blijft er één speler over, dan wint die het spel: de laatste speler met kaarten. Vallen de laatste spelers in dezelfde ronde af en heeft niemand meer kaarten, dan winnen zij samen.
- **De winnaar kiest een regel.** Wie een spel wint, mag één van de extra regels omzetten voor het volgende spel: een regel die uit stond gaat aan, een regel die aan stond gaat uit. Die keuze geldt voor de spellen daarna zolang de pagina openstaat en staat op het startscherm als vinkje met de naam van de winnaar erbij; na verversen is alles weer standaard. Dat vinkje kun je voor een spel nog zelf omzetten. Met de knop "Volgend spel" ga je meteen verder met dezelfde spelers en regels, op een andere deling (met een ingevulde seed wordt dat de volgende seed). Winnen er spelers samen, dan kiezen zij samen één regel. Bij een spel zonder einde kiest niemand.
- **Spellen die niet eindigen.** Omdat de pot niet geschud wordt, kan een spel eindeloos doorgaan. Het spel rekent bij de start na of een spel zal eindigen en waarschuwt als dat niet zo lijkt. Komt er tijdens het spelen toch een eerdere stand terug, dan stopt het spel als onbeslist.

### Extra regels

Extra regels zijn optioneel en aan te vinken bij het starten van een spel.

- **2 verslaat Aas** (standaard uit). Liggen er zowel een 2 als een Aas, dan wint de 2 van alle kaarten op tafel, dus ook van een K. Zo blijft er altijd een duidelijke winnaar: zonder deze afspraak zou 2 verslaat A, A verslaat K en K verslaat 2 een cirkel zijn. Ligt er geen Aas, dan is de 2 gewoon de laagste kaart. Liggen er meerdere 2's, dan battlen die.
  - Voorbeeld: `2 · A` – De 2 wint van de Aas.
  - Voorbeeld: `2 · A · K` – De 2 wint van alles, ook van de K.
  - Voorbeeld: `2 · K` – Zonder Aas is de 2 gewoon de laagste kaart: de K wint.
  - Voorbeeld: `2 · 2 · A` – Twee 2's: die battlen. De Aas doet niet mee.
  - Voorbeeld: `2 · A · A` – De 2 wint van beide Azen.
  - Voorbeeld: `2 · A · 7 · 7` (met "Gelijke kaarten gaan voor" aan) – Het paar gaat voor: de zevens battlen.
- **Gelijke kaarten gaan voor** (standaard uit). Liggen er twee of meer kaarten van dezelfde waarde, dan begint daar een battle, ook als een andere speler een hogere kaart heeft. Liggen er meerdere paren, dan battlet het hoogste paar. De overige spelers doen niet meer mee; hun kaarten blijven in de pot. De regel geldt ook in elke volgende battle-ronde en gaat vóór andere extra regels. Met 2 spelers verandert er niets.
  - Voorbeeld: `A · 3 · 3` – Aas, 3 en 3: de twee drieën battlen. De Aas doet niet mee.
  - Voorbeeld: `A · 3 · 3 · 7 · 7` – Twee paren: het hoogste paar (de zevens) battlet.
  - Voorbeeld: `3 · 3 · 3 · A` – Drie gelijke kaarten battlen allemaal.
  - Voorbeeld: `A · K · Q` – Zonder paar wint gewoon de hoogste kaart.
  - Voorbeeld: `2 · A · A` (met "2 verslaat Aas" aan) – Het paar gaat voor: de Azen battlen, de 2 doet niet mee.
- **Battle ruimt de pot op** (standaard uit). Is er in een ronde een battle geweest, dan wint niemand de pot: alle kaarten op tafel gaan naar de aflegstapel, ook die van de spelers die niet meededen aan de battle. De winnaar van de battle krijgt dus niets. Zonder battle verandert er niets (ook als "Bij gelijkspel beslist het symbool" aan staat: dan is er nooit een battle). Afgelegde kaarten blijven uit het spel. Heeft een speler daardoor geen kaarten meer, dan ligt die eruit; hebben alle spelers geen kaarten meer, dan winnen de spelers die in die ronde afvielen samen.
  - Voorbeeld: stapels `K 4 2 · K 9 3 · 5 7 6` worden na één ronde `2 · 3 · 7 6`, met 5 kaarten op de aflegstapel – Speler 1 en 2 leggen allebei een K: battle. Speler 2 wint de battle met de 9, maar alle 5 kaarten op tafel gaan naar de aflegstapel. Speler 3 doet niet mee aan de battle en verliest de 5 ook.
  - Voorbeeld: stapels `A 4 · K 9` worden na één ronde `4 A K · 9`, met 0 kaarten op de aflegstapel – Zonder battle wint speler 1 de pot gewoon.
  - Voorbeeld: stapels `K · K 3` worden na één ronde `uit · uit`, met 3 kaarten op de aflegstapel – Speler 1 heeft in de battle geen kaart meer. Speler 2 wint de battle, maar de pot gaat naar de aflegstapel. Nu hebben beide spelers geen kaarten meer: zij winnen samen.
- **Revival** (standaard uit). Heeft een speler aan het einde van een ronde geen kaarten meer, dan krijgt die speler de bovenste kaart van de speler links van hem (spelers zonder kaarten worden overgeslagen) en doet vanaf de volgende ronde weer mee. Dat is zijn tweede kans, en die heeft elke speler maar één keer: raakt hij zijn kaarten daarna opnieuw kwijt, dan is hij definitief af. Wint hij tussendoor een ronde (ook samen met anderen), dan krijgt hij zijn tweede kans terug en kan hij later nogmaals een kaart krijgen. Dit gebeurt alleen zolang er op dat moment nog minstens 2 spelers kaarten hebben; is er nog maar één speler met kaarten, dan komt niemand terug en eindigt het spel gewoon. Met 2 spelers doet de regel dus niets, met 3 of meer wel. Vallen er meer spelers tegelijk af, dan gaat dat in de volgorde van de tafel; heeft de buur geen kaart meer te geven, dan krijgt die speler niets. Raakt een buur zijn laatste kaart kwijt, dan valt die zelf af en komt aan het einde van een volgende ronde in aanmerking voor een kaart.
  - Voorbeeld: stapels `K 4 · 3 · 9 5 6 · 2 8` worden na één ronde `4 K 3 9 2 · 5 · 6 · 8`, met 0 kaarten op de aflegstapel – Speler 1 wint de ronde. Speler 2 had maar één kaart en is die kwijt, maar krijgt de bovenste kaart van speler 3 (de linkerbuur) en doet de volgende ronde weer mee.
  - Voorbeeld: stapels `K 4 · 3 · 5 · 9 6 7 4 · 2 8` worden na één ronde `4 K 3 5 9 2 · 6 · 7 · 4 · 8`, met 0 kaarten op de aflegstapel – Speler 2 en 3 vallen tegelijk af. Voor allebei is speler 4 de eerste buur met kaarten: speler 2 krijgt de bovenste kaart van speler 4, speler 3 de volgende.
  - Voorbeeld: stapels `K 4 · 3 · 9 5` worden na één ronde `4 K 3 9 · 5 · uit`, met 0 kaarten op de aflegstapel – De regel werkt ook met 3 spelers: speler 2 krijgt de bovenste kaart van speler 3 (de linkerbuur) en doet de volgende ronde weer mee.
  - Voorbeeld: stapels `K 4 · 3 · 9` worden na één ronde `4 K 3 9 · uit · uit`, met 0 kaarten op de aflegstapel – Nog maar één speler houdt kaarten over: niemand komt terug en het spel is afgelopen.
- **Koninklijk paar** (standaard uit). Begon de winnaar van de ronde met een Heer (K) en lag er die ronde ook een Vrouw (Q) van een andere speler open, dan winnen zij samen. De pot wordt verdeeld van hoog naar laag: de Heer kiest de hoogste kaart, de Vrouw de tweede, de Heer de derde, enzovoort. Zo krijgen ze evenveel kaarten (bij een oneven pot krijgt de Heer er één meer), maar de Heer krijgt altijd de beste. Liggen er meer Vrouwen, dan delen ze allemaal mee, in de volgorde van de tafel. Gaat de pot naar de aflegstapel (Battle ruimt de pot op), dan is er niets te verdelen. Een Vrouw telt ook als winnaar van de ronde in de statistieken.
  - Voorbeeld: stapels `K 4 2 · Q 7 3 · 9 5 6` worden na één ronde `4 2 K 9 · 7 3 Q · 5 6`, met 0 kaarten op de aflegstapel – De Heer van speler 1 wint en er ligt een Vrouw van speler 2. De pot (K, Q, 9) gaat van hoog naar laag: de Heer krijgt K, de Vrouw Q, de Heer de 9.
  - Voorbeeld: stapels `K 4 · Q 7 · Q 3 · 9 5` worden na één ronde `4 K 9 · 7 Q · 3 Q · 5`, met 0 kaarten op de aflegstapel – Twee Vrouwen: ze delen allebei mee. De Heer kiest K, de eerste Vrouw Q, de tweede Vrouw Q, daarna weer de Heer (9).
  - Voorbeeld: stapels `A 4 · K 7 · Q 3` worden na één ronde `4 A K Q · 7 · 3`, met 0 kaarten op de aflegstapel – Wint de Aas, dan is er geen Heer die wint en krijgt speler 1 de hele pot.
  - Voorbeeld: stapels `K 4 · J 7 · 3 3` worden na één ronde `4 K J 3 · 7 · 3`, met 0 kaarten op de aflegstapel – Er ligt een Heer maar geen Vrouw: de Heer wint de hele pot, zoals altijd.
  - Voorbeeld: stapels `K 9 2 · K 5 3 · Q 6 4` worden na één ronde `2 K Q 5 · 3 · 6 4 K 9`, met 0 kaarten op de aflegstapel – Twee Heren battlen en speler 1 wint met de 9. Er ligt ook een Vrouw (speler 3), dus de pot (K, K, Q, 9, 5) wordt verdeeld: de Heer kiest K, de Vrouw de andere K, de Heer Q, de Vrouw 9, de Heer 5.
  - Voorbeeld: stapels `K 9 2 · K 5 3 · Q 6 4` (met "Battle ruimt de pot op" aan) worden na één ronde `2 · 3 · 6 4`, met 5 kaarten op de aflegstapel – Dezelfde battle, maar de hele pot gaat naar de aflegstapel: er is dan niets meer te verdelen.
- **Bij gelijkspel beslist het symbool** (standaard uit). Voor je begint kies je een volgorde van de vier symbolen: standaard ♠, ♥, ♦, ♣ (van hoog naar laag). Eindigen twee of meer spelers gelijk, dan wint de speler met het hoogste symbool en is er geen battle. Dat geldt ook voor gelijke kaarten bij "Gelijke kaarten gaan voor" en voor meerdere 2's bij "2 verslaat Aas". Omdat er geen battle meer komt, doet "Battle ruimt de pot op" dan niets. Is van een kaart het symbool niet bekend, dan battlen de spelers zoals gewoonlijk. Spellen duren hiermee meestal veel langer en eindigen vaker nooit.
  - Voorbeeld: `K♥ · K♠ · 3` – Twee Heren: ♠ staat hoger dan ♥, dus de ♠ wint en er is geen battle.
  - Voorbeeld: `A · K♠ · 3` – Zonder gelijkspel verandert er niets: de Aas wint.
  - Voorbeeld: `A · K♥ · K♠` (met "Gelijke kaarten gaan voor" aan) – Met "Gelijke kaarten gaan voor" winnen de Heren, en ♠ beslist welke: speler 3 wint meteen.
  - Voorbeeld: `2♦ · 2♣ · A` (met "2 verslaat Aas" aan) – Twee 2's winnen van de Aas; ♦ staat hoger dan ♣, dus speler 1 wint.

### Volgorde bij botsingen

Staan er meer extra regels aan, dan beslist de eerste regel in deze lijst die iets te zeggen heeft. Heeft geen enkele regel iets te zeggen, dan wint de hoogste kaart. Blijft er daarna een gelijkspel over en staat "Bij gelijkspel beslist het symbool" aan, dan beslist het symbool.

1. Gelijke kaarten gaan voor
2. 2 verslaat Aas
3. Bij gelijkspel beslist het symbool

Dezelfde uitleg staat in het spel zelf, onder de knop **📖 Spelregels**.
<!-- REGELS:EINDE -->

## Functies

- Stap voor stap spelen, auto-play met instelbare snelheid, of direct doorspoelen naar de winnaar (⏩). Met ↩️ ga je tot tien rondes terug, bijvoorbeeld om een battle nog eens te spelen.
- **Seed:** met dezelfde seed wordt altijd hetzelfde spel gedeeld, en de gebruikte seed staat in het spel. Laat het veld leeg voor een willekeurig spel. Loopt een spel vast, dan kiest **Nieuwe seed proberen** de volgende seed (1000 wordt 1001).
- **Cyclusdetectie:** het spel controleert vooraf en tijdens het spelen of een verdeling eindeloos doorgaat.
- Tik op een speler om diens stapel te bekijken.
- Statistieken: verloop van het aantal kaarten per speler, gewonnen rondes en battles.
- **Online multiplayer:** maak een kamer, deel de code van vijf tekens en laat elke speler op een eigen apparaat anoniem meedoen. De host kiest de regels en seed en bepaalt het tempo; de andere apparaten volgen dezelfde spelstappen. Bij vertrek draagt de host de kamer over; vertrekt de laatste speler, dan wordt de kamer verwijderd. Online zijn terugzetten en doorspoelen uitgeschakeld. Let op: een speler die midden in een lopend spel vertrekt, kan problemen geven (zie [docs/multiplayer.md](docs/multiplayer.md)). Het online model wordt herbouwd.

## Hoe het draait

| Onderdeel | Waarvoor | Waar |
|---|---|---|
| **Vercel** | De site zelf: statische bestanden, zonder build. Elke merge naar `main` zet de nieuwe versie vanzelf live, en elke pull request krijgt een eigen preview (een link in de PR). | Vercel-project `spel-zonder-spelelement`, domein `spel-zonder-spelelement.vercel.app`. |
| **Supabase** | Alleen voor online spelen: een Postgres-database (kamers en spelers), anonieme aanmelding en Realtime. Zonder kamer werkt het spel gewoon lokaal. | Project `cdoylfnwkmtgpcttxjin` (eu-west-1). De URL en de publieke sleutel staan in `js/config.js`. |
| **GitHub** | De code, pull requests en reviews. GitHub Actions draait de controles: `CI` (syntaxcontrole, rooktest, README-controle) en `Browsertests` (Playwright, niet verplicht). Dependabot houdt de gebruikte actions bij. | Deze repository. |

Goed om te weten:
- De sleutel in `js/config.js` begint met `sb_publishable_`: die is bedoeld om openbaar te zijn. De beveiliging zit in de regels (RLS) van de database, niet in het geheimhouden van de sleutel. Zet er nooit een geheime sleutel (`service_role`) neer.
- De `supabase-js`-bibliotheek komt van een CDN (jsdelivr, vaste versie, zonder controlesom). Dat is de enige externe code die de pagina laadt, naast de lettertypes van Google.
- Vercel heeft *Vercel Authentication* aan voor uitrollen die geen eigen domein hebben. Of de productie-URL zonder Vercel-account opent, is niet gecontroleerd: test dat in een privévenster.
- GitHub Pages bouwt de site ook nog (`https://peters-d.github.io/spel-zonder-spelelement/`). Of die kopie blijft bestaan, is nog niet besloten.

## Kaart van de bestanden

De scripts zijn gewone scripts (geen modules) en worden geladen in de volgorde van `index.html`. Die volgorde telt: `js/rules.js` compileert de regels al bij het laden.

| Wat | Bestanden |
|---|---|
| **Spelkern** (geen scherm) | `js/engine.js` voert de regels uit; `js/cards.js` kaarten en de seed-generator; `js/simulation.js` cyclusdetectie en doorspoelen; `js/steps.js` rekenwerk voor de stappenteller per speler; `js/groups.js` spelen in een groep met die teller op de gegevenslaag (eerste versie, alleen zichtbaar met `#groepen` achter het adres); `js/archive.js` het archief van een groep: ranglijst (2 punten voor een winst, 1 voor een gedeelde), jaaroverzicht, CSV en back-up (alleen zichtbaar met `#groepen`). Het spel is na het delen volledig deterministisch. |
| **Spelverloop en scherm** | `js/setup.js` instelscherm; `js/game.js` fases en klikken; `js/render.js` tafel; `js/animate.js` animaties; `js/controls.js` auto-play en doorspoelen; `js/undo.js` stap terug; `js/stats.js` statistieken; `js/rulebook.js` regelboek; `js/theme.js` en `css/` thema's. |
| **Regels** | `js/rules.js` de catalogus; `js/rule-dsl.js` controleert en compileert een regelbeschrijving (`logic`); `js/rule-registry.js` en `js/blocks-*.js` de bouwstenen; `js/rule-text.js` zinnen; `js/rule-builder*.js` de regelbouwer; `js/rule-prompt.js` de uitleg voor een taalmodel; `js/custom-rules*.js` eigen regels; `js/winner-rule.js` de winnaar zet een regel om. |
| **Online** | `js/online.js` de synchronisatielaag; `js/config.js` Supabase-URL en publieke sleutel; `supabase/` de SQL (zie [docs/multiplayer.md](docs/multiplayer.md)). |
| **Tests en gereedschap** | `tests/` rooktest, vangnet voor de regels en browsertests; `tools/build-readme.js` maakt het regel-gedeelte van dit bestand; `.github/` workflows en het PR-sjabloon. |

## Lokaal openen

Clone de repository en open `index.html` in een browser. Er is geen installatie of build-stap nodig.

```bash
git clone https://github.com/Peters-D/spel-zonder-spelelement.git
```

Online spelen vraagt internet en een Supabase-project met anonieme aanmelding aan; zonder kamer blijft het spel lokaal werken. Zie [Online spelen en Supabase](#online-spelen-en-supabase).

## Een nieuwe regel toevoegen

De regels staan op één plek: de catalogus in `js/rules.js`. Het vinkje bij het starten, het regelboek in het spel en het regel-gedeelte van deze README volgen daaruit vanzelf.

1. Voeg een object toe aan `RULES` in `js/rules.js`, met `id`, `priority`, `title`, `short`, `description`, `default`, `examples` en `logic`. Zie de uitleg bovenaan dat bestand. `logic` beschrijft wat de regel doet, als gegevens in plaats van code: op welk moment (`decide`, `tiebreak`, `award` of `roundEnd`), onder welke voorwaarde en met welk gevolg. De bouwstenen staan in het register (`js/rule-registry.js` en `js/blocks-*.js`); een beschrijving die niet klopt laat het laden stoppen met een melding. Kan een regel niet met de bouwstenen worden beschreven, voeg dan eerst een bouwsteen toe (zie hieronder). Zonder de code aan te passen kan een regel ook als tekstblok (JSON) worden ingevoerd, gecontroleerd en uitgeprobeerd met proefspellen: zie `js/custom-rules.js` (op het startscherm: de knop **➕ Eigen regel**). `js/rule-text.js` zet de zinnen van de bouwstenen in elkaar tot een Nederlandse zin en geeft de keuzes per moment; `js/rule-builder.js` en `js/rule-builder-ui.js` vormen de regelbouwer waarmee je een regel aan elkaar klikt (en die zelf voorbeelden zoekt); `js/rule-prompt.js` maakt de instructie waarmee je een taalmodel een regelblok laat schrijven (het spel maakt zelf geen verbinding). Een regel met een instelling meldt die met `stateNote`. Legt een regel kaarten af of haalt hij ze terug, zet dan `usesDiscard: true`. Een regel die niet beslist wie wint (moment `award` of `roundEnd`) laat in `examples` een scenario met stapels zien (`decks`, `after`, `discarded`, `text`), zie de uitleg bovenaan `js/rules.js`.
2. Draai `node tools/build-readme.js`. Dat werkt het regel-gedeelte van deze README bij. Pas dat gedeelte niet met de hand aan.
3. Draai `node tests/smoke.js --update` en bekijk het verschil in `tests/expected.json`: dat zijn de nieuwe regelcombinaties.
4. Draai `node tests/smoke.js`. Die moet slagen. De CI controleert dit ook, en dat de README klopt met de regels.

De test verdeelt zichzelf over de processorkernen (ten hoogste 4) en duurt dan op een computer met 4 kernen ongeveer 25 seconden (op GitHub kan dat anders uitvallen). Met `--serial` draait hij in één proces (ongeveer een minuut), handig om te zoeken waar iets misgaat. De test zelf staat in `tests/smoke-run.js`.

### Een nieuwe bouwsteen toevoegen

Een bouwsteen is een onderdeel van een beschrijving (`logic`): een voorwaarde, een gevolg, een keuze van spelers of een keuze van kaarten. Elke bouwsteen is één object in het register, met alles wat het spel ervan moet weten. De controle, de spelkern, de zinnen, de regelbouwer en de uitleg voor een taalmodel lezen dat object; daar hoeft niets bij.

1. Kies het bestand bij de soort: `js/blocks-conditions.js` (voorwaarde, `if`), `js/blocks-effects.js` (gevolg, `then`), `js/blocks-players.js` (spelers) of `js/blocks-cards.js` (kaarten). Bovenaan elk bestand staat welke onderdelen een bouwsteen van die soort heeft; `js/rule-registry.js` legt het register zelf uit.
2. Voeg een `defineBlock(soort, { ... })` toe, op de plek waar hij in de keuzelijsten en meldingen moet staan. Een voorwaarde heeft bijvoorbeeld:
   - `key`, `moments`, `label`, `sample` en `fields`: de sleutel, bij welke momenten hij kan, de naam in de bouwer, een voorbeeld dat klopt, en de sleutels die hij mag hebben;
   - `validate`, `test` en `sentence` (en eventueel `negated`): de controle, of hij klopt, en de bijzin ("er een Aas ligt");
   - `prompt`: zijn regel in de uitleg voor een taalmodel (bij een gevolg: gevolgen met precies dezelfde momenten komen daar samen op één regel, met "of" ertussen);
   - `builder`: zijn velden in de regelbouwer (`fresh`, `toLogic`, `fromLogic`, `editor`), gemaakt van de veldtypes kaarten, spelers, aantal en getal (`rbCards`, `rbPlayer`, `rbRange`, `rbInt` met hun editors). Kan de bouwer hem niet tonen, zet dan `builder: false`.
3. Mist er een onderdeel, dan stopt het laden met de melding welke (`defineBlock` controleert dat). Draai daarna `node tests/smoke.js`: de registertest probeert het voorbeeld bij elk moment, vraagt de zin en stuurt het voorbeeld heen en terug door de bouwer.
4. Het vangnet (`tests/rule-snapshot.json`) legt de zinnen, meldingen, het gedrag, de bouwer, de keuzes en de uitleg van alle bouwstenen vast, dus de test meldt de nieuwe keuze en de nieuwe regel in de uitleg als verschil. Draai `node tests/smoke.js --update` en bekijk het verschil in `tests/rule-snapshot.json`: daar horen alleen nieuwe beschrijvingen, de nieuwe keuze en de nieuwe regel in de uitleg bij te komen, en verder niets te veranderen.

Het spel zelf (de spelkern in `js/engine.js`) verandert niet. Een gevolg dat iets nieuws met kaarten doet, gebruikt een functie van de spelkern (zoals `engineDiscardPot`); is die er niet, dan hoort die er eerst bij, met een test.

### Browsertests

`tests/browser/` bevat tests in een echte (headless) Chromium met Playwright: klikken, toetsenbord en focus, thema's, het regelboek, de symboolkiezer en smalle schermen. Draaien: `cd tests/browser && npm ci && npx playwright install chromium && node run.js` (of `node run.js regelboek` voor alleen de tests met die tekst in de naam). In GitHub draait dit als aparte workflow *Browsertests*; die is niet verplicht, dus een rode uitslag houdt een merge niet tegen.

## Thema's

Het spel heeft vier thema's: **Oorlog** (groen met goud en rangstrepen, standaard), **Sovjet** (rood met goud en de rode ster), **Semechki** (zwart en wit, met een zonnebloempit met drie strepen als embleem) en **Bóbr** (bruin en crème, met een wodkafles als embleem en eigen kaarten met illustraties: de vier kleuren zijn Hamer & Sikkel, Sovjetster, Trainingspak en Semechki). Rechtsboven staat een knop met het icoon van het huidige thema (altijd zichtbaar, ook tijdens het spel); een klik opent een menu om te kiezen, zoals bij een taalkeuze. De keuze wordt in de browser onthouden. Thema's veranderen alleen het uiterlijk, nooit de spelregels.

Tijdens het spel zitten de spelers rond een ronde tafel, met de pot in het midden. `tableSeat` in `js/render.js` bepaalt per aantal spelers (2 tot 8) wie waar zit: de eerste speler onderaan, daarna met de klok mee; in een groepsspel zit je zelf onderaan. Elk thema heeft een eigen tafelblad en rand (`--table` en `--table-rim`).

Alle kleuren en versieringen staan in `css/themes.css`, als variabelen per thema (uitleg bovenaan dat bestand). De rest van de opmaak en het spel zelf gebruiken alleen die variabelen. Het thema staat in het attribuut `data-theme` van het `<html>`-element. De kaarten van Bóbr staan als SVG in `img/bobr` en worden in `css/cards-bobr.css` aan de kaarten gekoppeld (via het attribuut `data-card`, bijv. `h14` voor A♥).

Een thema met eigen kaartafbeeldingen (zoals Bóbr) zet in `THEME_CARD_FILES` in `js/theme.js` waar ze staan; ze worden dan alvast opgehaald zodra het thema gekozen is.

Een nieuw thema toevoegen:
1. Voeg in `css/themes.css` een blok `[data-theme="naam"]` toe met dezelfde variabelen als de andere thema's.
2. Voeg het thema toe aan `THEMES` in `js/theme.js` (id, naam en icoon), dan komt het in het menu.
3. Draai `node tests/smoke.js`. De test controleert dat een thema geen variabele vergeet, dat er buiten `themes.css` geen vaste kleuren staan en dat `THEMES` en de CSS overeenkomen.

## Online spelen en Supabase

Online spelen gebruikt een Supabase-project. In het project moeten staan:
- **Aanmelden:** *Allow anonymous sign-ins* staat aan (Authentication in het dashboard). Spelers doen anoniem mee; er zijn geen e-mailaccounts.
- **Tabellen `rooms` en `room_players`** met RLS. De opzet staat beschreven in [docs/multiplayer.md](docs/multiplayer.md). De SQL staat in [`supabase/online-tabellen.sql`](supabase/online-tabellen.sql) (vastgelegd uit het project; op het bestaande project niet opnieuw uitvoeren).
- **Realtime** aan voor die twee tabellen.
- **Rechten:** als Supabase `permission denied for table rooms` of `room_players` meldt, voer dan [`supabase/online-grants.sql`](supabase/online-grants.sql) uit in de SQL Editor. Dat verleent de tabelrechten aan ingelogde (ook anonieme) gebruikers; de RLS-regels bepalen wat ze mogen.
- **De functie `leave_room`:** voer [`supabase/online-leave-room.sql`](supabase/online-leave-room.sql) uit. Die draagt in één keer de host-rol over en verwijdert de speler uit de kamer, wat met losse updates niet kan. Zonder de functie meldt het spel dat bij het verlaten van een kamer.

Wil je een eigen project gebruiken, zet dan de URL en de publieke sleutel in `js/config.js`.

**Toegepast op het Supabase-project, nog niet in gebruik door het spel:** [`supabase/gegevenslaag.sql`](supabase/gegevenslaag.sql) beschrijft de gegevenslaag voor spelen in een vaste groep (groepen, leden, spellen, uitslagen en een logboek van regelwijzigingen), met een proef in [`supabase/gegevenslaag-test.sql`](supabase/gegevenslaag-test.sql). Het spel gebruikt die laag nog niet; de tabellen en functies staan wel al in de database.

## Werken aan dit project

Lees [AGENTS.md](AGENTS.md) en [CONTRIBUTING.md](CONTRIBUTING.md) voordat je iets wijzigt, ook als je een AI-assistent gebruikt.

## Licentie

Alle rechten voorbehouden.
