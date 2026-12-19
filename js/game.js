// ---- Click-driven phase system ----
// Dit bestand regelt alleen wat je ziet en wanneer. De spelregels zelf staan in engine.js.
// phases: 'idle' -> 'revealed' -> 'battle-pending' -> 'battle-revealed' -> 'round-over' -> (back to 'idle' via next round) / 'game-over'
let phase = 'idle';
let displayPot = 0; // settled pot count shown to the user — only updates once a battle round is resolved

const playBtn = document.getElementById('playBtn');

// De enige plek waar de fase verandert. De knoppen volgen meteen, zodat ze nooit bij een andere fase horen dan die het spel heeft.
function setPhase(next){
  phase = next;
  updateButtonLabel();
}

function updateButtonLabel(){
  if (phase === 'idle') playBtn.textContent = 'Speel ronde';
  else if (phase === 'revealed') playBtn.textContent = 'Bepaal winnaar';
  else if (phase === 'battle-pending') playBtn.textContent = 'Leg battle-kaarten';
  else if (phase === 'battle-revealed') playBtn.textContent = 'Bepaal winnaar';
  else if (phase === 'round-over') playBtn.textContent = 'Ruim tafel op';
  else if (phase === 'cleared') playBtn.textContent = 'Speel ronde';
  const onlineActive = typeof onlineIsActive === 'function' && onlineIsActive();
  const onlineHostCanAdvance = onlineActive && typeof onlineCanAdvance === 'function' && onlineCanAdvance();
  const groupsActive = typeof groupsIsActive === 'function' && groupsIsActive();
  playBtn.disabled = (phase === 'game-over' || phase === 'cycle-over') ||
    (onlineActive && (!onlineHostCanAdvance || autoPlayActive)) ||
    (groupsActive && (!groupsCanAdvance() || autoPlayActive));
  fastForwardBtn.disabled = onlineActive || groupsActive || !(phase === 'idle' || phase === 'round-over' || phase === 'cleared');
  if (typeof updateUndoButton === 'function') updateUndoButton();
}

// Alleen voor de weergave van de lopende ronde (de spelkern weet hier niets van):
//   roundPot       alle kaarten die deze ronde in de pot kwamen, in volgorde van leggen. Bij het opruimen schuiven ze zichtbaar
//                  naar waar ze terechtkwamen (animate.js), ook de kaarten die bij een battle al in de pot lagen.
//   roundSidelined ids van spelers die bij een battle niet meededen: hun kaart ligt in de pot en blijft tot het einde van de
//                  ronde dicht (zie renderGrid).
let roundPot = [];
let roundSidelined = [];
// Wat de spelkern al heeft toegekend, maar nog niet is weggeschoven: de pot gaat bij "Bepaal winnaar" meteen naar de winnaar (of naar de
// aflegstapel), maar de kaarten liggen tot "Ruim tafel op" nog op tafel. Tot dan tonen de tellers het oude aantal, zodat de teller
// en wat je ziet niet uit elkaar lopen. players: { spelerId: aantal kaarten dat nog onderweg is }, discard: idem voor de aflegstapel.
let roundPending = { players: {}, discard: 0 };
function clearPending(){ roundPending = { players: {}, discard: 0 }; }
// Noteert wat de pot van deze ronde heeft opgeleverd (uit de gebeurtenis van de spelkern).
function notePending(ev){
  clearPending();
  if (ev.type === 'win'){
    if (ev.shared && ev.shared.length > 0) ev.shared.forEach(x => { roundPending.players[x.player.id] = (roundPending.players[x.player.id] || 0) + x.count; });
    else if (ev.toWinner > 0) roundPending.players[ev.winner.id] = ev.toWinner;
  } else if (ev.type === 'void' && ev.toWinner > 0){
    const first = engineActivePlayers(game)[0];
    if (first) roundPending.players[first.id] = ev.toWinner;
  }
  roundPending.discard = ev.discarded || 0;
}

function clearBoard(){
  const plan = typeof animPlanClear === 'function' ? animPlanClear(roundPot) : [];
  roundPot = [];
  roundSidelined = [];
  clearPending(); // de kaarten schuiven nu weg: de tellers tonen vanaf nu het nieuwe aantal
  game.pot = [];
  displayPot = 0;
  game.players.forEach(p => { p.faceCard = null; });
  renderGrid(true);
  setDispatch('Tafel opgeruimd. Klaar voor de volgende ronde.');
  setPhase('cleared');
  if (typeof animRunClear === 'function') animRunClear(plan); // de kaarten van de pot schuiven naar wie ze kreeg, of naar de aflegstapel
}

function startRound(){
  if (typeof undoPush === 'function') undoPush(); // de stand aan het begin van de ronde, voor "stap terug"
  engineStartRound(game);
  clearPending();
  roundPot = game.pot.slice();
  roundSidelined = [];
  displayPot = game.pot.length;
  renderGrid(false);
  setDispatch('Bekijk de kaarten en bepaal de winnaar.');
  setPhase('revealed');
}

function layBattleCards(){
  // De kaarten waarmee de spelers in de battle gelijk eindigden, schuiven naar de pot; daarna liggen hun nieuwe kaarten er.
  const toPot = typeof animCapture === 'function' ? animCapture(p => game.contenders.includes(p.id)) : [];
  // De kaarten die nu gelegd worden komen ook in de pot (ook als de spelkern de pot in dezelfde stap al toekent).
  for (const id of game.contenders){
    const p = enginePlayerById(game, id);
    if (p.deck.length) roundPot.push(p.deck[0]);
  }
  const ev = engineLayBattleCards(game);
  if (ev.type === 'battle-revealed'){
    if (ev.leftover){ // iedereen in de battle ligt eruit: de overige spelers doen weer mee met hun open kaart
      const back = ev.leftover.map(p => p.id);
      roundSidelined = roundSidelined.filter(id => !back.includes(id));
    }
    renderGrid(false);
    setDispatch(ev.leftover
      ? 'Niemand in de battle heeft nog een kaart: ze liggen eruit. ' + formatNamesNL(ev.leftover.map(p => p.name)) +
        (ev.leftover.length > 1 ? ' dingen' : ' dingt') + ' met de open kaart mee naar de pot. Bepaal de winnaar.'
      : 'Bekijk de battle-kaarten en bepaal de winnaar.', true);
    if (ev.leftover) showStamp('ALLE BATTLERS UIT', ['Niemand in de battle heeft nog een kaart.', formatNamesNL(ev.leftover.map(p => p.name)) + (ev.leftover.length > 1 ? ' dingen' : ' dingt') + ' met de open kaart mee naar de pot.']);
    setPhase('battle-revealed');
    if (typeof animFlyToPot === 'function') animFlyToPot(toPot);
    return;
  }
  showRoundResult(ev);
  if (typeof animFlyToPot === 'function') animFlyToPot(toPot);
}

function compareAndResolve(){
  const ev = engineResolve(game);
  if (ev.type === 'battle'){
    if (typeof statsRecordBattle === 'function') statsRecordBattle(ev.level); // STATS HOOK
    displayPot = game.pot.length;
    const names = formatNamesNL(ev.contenders.map(p => p.name));
    const rule = ev.ruleId ? RULES.find(r => r.id === ev.ruleId) : null;
    if (ev.overruled && ev.overruled.length > 0 && rule && rule.overruledMessage){
      setDispatch(rule.overruledMessage(formatNamesNL(ev.overruled.map(p => p.name))) + ' BATTLE tussen ' + names + '! Klik om battle-kaarten te leggen.', true);
    } else {
      setDispatch('BATTLE tussen ' + names + '! Klik om battle-kaarten te leggen.', true);
    }
    showStamp(ev.level > 1 ? 'NIEUWE BATTLE' : 'BATTLE', [names + ' battlen',
      ev.overruled && ev.overruled.length > 0 && rule && rule.overruledMessage ? rule.overruledMessage(formatNamesNL(ev.overruled.map(p => p.name))) : '']);
    // Wie niet meedoet aan de battle: die kaart ligt vanaf nu in de pot.
    const toPot = typeof animCapture === 'function' ? animCapture(p => !ev.contenders.includes(p) && !roundSidelined.includes(p.id)) : [];
    for (const p of game.players) if (!p.out && p.faceCard && !ev.contenders.includes(p) && !roundSidelined.includes(p.id)) roundSidelined.push(p.id);
    setPhase('battle-pending');
    renderGrid(false);
    if (typeof animFlyToPot === 'function') animFlyToPot(toPot);
    return;
  }
  showRoundResult(ev);
}

// De ronde is beslist: toon de winnaar (of, zeldzaam, dat niemand de pot kon winnen).
// "Speler 2 geeft 1 kaart aan Speler 3." (leeg als er niets is overgedragen).
function transferNote(list){
  if (!list || list.length === 0) return '';
  return list.map(t => t.from.name + ' geeft ' + t.count + (t.count === 1 ? ' kaart' : ' kaarten') + ' aan ' + t.to.name + '.').join(' ');
}

// Wat regels met kaarten tussen spelers deden (overdrachten en spelers die weer meedoen), voor de tekst van het spel.
function playerNotes(ev){
  return [transferNote(ev.transfers), revivedNote(ev.revived)].filter(Boolean).join(' ');
}

// "Speler 3 doet weer mee." (leeg als er niemand terug is).
function revivedNote(list){
  if (!list || list.length === 0) return '';
  return formatNamesNL(list.map(p => p.name)) + (list.length > 1 ? ' doen' : ' doet') + ' weer mee.';
}

function showRoundResult(ev){
  displayPot = ev.potSize;
  if (ev.type !== 'win'){
    const text = [ev.discarded > 0 ? ev.discarded + ' kaarten gaan naar de aflegstapel.' : '', playerNotes(ev)].filter(Boolean).join(' ');
    if (text) setDispatch(text);
    const endNotes = finalizeRoundOver(ev);
    showStamp('GEEN WINNAAR', [ev.discarded > 0 ? ev.discarded + ' kaarten gaan naar de aflegstapel.' : 'Niemand wint de pot.', ...endNotes]);
    renderGrid(false);
    if (typeof animFlyTransfers === 'function') animFlyTransfers(roundEndTransfers);
    return;
  }
  const w = ev.winner;
  // Welke regel een gelijkspel besliste. Alleen een regel die op de volgorde van de symbolen kiest, krijgt de tekst over het symbool.
  const tieRule = ev.tieBroken ? RULES.find(r => r.id === ev.tieBroken.ruleId) : null;
  const tieWin = tieRule && tieRule.logic && tieRule.logic.then ? tieRule.logic.then.win : null;
  const tieBySuit = !!tieWin && (tieWin.highest === 'suitOrder' || tieWin.lowest === 'suitOrder') && !('of' in tieWin);
  // Winnen er meer spelers samen (een regel die de pot deelt), dan staan zij in ev.shared.
  const sharedWinners = ev.shared && ev.shared.length > 0 ? ev.shared : null;
  const sharedText = sharedWinners
    ? formatNamesNL(sharedWinners.map(x => x.player.name)) + ' winnen samen: ' +
      sharedWinners.map(x => x.player.name + ' krijgt ' + x.count + (x.count === 1 ? ' kaart' : ' kaarten')).join(', ') + '.'
    : null;
  // Zonder afgelegde kaarten zijn de teksten gelijk aan voorheen.
  const outcome = sharedText ? sharedText : ev.discarded === 0 ? null
    : ev.toWinner === 0 ? w.name + ' wint, maar alle ' + ev.potSize + ' kaarten gaan naar de aflegstapel.'
    : w.name + ' verovert ' + ev.toWinner + ' van de ' + ev.potSize + ' kaarten. De rest (' + ev.discarded + ') gaat naar de aflegstapel.';
  // Het stempel: wat er gebeurde (stampText) en in gewone taal wat het betekent (de zin van het spel zelf).
  let stampText, stampLine;
  if (ev.how === 'last-standing'){
    stampText = 'LAATSTE OVER';
    stampLine = outcome || w.name + ' is de laatste in de battle en wint ' + displayPot + ' kaarten!';
  } else {
    stampText = sharedWinners ? 'SAMEN GEWONNEN' : ev.tieBroken ? (tieBySuit ? 'SYMBOOL BESLIST' : 'GELIJKSPEL BESLIST') : ev.how === 'battle' ? 'BATTLE GEWONNEN' : 'OVERWINNING';
    stampLine = outcome || w.name + ' verovert ' + displayPot + ' kaarten!';
  }
  if (!sharedWinners && ev.toWinner === 0 && ev.discarded > 0) stampText = 'POT AFGELEGD'; // de winnaar krijgt niets
  setDispatch(stampLine);
  if (ev.tieBroken){ // een regel besliste het gelijkspel (meestal het symbool), er is geen battle
    const how = tieBySuit ? ' wint op symbool (' + ev.tieBroken.suit + '). ' : ' wint het gelijkspel door de regel "' + (tieRule ? tieRule.title : ev.tieBroken.ruleId) + '". ';
    document.getElementById('dispatch').textContent = w.name + how + document.getElementById('dispatch').textContent;
  }
  const more = playerNotes(ev);
  if (more) document.getElementById('dispatch').textContent += ' ' + more;
  const endNotes = finalizeRoundOver(ev);
  showStamp(stampText, [ev.tieBroken ? w.name + (tieBySuit ? ' wint op symbool (' + ev.tieBroken.suit + ').' : ' wint het gelijkspel door de regel "' + (tieRule ? tieRule.title : ev.tieBroken.ruleId) + '".') : '', stampLine, ...(more ? [more] : []), ...endNotes]);
  const winnerIds = sharedWinners ? sharedWinners.map(x => x.player.id) : [w.id];
  if (typeof statsRecordRoundWin === 'function') statsRecordRoundWin(winnerIds.length > 1 ? winnerIds : w.id); // STATS HOOK
  renderGrid(false, game.players.map(p => winnerIds.includes(p.id)));
  if (typeof animFlyTransfers === 'function') animFlyTransfers(roundEndTransfers);
}

// Overdrachten van de haken aan het einde van de ronde (bijv. Revival), om na het tekenen te laten zien.
let roundEndTransfers = [];

function finalizeRoundOver(ev){
  const end = engineEndRound(game);
  roundEndTransfers = end.transfers || [];
  // Berichten over wat regels aan het einde van de ronde deden (zonder zulke regels verandert er niets).
  const notes = [end.discarded > 0 ? end.discarded + ' kaarten gaan naar de aflegstapel.' : '', playerNotes(end)].filter(Boolean);
  if (notes.length) document.getElementById('dispatch').textContent += ' ' + notes.join(' ');
  if (end.gameOver){
    clearPending(); // het spel is voorbij: er wordt niet meer opgeruimd, dus de tellers tonen de eindstand
    endGame(end.winner, end.jointWinners);
    setPhase('game-over');
    return notes;
  }
  if (checkLiveCycle()){
    clearPending();
    endCycleDetected();
    setPhase('cycle-over');
    return notes;
  }
  if (ev) notePending(ev);
  setPhase('round-over');
  return notes; // voor het stempel: wat regels aan het einde van de ronde deden
}

// Zet een banner onder de titel. De tekst gaat als gewone tekst in de pagina (nooit als HTML), zodat een naam met HTML erin
// niets kan uitvoeren.
function showEndBanner(title, sub, extraClass){
  const banner = document.getElementById('endBanner');
  banner.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'end-banner' + (extraClass ? ' ' + extraClass : '');
  box.appendChild(document.createTextNode(title));
  box.appendChild(document.createElement('br'));
  const small = document.createElement('span');
  small.className = 'end-banner-sub';
  small.textContent = sub;
  box.appendChild(small);
  banner.appendChild(box);
}

// winner: de laatste speler met kaarten, of null als niemand meer kaarten heeft. jointWinners: de spelers die dan samen
// winnen omdat ze in dezelfde ronde afvielen (zie engineJointWinners); zij kiezen samen één regel.
function endGame(winner, jointWinners){
  if (typeof groupsRememberWinners === 'function') groupsRememberWinners(winner ? [winner.id] : (jointWinners && jointWinners.length > 1 ? jointWinners.map(p => p.id) : []));
  if (winner){
    showEndBanner('★ ' + winner.name.toUpperCase() + ' WINT HET SPEL ★', 'Alle andere spelers hebben geen kaarten meer.');
    if (typeof onlineSetWinnerIds === 'function') onlineSetWinnerIds([winner.id]);
    showWinnerRuleChoice(winner, [winner.id]); // de winnaar zet één regel om voor het volgende spel (winner-rule.js)
  } else if (jointWinners && jointWinners.length > 1){
    const names = formatNamesNL(jointWinners.map(p => p.name));
    showEndBanner('★ ' + names.toUpperCase() + ' WINNEN SAMEN ★', 'Zij vielen in dezelfde ronde af: niemand heeft nog kaarten.');
    const ids = jointWinners.map(p => p.id);
    if (typeof onlineSetWinnerIds === 'function') onlineSetWinnerIds(ids);
    showWinnerRuleChoice({ name: names, joint: true }, ids);
  } else showEndBanner('★ GELIJKSPEL ★', 'Niemand heeft nog kaarten.');
}

function endCycleDetected(){
  showEndBanner('⚠ DIT SPEL EINDIGT NIET ⚠', 'Deze stand kwam al eerder voor, dus het spel zou eeuwig doorgaan. Niemand wint.', 'end-banner-warning');
  if (typeof stopAutoPlay === 'function' && autoPlayActive) stopAutoPlay();
}

function advance(){
  if (typeof onlineCanAdvance === 'function' && !onlineCanAdvance()) return;
  if (typeof groupsCanAdvance === 'function' && !groupsCanAdvance()) return;
  clearStamps(); // het stempel van de vorige stap blijft tot de volgende klik
  if (phase === 'idle') startRound();
  else if (phase === 'revealed') compareAndResolve();
  else if (phase === 'battle-pending') layBattleCards();
  else if (phase === 'battle-revealed') compareAndResolve();
  else if (phase === 'round-over') clearBoard();
  else if (phase === 'cleared') startRound();
  if (typeof onlineAfterAdvance === 'function') onlineAfterAdvance();
  if (typeof groupsAfterAdvance === 'function') groupsAfterAdvance();
}

playBtn.addEventListener('click', advance);
