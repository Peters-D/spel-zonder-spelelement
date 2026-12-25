// Spelen in een vaste groep (de gegevenslaag in supabase/gegevenslaag.sql) met de stappenteller per speler (js/steps.js).
// EERSTE VERSIE, alleen zichtbaar met #groepen achter het adres. Het online spelen met een host (js/online.js) blijft zoals het was;
// dit bestand leent alleen de verbinding en de aanmelding daarvan (onlineClient, onlineSignIn, onlineName, onlineReadRules).
//
// Hoe het werkt
//   - Elke speler heeft een eigen teller (game_players.steps). Een klik op de spelknop speelt één advance() op dit apparaat en meldt de
//     nieuwe stand aan de server (confirm_step). De tafel staat op de laagste teller van alle spelers in het spel (stepsTable).
//   - Andere apparaten spelen het spel zelf na vanaf de seed, tot de tafelstap (of tot hun eigen teller als die hoger is).
//   - Een klik werkt meteen op dit apparaat; de bevestigingen gaan op de achtergrond één voor één naar de server, op volgorde
//     (groupsAfterAdvance). Mislukt er een, dan worden de volgende niet meer verstuurd en blokkeert het apparaat tot "Opnieuw synchroniseren".
//   - Onder de tafel staat op wie er wordt gewacht (groupsWaitText).
//   - Wie al een stap voor de tafel uit is, wacht op de anderen (stepsCanConfirm). Die regel zit alleen hier, niet in de database.
//   - Is het spel afgelopen en heeft de hele tafel de laatste stap bevestigd, dan meldt dit apparaat de uitslag met finish_game
//     (winnaar(s), rondes, battles). De eerste melding telt; de andere apparaten krijgen "already" terug. Bij een gelijkspel (niemand wint) wordt niets gemeld.
// Nog niet gedaan: de winnaar een regel laten omzetten (choose_rule), een volgend spel, vertrekken uit een spel.

let groupsGroupId = null;
let groupsMeId = null;        // mijn lid-id in de groep
let groupsSnap = null;        // laatste stand uit de database: { game, players, names }
let groupsStarted = false;    // staat het spel van groupsStartedGame op dit apparaat op het bord?
let groupsStartedGame = null;
let groupsLocalStep = 0;      // hoeveel advance()-stappen dit apparaat heeft gespeeld
let groupsApplying = false;
let groupsRun = 0;            // gaat omhoog als het spel opnieuw op het bord komt: bevestigingen van daarvoor tellen dan niet meer
let groupsFailed = false;
let groupsSeq = 0;
let groupsLastWrite = null;
let groupsChannel = null;
let groupsWinnerIds = [];     // speler-ids (= stoelnummers) van de winnaar(s) van dit spel, door endGame in game.js doorgegeven
let groupsFinishedGame = null; // het spel waarvan de uitslag is gemeld (of dat al is afgelopen)
let groupsLastFinish = null;

const groupsPanel = document.getElementById('groupsPanel');
const groupsStatus = document.getElementById('groupsStatus');
const groupsRoster = document.getElementById('groupsRoster');
const groupsCodeLine = document.getElementById('groupsCodeLine');
const groupsRetryBtn = document.getElementById('groupsRetryBtn');
// Hetzelfde nog eens in het spelscherm: het groepspaneel staat op het startscherm en is tijdens het spel niet te zien.
const groupsBar = document.getElementById('groupsBar');
const groupsBarStatus = document.getElementById('groupsBarStatus');
const groupsBarRetryBtn = document.getElementById('groupsBarRetryBtn');
if (groupsPanel && typeof location !== 'undefined' && /(^|[#&])groepen\b/.test(location.hash)) groupsPanel.classList.remove('hidden');

// barText: een andere tekst voor het spelscherm (standaard dezelfde).
function groupsSetStatus(text, isError, barText){
  groupsStatus.textContent = text || '';
  groupsStatus.classList.toggle('is-error', !!isError);
  const bar = (barText === undefined ? text : barText) || '';
  if (groupsBarStatus.textContent !== bar) groupsBarStatus.textContent = bar; // alleen bij een verandering, anders leest een schermlezer hem steeds voor
  groupsBarStatus.classList.toggle('is-error', !!isError);
}

// Is er een groepsspel op het bord? De rest van het spel (game.js, undo.js) kijkt hiernaar.
function groupsIsActive(){
  return groupsStarted;
}

function groupsClient(){
  return onlineClient();
}

async function groupsRpc(name, args){
  const { data, error } = await groupsClient().rpc(name, args);
  if (error) throw error;
  return data;
}

// ---- lezen en controleren ----

function groupsValidPlayers(rows){
  if (!Array.isArray(rows) || rows.length > 8) throw new Error('De spelerslijst van het spel is ongeldig.');
  const seats = new Set(), ids = new Set();
  const players = rows.map(row => {
    if (!row || typeof row.member_id !== 'string' || !stepsValid(row.steps) ||
        (row.seat !== null && (!Number.isInteger(row.seat) || row.seat < 0 || row.seat > 7)))
      throw new Error('Een speler in het spel bevat ongeldige gegevens.');
    if (ids.has(row.member_id) || (row.seat !== null && seats.has(row.seat))) throw new Error('Een speler of stoel staat dubbel in het spel.');
    ids.add(row.member_id);
    if (row.seat !== null) seats.add(row.seat);
    return { member_id: row.member_id, seat: row.seat, steps: row.steps };
  }).sort((a, b) => (a.seat === null ? 9 : a.seat) - (b.seat === null ? 9 : b.seat)); // de database geeft geen vaste volgorde
  return players;
}

async function groupsRefresh(){
  if (!groupsGroupId) return;
  const seq = ++groupsSeq;
  const client = groupsClient();
  const [members, games] = await Promise.all([
    client.from('group_members').select('id,name,user_id,is_owner').eq('group_id', groupsGroupId),
    client.from('games').select('*').eq('group_id', groupsGroupId).order('number', { ascending: false }).limit(1)
  ]);
  if (members.error) throw members.error;
  if (games.error) throw games.error;
  const game = games.data && games.data[0] || null;
  let players = [], change = null;
  if (game){
    const rows = await client.from('game_players').select('member_id,seat,steps').eq('game_id', game.id);
    if (rows.error) throw rows.error;
    players = groupsValidPlayers(rows.data);
    const changes = game.status === 'finished' ? await client.from('rule_changes').select('rule_id,turned_on,member_id').eq('game_id', game.id) : { data: [], error: null }; // een keuze kan pas na het einde
    if (changes.error) throw changes.error;
    change = (changes.data || []).find(c => c && typeof c.rule_id === 'string' && typeof c.turned_on === 'boolean' && RULES.some(r => r.id === c.rule_id)) || null;
  }
  if (seq !== groupsSeq) return; // er is intussen een nieuwere stand opgehaald
  const names = {};
  for (const m of members.data || []) names[m.id] = String(m.name);
  groupsApply({ game, players, names, change });
}

function groupsSubscribe(){
  const client = groupsClient();
  if (groupsChannel && client.removeChannel) client.removeChannel(groupsChannel);
  const refresh = () => groupsRefresh().catch(error => groupsSetStatus(error.message || String(error), true));
  groupsChannel = client.channel('groups-' + groupsGroupId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: 'group_id=eq.' + groupsGroupId }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_players' }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: 'group_id=eq.' + groupsGroupId }, refresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rule_changes', filter: 'group_id=eq.' + groupsGroupId }, refresh)
    .subscribe();
}

// ---- de stand toepassen ----

function groupsCounters(snap){
  const counters = {};
  for (const p of snap.players) counters[p.member_id] = p.steps;
  return counters;
}

function groupsMembers(snap){
  return snap.players.map(p => p.member_id);
}

// De stoel van deze speler in het spel op het bord, of -1 (geen groepsspel, of je kijkt alleen mee). Zie renderGrid in render.js.
function groupsMySeat(){
  const me = groupsStarted && groupsSnap && groupsSnap.players.find(p => p.member_id === groupsMeId);
  return me && me.seat !== null ? me.seat : -1;
}

// De tellers zoals dit apparaat ze ziet: wat hier al is gespeeld telt mee, ook als de server het nog niet heeft bevestigd.
// Niet gebruiken om de uitslag te melden: die mag pas als de server alles heeft (groupsMaybeFinish).
function groupsLiveCounters(snap){
  const counters = groupsCounters(snap);
  if (groupsStarted && snap.game && snap.game.id === groupsStartedGame && groupsMeId in counters)
    counters[groupsMeId] = Math.max(counters[groupsMeId], groupsLocalStep);
  return counters;
}

// Op wie wacht de tafel? Eén korte zin voor in het spelscherm.
function groupsWaitText(snap){
  const counters = groupsLiveCounters(snap), members = groupsMembers(snap);
  const over = phase === 'game-over' || phase === 'cycle-over';
  // Na de laatste stap hoeft alleen wie daar nog niet is iets te doen.
  const waiting = over ? members.filter(id => counters[id] < groupsLocalStep) : stepsWaitingFor(counters, members);
  if (!waiting.length) return phase === 'cycle-over' ? 'Dit spel eindigt niet. Het blijft open staan.' : 'De uitslag wordt opgeslagen…';
  const others = snap.players.filter(p => p.member_id !== groupsMeId && waiting.includes(p.member_id)).map(p => snap.names[p.member_id] || '?');
  if (!waiting.includes(groupsMeId)) return 'Wacht op ' + formatNamesNL(others) + '.';
  return others.length ? 'Jij bent aan de beurt. ' + formatNamesNL(others) + ' ook nog.' : 'De tafel wacht op jou.';
}

function groupsApply(snap){
  groupsSnap = snap;
  // Ook een afgesloten spel wordt nagespeeld (terugkijken); melden doet groupsMaybeFinish alleen bij een spel dat nog loopt.
  if (snap.game && (snap.game.status === 'playing' || snap.game.status === 'finished')){
    if (!groupsStarted || groupsStartedGame !== snap.game.id) groupsBeginGame(snap);
    groupsCatchUp();
    groupsLastFinish = groupsMaybeFinish();
  }
  groupsRender();
}

function groupsBeginGame(snap){
  const game0 = snap.game;
  const ordered = snap.players.filter(p => p.seat !== null).sort((a, b) => a.seat - b.seat);
  if (ordered.length < 2 || ordered.length > 8 || ordered.length !== snap.players.length || ordered.some((p, i) => p.seat !== i))
    throw new Error('De stoelen van dit spel kloppen niet.');
  const names = ordered.map(p => snap.names[p.member_id]);
  if (names.some(n => typeof n !== 'string' || !n.trim())) throw new Error('Een speler in dit spel heeft geen naam.');
  if (typeof game0.seed !== 'string' || !game0.seed) throw new Error('Dit spel heeft geen seed.');
  const rules = onlineReadRules(game0.settings && game0.settings.rules || {}, []);
  numPlayers = names.length;
  typedNames.splice(0, typedNames.length, ...names);
  renderNameInputs();
  namesList.querySelectorAll('input').forEach((input, i) => { input.value = names[i]; });
  for (const rule of RULES){
    if (ruleChoiceInputs[rule.id]) ruleChoiceInputs[rule.id].checked = !!rules[rule.id];
  }
  document.getElementById('seedInput').value = game0.seed;
  game = dealGame(names, rules, game0.seed);
  groupsLocalStep = 0;
  groupsRun++;
  groupsFailed = false;
  groupsWinnerIds = [];
  groupsFinishedGame = null;
  groupsStarted = true;
  groupsStartedGame = game0.id;
  launchGame();
}

// Speelt het spel na tot de tafelstap, of tot de eigen teller als die hoger is. Nooit terug: een apparaat dat voor loopt, blijft staan.
function groupsCatchUp(){
  const snap = groupsSnap;
  const counters = groupsCounters(snap), members = groupsMembers(snap);
  const own = members.includes(groupsMeId) ? counters[groupsMeId] : 0;
  const target = Math.max(stepsTable(counters, members), own);
  if (target <= groupsLocalStep) return;
  groupsApplying = true;
  onlineReplaying = target - groupsLocalStep > 1; // geen animaties als er meer stappen worden ingehaald (zie animate.js)
  try {
    groupsLocalStep = stepsReplay(groupsLocalStep, target, () => {
      if (phase === 'game-over' || phase === 'cycle-over') return false;
      advance();
    });
  } finally {
    groupsApplying = false;
    onlineReplaying = false;
  }
}

// ---- de spelknop ----

// Een klik mag als dit apparaat bevestigen mag volgens de tafel. Zonder groepsspel verandert er niets.
function groupsCanAdvance(){
  if (!groupsStarted) return true;
  if (groupsApplying) return true;
  if (groupsFailed || !groupsSnap) return false;
  if (groupsSnap.game && groupsSnap.game.status !== 'playing') return false; // een afgesloten spel is om terug te kijken: confirm_step weigert hier
  return stepsCanConfirm(groupsLiveCounters(groupsSnap), groupsMeId, groupsMembers(groupsSnap));
}

function groupsAfterAdvance(){
  if (!groupsStarted || groupsApplying) return;
  groupsLocalStep++;
  const step = groupsLocalStep, gameId = groupsStartedGame, turn = groupsRun;
  groupsRender();
  // In de rij achter de vorige bevestiging: de server neemt alleen precies de volgende stap aan.
  groupsLastWrite = Promise.resolve(groupsLastWrite).then(async () => {
    if (turn !== groupsRun) return;
    try {
      if (groupsFailed) return; // een eerdere bevestiging mislukte: deze zou ook worden geweigerd
      await groupsRpc('confirm_step', { p_game: gameId, p_step: step });
      if (turn === groupsRun && groupsSnap) for (const p of groupsSnap.players) if (p.member_id === groupsMeId) p.steps = Math.max(p.steps, step);
    } catch (error){
      if (turn !== groupsRun) return;
      groupsFailed = true; // dit apparaat is verder dan de server: opnieuw synchroniseren zet het terug
      if (typeof autoPlayActive !== 'undefined' && autoPlayActive) stopAutoPlay();
      groupsSetStatus((error && error.message || String(error)) + ' Druk op "Opnieuw synchroniseren".', true);
    } finally {
      if (turn === groupsRun) groupsRender();
    }
    if (turn === groupsRun) groupsLastFinish = groupsMaybeFinish();
  });
}

// endGame (game.js) geeft door wie het spel won: één speler, of meer spelers samen. Leeg bij een gelijkspel.
function groupsRememberWinners(ids){
  groupsWinnerIds = Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
}

// Is het spel afgelopen, dan melden we de uitslag, één keer per spel. Een gelijkspel (niemand wint) wordt niet gemeld: finish_game
// eist minstens één winnaar. Mislukt het melden, dan blokkeert het apparaat en brengt "Opnieuw synchroniseren" het terug.
async function groupsMaybeFinish(){
  const snap = groupsSnap;
  if (!groupsStarted || !snap || !snap.game || snap.game.status !== 'playing' || groupsFinishedGame === groupsStartedGame) return;
  if (phase !== 'game-over') return; // zonder winnaars (gelijkspel) melden we een lege lijst: dat vraagt gegevenslaag-gelijkspel.sql
  if (!snap.players.some(p => p.member_id === groupsMeId)) return;
  // Pas melden als de hele tafel de laatste stap heeft bevestigd. Eerder kan niet: zodra het spel is afgesloten, weigert confirm_step
  // ("niet bezig") en kunnen spelers die nog een stap te gaan hebben het einde nooit bevestigen.
  if (stepsTable(groupsCounters(snap), groupsMembers(snap)) < groupsLocalStep) return;
  const bySeat = snap.players.filter(p => p.seat !== null).sort((a, b) => a.seat - b.seat);
  const winners = groupsWinnerIds.map(id => bySeat[id] && bySeat[id].member_id);
  if (winners.some(w => !w)) return;
  groupsFinishedGame = groupsStartedGame;
  try {
    await groupsRpc('finish_game', { p_game: groupsStartedGame, p_winners: winners, p_shared: winners.length > 1, p_rounds: statsRoundCount, p_battles: statsTotalBattles });
    await groupsRefresh();
  } catch (error){
    groupsFinishedGame = null;
    if (winners.length === 0 && /minstens één winnaar/.test(error && error.message || '')){
      // De database kent het gelijkspel nog niet (gegevenslaag-gelijkspel.sql is niet toegepast): het spel blijft open, maar het apparaat blokkeert niet.
      groupsFinishedGame = groupsStartedGame;
      groupsSetStatus('Dit spel eindigde zonder winnaar. De database kan een spel zonder winnaar nog niet afsluiten; het blijft open staan.', true);
      return;
    }
    groupsFailed = true;
    groupsSetStatus((error && error.message || String(error)) + ' De uitslag is niet opgeslagen. Druk op "Opnieuw synchroniseren".', true);
    groupsRender();
  }
}

// Begint dit spel opnieuw vanaf de seed en haalt in tot de stand van de server.
async function groupsResync(){
  groupsRun++; // wat nog in de rij staat, wordt niet meer verstuurd
  await groupsLastWrite; // een bevestiging die al onderweg is, eerst laten aankomen: dan klopt de stand die we ophalen
  const started = groupsStarted, startedGame = groupsStartedGame;
  groupsStarted = false;
  groupsStartedGame = null;
  groupsFailed = false;
  groupsSetStatus('');
  try { await groupsRefresh(); }
  catch (error){ // bijvoorbeeld geen internet: het apparaat hoort nog bij dit spel en blijft geblokkeerd, met de knop om het nog eens te proberen
    if (!groupsStarted){ groupsStarted = started; groupsStartedGame = startedGame; }
    groupsFailed = groupsStarted;
    groupsRender();
    throw error;
  }
}

// ---- weergave ----

function groupsRender(){
  const snap = groupsSnap;
  groupsRoster.textContent = '';
  groupsCodeLine.classList.toggle('hidden', !groupsCodeLine.textContent);
  groupsRetryBtn.classList.toggle('hidden', !groupsFailed);
  groupsBarRetryBtn.classList.toggle('hidden', !groupsFailed);
  groupsBar.classList.toggle('hidden', !groupsStarted);
  if (snap && snap.game){
    const counters = groupsLiveCounters(snap), members = groupsMembers(snap);
    const table = stepsTable(counters, members);
    const waiting = new Set(snap.game.status === 'playing' ? stepsWaitingFor(counters, members) : []);
    for (const p of snap.players.slice().sort((a, b) => (a.seat === null ? 9 : a.seat) - (b.seat === null ? 9 : b.seat))){
      const li = document.createElement('li');
      const mark = snap.game.status === 'playing' && waiting.has(p.member_id) ? ' · de tafel wacht op deze speler' : '';
      li.textContent = (snap.names[p.member_id] || '?') + (p.member_id === groupsMeId ? ' (jij)' : '') + ' · stap ' + counters[p.member_id] + mark;
      groupsRoster.appendChild(li);
    }
    if (!groupsFailed){
      if (snap.game.status === 'lobby') groupsSetStatus('Spel ' + snap.game.number + ' wacht op spelers (' + snap.players.length + ').');
      else if (snap.game.status === 'playing'){
        // Is de uitslag al gemeld, dan blijft staan wat groupsMaybeFinish daarover zei.
        if (groupsFinishedGame !== groupsStartedGame) groupsSetStatus('Spel ' + snap.game.number + ': tafel op stap ' + table + ', dit apparaat op stap ' + groupsLocalStep + '.', false, groupsWaitText(snap));
      }
      else {
        const rule = snap.change && RULES.find(r => r.id === snap.change.rule_id);
        const by = rule && snap.names[snap.change.member_id];
        groupsSetStatus('Spel ' + snap.game.number + ' is afgelopen.' + (rule ? ' ' + rule.title + ' staat in het volgende spel ' + (snap.change.turned_on ? 'aan' : 'uit') + (by ? ', gekozen door ' + by : '') + '.' : ''));
      }
    }
  }
  if (groupsStarted && typeof setPhase === 'function') setPhase(phase); // laat de knoppen opnieuw bepalen wat mag (zoals online.js)
}

// ---- de knoppen ----

async function groupsEnter(promise){
  try {
    await onlineSignIn();
    const result = await promise();
    groupsGroupId = result.group_id;
    groupsMeId = result.member_id;
    if (result.code) groupsCodeLine.textContent = 'Groepscode: ' + result.code;
    groupsStarted = false;
    groupsStartedGame = null;
    groupsSubscribe();
    await groupsRefresh();
  } catch (error){
    groupsSetStatus(error && error.message || String(error), true);
  }
}

async function groupsAction(fn){
  try {
    await fn();
    await groupsRefresh();
  } catch (error){
    groupsSetStatus(error && error.message || String(error), true);
  }
}

const groupsEl = id => document.getElementById(id);
groupsEl('groupsCreateBtn').addEventListener('click', () => groupsEnter(async () => {
  const groupName = groupsEl('groupsGroupName').value.trim();
  return groupsRpc('create_group', { p_name: groupName, p_my_name: onlineName(groupsEl('groupsName').value) });
}));
groupsEl('groupsJoinBtn').addEventListener('click', () => groupsEnter(async () => {
  const claim = groupsEl('groupsClaim').value.trim();
  return groupsRpc('join_group', { p_code: groupsEl('groupsCode').value.trim(), p_my_name: onlineName(groupsEl('groupsName').value), p_claim: claim || null });
}));
// Mag dit lid de winnaarsregel kiezen? Alleen een winnaar: de stoel van dit lid staat tussen de winnaars (de database controleert het nog eens).
function groupsCanChooseWinnerRule(winnerIds){
  const me = groupsSnap && groupsSnap.players.find(p => p.member_id === groupsMeId);
  return !!me && me.seat !== null && (winnerIds || []).includes(me.seat);
}

// De winnaar heeft een regel gekozen. De database neemt de keuze pas aan als het spel is afgesloten; dat gebeurt na de laatste stap van de
// hele tafel. Daarom wachten we daar even op, in plaats van de keuze te laten vervallen. Geeft true als de keuze is opgeslagen.
let groupsChoiceWaitMs = 1000;
async function groupsWinnerRuleChosen(ruleId, on){
  try {
    for (let tries = 0; tries < 30; tries++){
      await groupsLastFinish;
      await groupsRefresh();
      if (groupsSnap && groupsSnap.game && groupsSnap.game.status === 'finished') break;
      groupsSetStatus('Wachten tot het spel is afgesloten voor de regelkeuze…');
      if (groupsChoiceWaitMs) await new Promise(resolve => setTimeout(resolve, groupsChoiceWaitMs));
    }
    if (!groupsSnap || !groupsSnap.game || groupsSnap.game.status !== 'finished') throw new Error('Het spel is nog niet afgesloten, dus de regelkeuze is niet opgeslagen.');
    await groupsRpc('choose_rule', { p_game: groupsSnap.game.id, p_rule_id: ruleId, p_on: on });
    await groupsRefresh();
    return true;
  } catch (error){
    groupsSetStatus((error && error.message || String(error)) + ' De regelkeuze is niet opgeslagen.', true);
    return false;
  }
}

// Een nieuw spel in de groep: pas als het vorige is afgesloten (de uitslag staat dan in de database) en er niet al een nieuw spel wacht.
function groupsNewGame(){
  const game = groupsSnap && groupsSnap.game;
  if (game && game.status === 'lobby') return Promise.reject(new Error('Er wacht al een nieuw spel. Doe daaraan mee.'));
  if (game && game.status === 'playing') return Promise.reject(new Error('Het huidige spel is nog bezig. De uitslag moet eerst zijn opgeslagen.'));
  return groupsRpc('create_game', { p_group: groupsGroupId });
}

// Het spel verlaten kan alleen zolang het nog niet is gestart (leave_game weigert anders). Is het daarna leeg, dan verdwijnt het.
function groupsLeaveGame(){
  const game = groupsSnap && groupsSnap.game;
  if (!game) return Promise.reject(new Error('Er is nog geen spel in deze groep.'));
  if (game.status !== 'lobby') return Promise.reject(new Error('Een gestart spel kun je niet verlaten.'));
  return groupsRpc('leave_game', { p_game: game.id });
}

// "Volgend spel" na het einde van een groepsspel (winner-rule.js): maakt het volgende spel in de lobby van de groep.
function groupsNextGame(){
  return groupsAction(groupsNewGame);
}

groupsEl('groupsNewGameBtn').addEventListener('click', () => groupsAction(groupsNewGame));
groupsEl('groupsLeaveGameBtn').addEventListener('click', () => groupsAction(groupsLeaveGame));
groupsEl('groupsJoinGameBtn').addEventListener('click', () => groupsAction(() => {
  if (!groupsSnap || !groupsSnap.game) throw new Error('Er is nog geen spel in deze groep.');
  return groupsRpc('join_game', { p_game: groupsSnap.game.id });
}));
groupsEl('groupsStartGameBtn').addEventListener('click', () => groupsAction(() => {
  if (!groupsSnap || !groupsSnap.game) throw new Error('Er is nog geen spel in deze groep.');
  return groupsRpc('start_game', { p_game: groupsSnap.game.id, p_engine_version: 1 });
}));
for (const btn of [groupsRetryBtn, groupsBarRetryBtn]) btn.addEventListener('click', () => { groupsResync().catch(error => groupsSetStatus(error.message || String(error), true)); });
