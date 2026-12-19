# Werken aan dit project

Dit is de werkwijze voor mensen en AI-assistenten. De harde afspraken staan in [AGENTS.md](AGENTS.md); lees die eerst. Het doel: iedereen kan zien wat er verandert, waarom, en wat er wel en niet is gecontroleerd.

## 1. Voor je begint
- Weet je niet zeker of iets erbij hoort, vraag het de eigenaar. Wijzig alleen wat is gevraagd.
- Kijk in [docs/multiplayer.md](docs/multiplayer.md) of het onderwerp (online spelen) niet al een besluit of plan heeft.
- Werk op een eigen branch, nooit rechtstreeks op `main`. Eén onderwerp per branch en per PR.

## 2. De pull request
Het sjabloon (`.github/pull_request_template.md`) heeft zes kopjes. Vul ze eerlijk in:

| Kopje | Wat erin staat |
|---|---|
| **Wat** | Wat verandert er, voor de speler, in het spel en in de code. |
| **Waarom** | Welk probleem dit oplost, met een verwijzing als die er is. |
| **Risico** | Wat kan stuk gaan, en welk bestaand gedrag verandert. |
| **Hoe te controleren** | De stappen om het zelf te testen (lokaal, browser, CI), met de commando's. |
| **Wat is NIET gecontroleerd** | Een eerlijk overzicht: alleen headless getest, geen echte twee apparaten, enzovoort. |
| **Documentatie** | Is de documentatie bijgewerkt (README, `docs/multiplayer.md`)? Zo niet: waarom is dat niet nodig? Documentatie die niet meer klopt, is erger dan geen. |

Is een PR (deels) door een AI geschreven, laat dan de afsluiting staan die de tool toevoegt, en zet in de PR wat de AI deed en wat een mens controleerde.

## 3. Gestapelde PR's en mergen
Hangt een PR af van een andere (de een bouwt voort op de ander), stapel ze dan:
1. Neem de branch van de vorige PR als **basis** van de volgende, en zet in de beschrijving in welke volgorde ze moeten worden gemerged.
2. Merge **in volgorde**, van onder naar boven.
3. Kies **"Create a merge commit"**. Gebruik geen squash en geen rebase: de commits van de vorige PR zitten in de volgende, en bij squash of rebase komen ze er dubbel in te staan en ontstaan conflicten.
4. Zet vóór het mergen van de volgende PR de basis op `main` (GitHub doet dat vanzelf als je de branch na de merge verwijdert).
5. Verwijder de branch na het mergen ("Delete branch").

## 4. Controles
Lokaal en in de CI:
```bash
node tests/smoke.js                                   # rooktest en vangnet
node tests/readme-check.js && node tools/build-readme.js --check
cd tests/browser && npm ci && npx playwright install chromium && node run.js
```
- De CI (`.github/workflows/`) draait **`CI`** (syntaxcontrole, rooktest, README-controle) en **`Browsertests`**. De browsertests zijn niet verplicht, maar een rode uitslag moet je uitleggen.
- Staat een workflow op **`action_required`**, dan moet de eigenaar hem eerst goedkeuren ("Approve and run workflows") op de PR-pagina. Tot dan is de CI nog niet gedraaid: merge niet.
- Elke PR krijgt een **Vercel-preview** (een link in de PR). Probeer wat je wijzigt daar uit, bij online spelen met twee apparaten.

## 5. Reviewen
Een review is informatie voor de eigenaar, geen goedkeuring: de eigenaar besluit. Dat geldt ook voor reviews van AI's.

**Regels**
- Review een bepaalde commit en noem die (de volledige of de korte hash van de kop).
- Controleer beweringen zelf: draai de tests, lees de code, probeer het uit. Zet niets als "gecontroleerd" wat je niet zelf hebt gedaan.
- Is het een **zelfreview** (de auteur beoordeelt zijn eigen PR), zeg dat dan bovenaan.
- Noem wie of wat de review schreef (bijvoorbeeld "Review door Copilot") en wat je zelf niet hebt kunnen controleren.

**Formaat**
```markdown
## Review door <wie of wat> (zelfreview: de auteur van deze PR, geen onafhankelijke review)

Oordeel: akkoord / akkoord met aanpassingen / niet akkoord. Beoordeeld op head `abc1234`, tegen `main`.

1. [gecheckt] Wat je nakeek en hoe, met het resultaat (bijvoorbeeld welke test, welke aantallen).
2. [aanbevolen] Iets dat vóór het mergen of toepassen opgelost moet worden, met waarom en een oplossing.
3. [optioneel] Een kleinigheid die niet blokkeert.
4. [mening] Een afweging of voorkeur, zonder dat het een fout is.

Niet door mij gecontroleerd:
- Wat je niet kon of niet hebt nagekeken (bijvoorbeeld "twee echte apparaten", "CI draait nog").
```
- **[gecheckt]**: je hebt het zelf nagekeken. **[aanbevolen]**: moet worden opgelost. **[optioneel]**: kan, hoeft niet. **[mening]**: een afweging.
- Houd de punten kort en concreet. Een review zonder "Niet door mij gecontroleerd" is onvolledig.

## 6. Werken met AI-assistenten
- Een AI maakt geen PR en mergt niets zonder opdracht van de eigenaar, en past de Supabase-database niet aan zonder uitdrukkelijk verzoek.
- Een AI-review is geen goedkeuring. Wie hem plaatst of overneemt, blijft verantwoordelijk voor de inhoud.
- Wil je een AI iets laten doen in de repository (een workflow, een bot), beperk dan wie hem kan starten, en geef hem geen schrijfrechten die iedereen kan gebruiken.
- Geef een AI de context: wijs hem naar [AGENTS.md](AGENTS.md) en dit bestand. Claude Code leest `CLAUDE.md`, Copilot `.github/copilot-instructions.md` en Gemini CLI `GEMINI.md`; die bestanden verwijzen alleen naar `AGENTS.md`. Een andere tool leest ze misschien niet vanzelf: wijs hem er dan zelf naar.

## 7. Wijzigingen aan de database (Supabase)
De database wordt nooit door een script in de repository vanzelf aangepast. Het proces:
1. Schrijf de wijziging als SQL-bestand in `supabase/`, met bovenaan wat het doet, waarom, en hoe je het **terugdraait**.
2. Schrijf een **proef**: een SQL-bestand dat de wijziging toepast, wat moet werken en wat niet mag uitprobeert (als verschillende gebruikers, ook als iemand zonder aanmelding), en dan met een fout eindigt, met het verslag in de melding. Daardoor wordt alles teruggedraaid en blijft er niets achter. Het voorbeeld is [`supabase/gegevenslaag-test.sql`](supabase/gegevenslaag-test.sql).
3. Draai de proef eerst in een testproject of in een lokale Postgres, en daarna eventueel op het echte project. Controleer daarna dat er niets is blijven staan.
4. Zet in de PR **welke versie waar is getest** (lokaal, testproject, echt project).
5. **Toepassen** op het echte project doet de eigenaar, of een assistent pas na uitdrukkelijk verzoek.

## 8. Besluiten en plannen vastleggen
Een groot besluit of plan (bijvoorbeeld voor het online spelen) komt in [docs/multiplayer.md](docs/multiplayer.md), onder "Besluiten" of "Plan". Zo hoeft niemand het uit een gesprek of PR te halen.
