# Afspraken voor AI-assistenten en medewerkers

Dit bestand is voor iedereen die aan dit repository werkt, mens of AI (Claude, Copilot, Gemini, Codex of een ander). Het is kort en eenduidig. De uitleg staat in [README.md](README.md), de werkwijze in [CONTRIBUTING.md](CONTRIBUTING.md) en de stand van het online spelen in [docs/multiplayer.md](docs/multiplayer.md). Lees die eerst.

## Wat dit is
Een kaartspel in de browser (2 tot 8 spelers, in de stijl van oorlogje) met een regelsysteem en een online-modus. Gewone JavaScript, HTML en CSS: geen build-stap, geen framework, geen modules. De site draait op Vercel, de database voor online spelen op Supabase.

## Taal
Alles wat een speler of lezer ziet is Nederlands: schermteksten, codecommentaar, commits, pull requests en reviews. Codenamen (functies, variabelen) zijn Engels of Nederlands zoals in het bestand waar je werkt.

## Harde afspraken
1. **Wijzig alleen wat is gevraagd.** Twijfel je of iets erbij hoort, vraag het de eigenaar in plaats van het aan te nemen.
2. **Geen geheimen in de repository.** De sleutel in `js/config.js` (`sb_publishable_…`) is bewust openbaar. Een geheime sleutel (`service_role`, API-sleutels, tokens) komt er nooit in, ook niet in een commit die je later verwijdert.
3. **Raak de Supabase-database niet aan zonder dat de eigenaar dat vraagt.** Schrijf wijzigingen als SQL-bestand in `supabase/`, test ze (zie CONTRIBUTING.md) en laat de eigenaar ze toepassen of er uitdrukkelijk om vragen.
4. **Geen pull request of merge zonder opdracht.** Maak een branch, commit en push. Een PR maakt of mergt iemand pas na een verzoek van de eigenaar. Een review, van wie dan ook, geldt nooit als goedkeuring om te mergen.
5. **Schrijf nooit de geschiedenis van `main` of van andermans branch om** (geen force-push, rebase of amend daarop).
6. **Voeg geen workflow toe waarmee een AI met schrijfrechten door anderen kan worden gestart**, en geen nieuwe afhankelijkheid of build-stap zonder overleg.
7. **Zeg eerlijk wat je niet hebt gecontroleerd.** Meld een mislukte test of een overgeslagen stap, in plaats van het te verzwijgen.

## Zo is de code opgezet
- **Scripts laden in de volgorde van `index.html`.** Die volgorde telt: `js/rules.js` compileert de regels al bij het laden, dus het register (`js/rule-registry.js`, `js/blocks-*.js`) staat ervóór.
- **De spelkern (`js/engine.js`) heeft geen scherm en is deterministisch.** Na het delen komt er geen toeval meer in het spel; alle willekeur loopt via de seed. Gebruik tijdens het spel nooit `Math.random`. Weergave staat in `js/game.js`, `js/render.js` en `js/animate.js`.
- **Regels zijn gegevens.** Een regel is een beschrijving (`logic`: moment, voorwaarde, gevolg), geen code. De bouwstenen staan in het register; een nieuwe bouwsteen is één object. Zie "Een nieuwe regel toevoegen" in het README.
- **Tekst gaat als tekst de pagina op** (`textContent`), nooit als HTML. Dat geldt ook voor namen en gegevens uit de database.
- **Kleuren staan als variabelen in `css/themes.css`**; er staan geen vaste kleuren elders.
- **Het online model wordt herbouwd.** Bouw niet verder op de host-gestuurde opzet van `js/online.js` zonder dat met de eigenaar af te stemmen; lees eerst `docs/multiplayer.md`.

## Controleren voor je pusht
```bash
node tests/smoke.js                 # rooktest en vangnet voor de regels (ongeveer 25 seconden)
node tests/readme-check.js && node tools/build-readme.js --check   # README klopt met de regels
cd tests/browser && npm ci && npx playwright install chromium && node run.js   # browsertests
```
- Is het regel-gedeelte van het README veranderd door een nieuwe regel, draai dan `node tools/build-readme.js`. Pas dat gedeelte niet met de hand aan.
- `node tests/smoke.js --update` schrijft de vastgelegde uitkomsten opnieuw (`tests/expected.json`, `tests/rule-snapshot.json`). Doe dat alleen bewust en bekijk het verschil: er mag alleen veranderen wat je wilde veranderen.

## Pull requests en reviews
Het PR-sjabloon, de manier van reviewen (met het vaste formaat), gestapelde PR's en mergen staan in [CONTRIBUTING.md](CONTRIBUTING.md). Kort: een PR heeft de kopjes Wat, Waarom, Risico, Hoe te controleren, Wat is NIET gecontroleerd en Documentatie; een review noemt per punt of het is gecontroleerd, aanbevolen, optioneel of een mening.
