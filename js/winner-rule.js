// De winnaar kiest een regel: na een spel met een winnaar (of met spelers die samen winnen) mag die winnaar één regel uit de catalogus (RULES in rules.js)
// omzetten voor het volgende spel: een regel die uit stond gaat aan, een regel die aan stond gaat uit. De keuze geldt voor de spellen
// daarna zolang de pagina openstaat en staat op het startscherm als vinkje, met "gekozen door ..." erbij. Er komen geen nieuwe
// regels bij: de winnaar kiest alleen uit de bestaande.
//
// De keuze wordt nergens bewaard: na verversen (F5) is alles weer standaard. Eerdere versies bewaarden haar in de browser; wat daar
// nog staat wordt bij het laden gewist (forgetOldWinnerRules).

const WINNER_BY_MAX = 30;
// Winnen er meer spelers samen, dan staan al hun namen erbij ("Anna, Bas en Chris"): ruimte voor 8 namen van 14 tekens.
const WINNER_BY_MAX_JOINT = 140;
const WINNER_OLD_STORAGE_KEY = 'spelzonderspelelement.winnaarsregels';
// { <regel-id>: { on: true/false, by: 'naam van de winnaar' } }, alleen voor regels waar een winnaar iets aan veranderd heeft
let winnerRules = {};
// De keuze die in het lopende spel al gemaakt is (de tekst ervan), of null. Een winnaar zet per spel één regel om: wie na de keuze
// een ronde terugstapt en het spel opnieuw uitspeelt, krijgt de knoppen niet nog een keer. Een nieuw spel begint weer met null.
let winnerChoiceDone = null;
function winnerChoiceReset(){
  winnerChoiceDone = null;
}

function currentWinnerRules(){
  return Object.assign({}, winnerRules);
}

function forgetOldWinnerRules(){
  try { localStorage.removeItem(WINNER_OLD_STORAGE_KEY); } catch (e){ /* geen opslag: er is niets te wissen */ }
}
forgetOldWinnerRules();

// Een nieuwe lijst waarin de regel de gekozen stand heeft (de oude lijst blijft ongewijzigd), of null als de keuze niet klopt.
// joint: de naam is een lijst van spelers die samen wonnen (langer toegestaan).
function chooseWinnerRule(map, ruleId, on, by, joint){
  if (!RULES.some(r => r.id === ruleId) || typeof on !== 'boolean') return null;
  return Object.assign({}, map, { [ruleId]: { on, by: typeof by === 'string' ? by.trim().slice(0, joint ? WINNER_BY_MAX_JOINT : WINNER_BY_MAX) : '' } });
}

function applyWinnerRuleChoice(rule, on, byName, joint){
  const next = chooseWinnerRule(winnerRules, rule.id, on, byName, joint);
  if (next) winnerRules = next;
  if (typeof markRuleChoice === 'function') markRuleChoice(rule.id, on, byName); // het vinkje op het startscherm
}

// Onder de eindbanner: de winnaar zet één regel om. Na één keuze verdwijnen de knoppen. Namen komen alleen als gewone tekst
// in de pagina. Wonnen er meer spelers samen, dan is winner { name: 'Anna en Bas', joint: true } en kiezen zij samen één regel.
function showWinnerRuleChoice(winner, winnerIds){
  const banner = document.getElementById('endBanner');
  const box = document.createElement('div');
  box.className = 'winner-choice';
  const intro = document.createElement('p');
  intro.textContent = winner.name + (winner.joint ? ' mogen samen' : ' mag') + ' één regel omzetten voor het volgende spel:';
  box.appendChild(intro);
  const buttons = document.createElement('div');
  buttons.className = 'winner-choice-buttons';
  let done = false;
  // Doorgaan naar het volgende spel kan altijd, met of zonder een regel om te zetten (zie startNextGame in setup.js).
  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'winner-next';
  nextBtn.textContent = 'Volgend spel ▶';
  nextBtn.addEventListener('click', () => {
    if (typeof onlineIsActive === 'function' && onlineIsActive()) onlineStartNextGame();
    else if (typeof groupsIsActive === 'function' && groupsIsActive()) groupsNextGame();
    else startNextGame();
  });
  if (winnerChoiceDone){ // in dit spel is al gekozen (het einde is opnieuw bereikt na "stap terug")
    intro.textContent = winnerChoiceDone;
    box.appendChild(nextBtn);
    banner.appendChild(box);
    return;
  }
  const canChooseOnline = typeof onlineCanChooseWinnerRule !== 'function' || onlineCanChooseWinnerRule(winnerIds || []);
  const canChooseGroup = !(typeof groupsIsActive === 'function' && groupsIsActive()) || groupsCanChooseWinnerRule(winnerIds || []);
  if (!canChooseOnline || !canChooseGroup){
    intro.textContent = 'Wachten op de winnaar om één regel om te zetten voor het volgende spel.';
    box.appendChild(nextBtn);
    banner.appendChild(box);
    return;
  }
  for (const rule of RULES){
    const wasOn = !!(game && game.rules && game.rules[rule.id]);
    // Een tegel per regel: de naam, de stand nu (Aan/Uit) en wat er na een klik van wordt.
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'winner-tile ' + (wasOn ? 'is-on' : 'is-off');
    const name = document.createElement('span');
    name.className = 'winner-tile-name';
    name.textContent = rule.title;
    const state = document.createElement('span');
    state.className = 'winner-tile-state';
    state.textContent = wasOn ? 'Aan' : 'Uit';
    const next = document.createElement('span');
    next.className = 'winner-tile-next';
    next.textContent = 'wordt: ' + (wasOn ? 'uit' : 'aan');
    btn.appendChild(name);
    btn.appendChild(state);
    btn.appendChild(next);
    // Voor een schermlezer met pauzes tussen de delen, zodat "Aan wordt: uit" niet als één brij klinkt.
    btn.setAttribute('aria-label', rule.title + ', nu ' + (wasOn ? 'aan' : 'uit') + ', wordt: ' + (wasOn ? 'uit' : 'aan'));
    btn.addEventListener('click', async () => {
      if (done) return;
      done = true;
      // In een groepsspel telt de keuze pas als de database haar heeft opgeslagen; lukt dat niet, dan blijven de tegels staan en kan de winnaar het opnieuw proberen.
      if (typeof groupsIsActive === 'function' && groupsIsActive() && !(await groupsWinnerRuleChosen(rule.id, !wasOn))){
        done = false;
        return;
      }
      applyWinnerRuleChoice(rule, !wasOn, winner.name, !!winner.joint);
      if (typeof onlineWinnerRuleChosen === 'function') onlineWinnerRuleChosen(rule.id, !wasOn, winner.name);
      box.innerHTML = '';
      const result = document.createElement('p');
      result.textContent = rule.title + ' staat in het volgende spel ' + (wasOn ? 'uit' : 'aan') + ', gekozen door ' + winner.name + '.';
      winnerChoiceDone = result.textContent;
      box.appendChild(result);
      box.appendChild(nextBtn);
    });
    buttons.appendChild(btn);
  }
  box.appendChild(buttons);
  box.appendChild(nextBtn);
  banner.appendChild(box);
}
