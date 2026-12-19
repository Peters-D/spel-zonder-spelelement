// Online spelen is een synchronisatielaag rond de bestaande spelstappen. De host schrijft de
// gezaghebbende stap naar rooms; andere apparaten voeren dezelfde advance()-stappen zelf uit.
let onlineRoom = null;
let onlineUser = null;
let onlineClientInstance = null;
let onlineChannel = null;
let onlinePlayers = [];
let onlineLocalStep = 0;
let onlineApplyingRemote = false;
let onlineReplaying = false;
let onlineWritePending = false;
let onlineWriteFailed = false;
let onlineStarted = false;
let onlineWinnerIds = [];
let onlineGeneration = -1;
let onlineWinnerChoiceMade = false;
let onlineWinnerChoicePending = false;
let onlineLeaving = false;
const ONLINE_ROOM_KEY = 'spelzonderspelelement.online-room';
const ONLINE_CODE_PATTERN = /^[A-Z0-9]{5}$/;
const ONLINE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const onlineStatus = document.getElementById('onlineStatus');
const onlineCodeDisplay = document.getElementById('onlineRoomCode');
const onlineRoster = document.getElementById('onlineRoster');
const onlineCreateBtn = document.getElementById('onlineCreateBtn');
const onlineJoinBtn = document.getElementById('onlineJoinBtn');
const onlineLeaveBtn = document.getElementById('onlineLeaveBtn');
const onlineLeaveGameBtn = document.getElementById('onlineLeaveGameBtn');
const onlineRetryBtn = document.getElementById('onlineRetryBtn');

function onlineSetStatus(text, isError){
  onlineStatus.textContent = text || '';
  onlineStatus.classList.toggle('is-error', !!isError);
}

function onlineIsActive(){
  return !!onlineRoom;
}

function onlineIsHost(){
  return !!onlineRoom && !!onlineUser && onlineRoom.host === onlineUser.id;
}

function onlineShowError(error){
  const message = error && error.message ? error.message : String(error);
  if ((error && error.code === '42501') || /permission denied for table (rooms|room_players)/i.test(message)){
    onlineSetStatus(message + ' Voer supabase/online-grants.sql uit in de Supabase SQL Editor; de RLS-policies blijven daarbij actief.', true);
    return;
  }
  onlineSetStatus(message, true);
}

function onlineClient(){
  if (onlineClientInstance) return onlineClientInstance;
  const library = typeof window !== 'undefined' && window.supabase;
  if (!library || typeof library.createClient !== 'function') throw new Error('Supabase kon niet worden geladen. Controleer je internetverbinding en laad de pagina opnieuw.');
  onlineClientInstance = library.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  return onlineClientInstance;
}

async function onlineSignIn(){
  const client = onlineClient();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  let user = sessionData.session && sessionData.session.user;
  if (!user){
    const { data, error } = await client.auth.signInAnonymously();
    if (error) throw error;
    user = data.user;
  }
  if (!user || typeof user.id !== 'string' || !ONLINE_UUID_PATTERN.test(user.id)) throw new Error('Anoniem aanmelden is niet gelukt.');
  onlineUser = user;
  return user;
}

function onlineName(input){
  if (typeof input !== 'string') throw new Error('Vul een naam als tekst in.');
  const name = input.trim();
  if (!name || name.length > 14) throw new Error('Een naam moet 1 tot 14 tekens lang zijn.');
  return name;
}

function onlineValidRoom(row){
  return !!row && typeof row === 'object' && !Array.isArray(row) &&
    typeof row.code === 'string' && ONLINE_CODE_PATTERN.test(row.code) &&
    typeof row.host === 'string' && ONLINE_UUID_PATTERN.test(row.host) &&
    ['lobby', 'playing', 'finished'].includes(row.phase) &&
    Number.isInteger(row.step) && row.step >= 0 && row.step <= 100000 &&
    typeof row.created_at === 'string' && !Number.isNaN(Date.parse(row.created_at)) &&
    !!row.settings && typeof row.settings === 'object' && !Array.isArray(row.settings);
}

function onlineValidPlayers(rows, code){
  if (!Array.isArray(rows) || rows.length > 8) throw new Error('De spelerslijst uit de kamer is ongeldig.');
  const seen = new Set();
  return rows.map(row => {
    if (!row || typeof row !== 'object' || row.room !== code ||
        typeof row.user_id !== 'string' || !ONLINE_UUID_PATTERN.test(row.user_id) ||
        typeof row.name !== 'string' || !row.name.trim() || row.name.length > 14 ||
        !Number.isInteger(row.seat) || row.seat < 0 || row.seat > 7 ||
        typeof row.joined_at !== 'string' || Number.isNaN(Date.parse(row.joined_at)))
      throw new Error('Een speler in de kamer bevat ongeldige gegevens.');
    if (seen.has(row.user_id)) throw new Error('Een speler staat dubbel in de kamer.');
    seen.add(row.user_id);
    return { room: row.room, user_id: row.user_id, name: row.name.trim(), seat: row.seat, joined_at: row.joined_at };
  }).sort((a, b) => a.seat - b.seat || a.joined_at.localeCompare(b.joined_at) || a.user_id.localeCompare(b.user_id));
}

function onlineReadRules(input, extraIds){
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('De actieve regels uit de kamer zijn ongeldig.');
  const known = new Set(RULES.map(rule => rule.id));
  (extraIds || []).forEach(id => known.add(id));
  for (const id of Object.keys(input)) if (id !== 'suitOrder' && !known.has(id)) throw new Error('Onbekende spelregel in de kamer: ' + id);
  const rules = Object.assign({}, DEFAULT_RULES);
  for (const rule of RULES){
    if (rule.id in input){
      if (typeof input[rule.id] !== 'boolean') throw new Error('Ongeldige instelling voor de regel ' + rule.id + '.');
      rules[rule.id] = input[rule.id];
    }
  }
  for (const id of extraIds || []){
    if (id in input){
      if (typeof input[id] !== 'boolean') throw new Error('Ongeldige instelling voor de regel ' + id + '.');
      rules[id] = input[id];
    }
  }
  if (input.suitOrder !== undefined){
    if (!Array.isArray(input.suitOrder) || input.suitOrder.length !== 4 ||
        input.suitOrder.some(suit => !DEFAULT_SUIT_ORDER.includes(suit)) ||
        new Set(input.suitOrder).size !== 4) throw new Error('De symboolvolgorde uit de kamer is ongeldig.');
    rules.suitOrder = input.suitOrder.slice();
  }
  return rules;
}

function onlineReadWinnerRules(input, extraIds){
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('De regelkeuze van de winnaar is ongeldig.');
  const out = Object.create(null);
  for (const [id, choice] of Object.entries(input)){
    if (!RULES.some(rule => rule.id === id) && !(extraIds || []).includes(id) || !choice || typeof choice !== 'object' ||
        typeof choice.on !== 'boolean' || typeof choice.by !== 'string' || !choice.by.trim() || choice.by.length > 140 ||
        Object.keys(choice).some(key => key !== 'on' && key !== 'by'))
      throw new Error('Een regelkeuze van de winnaar bevat ongeldige gegevens.');
    out[id] = { on: choice.on, by: choice.by.trim() };
  }
  return out;
}

function onlineReadWinnerChoice(input, extraIds){
  if (input === undefined || input === null) return null;
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      typeof input.ruleId !== 'string' ||
      (!RULES.some(rule => rule.id === input.ruleId) && !(extraIds || []).includes(input.ruleId)) ||
      typeof input.on !== 'boolean' || typeof input.by !== 'string' || !input.by.trim() ||
      input.by.length > 140 || !Number.isInteger(input.generation) || input.generation < 0 ||
      Object.keys(input).some(key => !['ruleId', 'on', 'by', 'generation'].includes(key)))
    throw new Error('De opgeslagen winnaarregelkeuze is ongeldig.');
  return { ruleId: input.ruleId, on: input.on, by: input.by.trim(), generation: input.generation };
}

function onlineReadSettings(input){
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('De kamerinstellingen zijn ongeldig.');
  const allowed = new Set(['names', 'rules', 'ownRules', 'seed', 'winnerRules', 'winnerChoice', 'generation']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw new Error('Onbekende kamerinstelling: ' + key);
  if (!Array.isArray(input.names) || input.names.length < 2 || input.names.length > 8)
    throw new Error('De kamer moet 2 tot 8 spelers bevatten.');
  const names = input.names.map(name => onlineName(name));
  if (typeof input.seed !== 'string' || !input.seed.trim() || input.seed.length > 128)
    throw new Error('De seed van de kamer is ongeldig.');
  if (!Array.isArray(input.ownRules) || input.ownRules.length > 20) throw new Error('De eigen regels uit de kamer zijn ongeldig.');
  const ownRules = input.ownRules.map(text => {
    if (typeof text !== 'string') throw new Error('Een eigen regel uit de kamer is geen tekst.');
    const parsed = parseCustomRule(text);
    if (!parsed.def) throw new Error('Ongeldige eigen regel in de kamer: ' + parsed.errors.join(' '));
    return parsed.def;
  });
  const ids = new Set();
  ownRules.forEach(def => {
    if (ids.has(def.id)) throw new Error('Een eigen regel komt dubbel voor in de kamer.');
    ids.add(def.id);
  });
  const generation = input.generation === undefined ? 0 : input.generation;
  if (!Number.isInteger(generation) || generation < 0 || generation > 1000000) throw new Error('Het spelnummer van de kamer is ongeldig.');
  const winnerChoice = onlineReadWinnerChoice(input.winnerChoice, ownRules.map(def => def.id));
  if (winnerChoice && winnerChoice.generation !== generation) throw new Error('De regelkeuze hoort bij een ander spel.');
  return {
    names,
    rules: onlineReadRules(input.rules, ownRules.map(def => def.id)),
    ownRules,
    seed: input.seed,
    winnerRules: onlineReadWinnerRules(input.winnerRules, ownRules.map(def => def.id)),
    winnerChoice,
    generation
  };
}

function onlineRoomSettings(){
  const names = onlinePlayers.map(player => onlineName(player.name));
  const rules = Object.assign({}, DEFAULT_RULES);
  const savedWinnerRules = currentWinnerRules();
  for (const id of Object.keys(savedWinnerRules)) if (!RULES.some(rule => rule.id === id)) delete savedWinnerRules[id];
  for (const rule of RULES) rules[rule.id] = !!document.getElementById(rule.id + 'Input').checked;
  rules.suitOrder = readSuitOrder();
  return {
    names,
    rules,
    ownRules: RULES.filter(rule => rule.custom).map(rule => JSON.stringify({
      id: rule.id, title: rule.title, short: rule.short, description: rule.description,
      priority: rule.priority, logic: rule.logic, examples: rule.examples
    })),
    seed: document.getElementById('seedInput').value.trim() || onlineRandomSeed(),
    winnerRules: savedWinnerRules,
    winnerChoice: null
  };
}

function onlineRandomSeed(){
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function onlineRandomCode(){
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(5);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}

function onlineSetSavedCode(code){
  try {
    if (code) localStorage.setItem(ONLINE_ROOM_KEY, code);
    else localStorage.removeItem(ONLINE_ROOM_KEY);
  } catch (error){
    onlineSetStatus('Kamer is actief, maar de code kon niet op dit apparaat worden bewaard.', true);
  }
}

function onlineRender(){
  onlineCodeDisplay.classList.toggle('hidden', !onlineRoom);
  onlineCodeDisplay.textContent = onlineRoom ? 'Kamercode: ' + onlineRoom.code : '';
  onlineRetryBtn.classList.toggle('hidden', !onlineWriteFailed);
  onlineLeaveBtn.classList.toggle('hidden', !onlineRoom);
  onlineLeaveGameBtn.classList.toggle('hidden', !onlineRoom);
  onlineCreateBtn.disabled = !!onlineRoom;
  onlineJoinBtn.disabled = !!onlineRoom;
  onlineRoster.textContent = '';
  for (const player of onlinePlayers){
    const item = document.createElement('li');
    item.textContent = player.name + (onlineRoom && player.user_id === onlineRoom.host ? ' (host)' : '');
    onlineRoster.appendChild(item);
  }
  const active = !!onlineRoom;
  const canConfigure = active && onlineIsHost() && onlineRoom.phase === 'lobby';
  const hostCanPlay = active && onlineIsHost() && onlineRoom.phase === 'playing' && phase !== 'game-over' &&
    phase !== 'cycle-over' && !onlineWritePending && !onlineWriteFailed;
  document.querySelectorAll('.count-btn, #namesList input, #seedInput, #rulesList input, .suit-picker select')
    .forEach(input => { input.disabled = active && !canConfigure; });
  document.getElementById('customRuleBtn').disabled = active && !canConfigure;
  document.getElementById('startBtn').disabled = active && !onlineIsHost();
  document.getElementById('autoPlayBtn').disabled = active && !hostCanPlay;
  if (active){
    document.getElementById('playBtn').disabled = !hostCanPlay || autoPlayActive;
    document.getElementById('fastForwardBtn').disabled = true;
    document.getElementById('undoBtn').disabled = true;
  }
}

async function onlineFetchRoom(code){
  const { data, error } = await onlineClient().from('rooms').select('*').eq('code', code).maybeSingle();
  if (error) throw error;
  if (!onlineValidRoom(data)) throw new Error('Kamer niet gevonden of ongeldig.');
  return data;
}

async function onlineFetchPlayers(code){
  const { data, error } = await onlineClient().from('room_players').select('*').eq('room', code);
  if (error) throw error;
  return onlineValidPlayers(data, code);
}

function onlineClearChannel(){
  if (onlineChannel && onlineClientInstance) onlineClientInstance.removeChannel(onlineChannel);
  onlineChannel = null;
}

async function onlineOpenRoom(code){
  onlineClearChannel();
  onlineRoom = await onlineFetchRoom(code);
  if (!onlineUser || !ONLINE_UUID_PATTERN.test(onlineUser.id)) throw new Error('Je anonieme aanmelding is verlopen.');
  onlinePlayers = await onlineFetchPlayers(code);
  if (!onlinePlayers.some(player => player.user_id === onlineUser.id)) throw new Error('Dit apparaat is geen speler in deze kamer.');
  onlineSetSavedCode(code);
  onlineRender();
  onlineChannel = onlineClient().channel('room:' + code)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: 'code=eq.' + code }, payload => {
      try {
        if (payload.new && onlineValidRoom(payload.new)) onlineReceiveRoom(payload.new);
        else if (payload.eventType === 'DELETE') onlineDisconnect('De host heeft de kamer verwijderd.');
      } catch (error){ onlineShowError(error); }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: 'room=eq.' + code }, () => {
      onlineRefreshPlayers().catch(onlineShowError);
    })
    .on('broadcast', { event: 'winner-rule' }, message => {
      if (onlineIsHost()) onlineAcceptWinnerChoice(message.payload).catch(onlineShowError);
    })
    .on('broadcast', { event: 'next-game' }, message => {
      if (onlineIsHost()) onlineAcceptNextGameRequest(message.payload).catch(onlineShowError);
    })
    .subscribe(status => {
      if (status === 'SUBSCRIBED'){
        onlineRefreshRoom().catch(onlineShowError);
        onlineRefreshPlayers().catch(onlineShowError);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED'){
        onlineSetStatus('Realtime-verbinding verbroken (' + status + '). Controleer de verbinding.', true);
      }
    });
  onlineSetStatus(onlineRoom.phase === 'playing' ? 'Verbonden. Het spel wordt bijgewerkt.' : 'Verbonden. Wachten tot de host start.');
}

async function onlineRefreshRoom(){
  if (!onlineRoom) return;
  onlineReceiveRoom(await onlineFetchRoom(onlineRoom.code));
}

async function onlineRefreshPlayers(){
  if (!onlineRoom) return;
  onlinePlayers = await onlineFetchPlayers(onlineRoom.code);
  onlineRender();
}

function onlineReceiveRoom(row){
  if (!onlineValidRoom(row)) throw new Error('De ontvangen kamerstand is ongeldig.');
  if (onlineRoom && row.code !== onlineRoom.code) throw new Error('De kamercode is onverwacht gewijzigd.');
  if (!onlinePlayers.some(player => player.user_id === row.host)) throw new Error('De host staat niet in de spelerslijst van de kamer.');
  onlineRoom = row;
  onlineRender();
  if (row.phase === 'playing'){
    const settings = onlineReadSettings(row.settings);
    if (settings.generation !== onlineGeneration){
      onlineGeneration = settings.generation;
      onlineLocalStep = 0;
      onlineStarted = false;
      onlineWinnerIds = [];
      onlineWinnerChoiceMade = false;
      onlineWinnerChoicePending = false;
      winnerChoiceDone = null;
    }
    onlineApplyWinnerRules(settings.winnerRules, settings.winnerChoice, settings.generation);
    if (!onlineStarted) onlineBeginGame(settings);
    onlineSyncToStep(row.step);
  } else if (row.phase === 'lobby'){
    onlineSetStatus('Verbonden. ' + (onlineIsHost() ? 'Wacht op spelers; de host kan het spel starten.' : 'Wachten tot de host start.'));
  }
}

function onlineApplyWinnerRules(map, choice, generation){
  winnerRules = Object.assign({}, map);
  for (const rule of RULES) if (map[rule.id]) markRuleChoice(rule.id, map[rule.id].on, map[rule.id].by);
  if (choice && choice.generation === generation){
    const rule = RULES.find(item => item.id === choice.ruleId);
    if (rule){
      winnerChoiceDone = rule.title + ' staat in het volgende spel ' + (choice.on ? 'aan' : 'uit') + ', gekozen door ' + choice.by + '.';
      onlineWinnerChoiceMade = true;
    }
  }
}

function onlineBeginGame(settings){
  if (settings.names.length !== onlinePlayers.length || onlinePlayers.length < 2 || onlinePlayers.length > 8)
    throw new Error('De spelerslijst en spelinstellingen komen niet overeen.');
  for (const def of settings.ownRules) addCustomRule(def);
  if (settings.ownRules.length) refreshRuleOptions();
  onlineApplyWinnerRules(settings.winnerRules, settings.winnerChoice, settings.generation);
  numPlayers = settings.names.length;
  typedNames.splice(0, typedNames.length, ...settings.names);
  renderNameInputs();
  const inputs = namesList.querySelectorAll('input');
  inputs.forEach((input, i) => { input.value = settings.names[i]; });
  for (const rule of RULES){
    if (ruleChoiceInputs[rule.id]) ruleChoiceInputs[rule.id].checked = !!settings.rules[rule.id];
  }
  if (settings.rules.suitOrder && suitSelects.length === 4){
    suitSelects.forEach((select, i) => { select.value = settings.rules.suitOrder[i]; select.dataset.prev = select.value; });
    colorSuitSelects();
  }
  document.getElementById('seedInput').value = settings.seed;
  game = dealGame(settings.names, settings.rules, settings.seed);
  onlineLocalStep = 0;
  onlineStarted = true;
  launchGame();
  onlineApplyWinnerRules(settings.winnerRules, settings.winnerChoice, settings.generation);
  onlineSetStatus('Online spel gestart. De host bepaalt het tempo.');
}

function onlineSyncToStep(target){
  if (!onlineStarted || !Number.isInteger(target) || target < onlineLocalStep) return;
  if (target === onlineLocalStep) return;
  onlineApplyingRemote = true;
  // Keep the normal animation for an on-time step; skip it when replaying missed steps.
  onlineReplaying = target - onlineLocalStep > 1;
  try {
    while (onlineLocalStep < target && phase !== 'game-over' && phase !== 'cycle-over') advance();
  } finally {
    onlineApplyingRemote = false;
    onlineReplaying = false;
  }
  if (onlineLocalStep !== target) throw new Error('Het apparaat kon stap ' + target + ' niet inhalen; de spelstand is gestopt bij stap ' + onlineLocalStep + '.');
  onlineSetStatus('Verbonden. Stap ' + onlineLocalStep + '.');
}

function onlineCanAdvance(){
  if (!onlineRoom) return true;
  return onlineRoom.phase === 'playing' && (onlineApplyingRemote || (onlineIsHost() && !onlineWritePending && !onlineWriteFailed));
}

function onlineAfterAdvance(){
  if (!onlineRoom || onlineRoom.phase !== 'playing') return;
  onlineLocalStep++;
  if (onlineApplyingRemote || !onlineIsHost()) return;
  onlineWritePending = true;
  onlineRender();
  onlineClient().from('rooms').update({ step: onlineLocalStep }).eq('code', onlineRoom.code)
    .select('step').single()
    .then(({ data, error }) => {
      if (error) throw error;
      if (!data || data.step !== onlineLocalStep) throw new Error('De server heeft het stapnummer niet bevestigd.');
      onlineRoom.step = data.step;
      onlineWriteFailed = false;
      onlineSetStatus('Verbonden. Stap ' + onlineLocalStep + '.');
    })
    .catch(error => {
      onlineWriteFailed = true;
      if (typeof autoPlayActive !== 'undefined' && autoPlayActive) stopAutoPlay();
      onlineShowError(error);
    })
    .finally(() => {
      onlineWritePending = false;
      onlineRender();
    });
}

function onlineSetWinnerIds(ids){
  onlineWinnerIds = Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
}

function onlineCanChooseWinnerRule(ids){
  if (!onlineRoom) return true;
  const index = onlinePlayers.findIndex(item => item.user_id === onlineUser.id);
  return index >= 0 && ids.includes(index);
}

async function onlineWinnerRuleChosen(ruleId, on, by){
  if (!onlineRoom) return;
  try {
    if (!onlineCanChooseWinnerRule(onlineWinnerIds)) throw new Error('Alleen een winnaar kan deze regelkeuze doorgeven.');
    if (typeof by !== 'string' || !by.trim() || by.length > 140) throw new Error('De naam bij de regelkeuze is ongeldig.');
    const choice = { ruleId, on, by: by.trim(), winnerIds: onlineWinnerIds.slice(), userId: onlineUser.id };
    if (onlineIsHost()) await onlineAcceptWinnerChoice(choice);
    else {
      const { error } = await onlineChannel.send({ type: 'broadcast', event: 'winner-rule', payload: choice });
      if (error) throw error;
      onlineSetStatus('Regelkeuze verstuurd naar de host.');
    }
  } catch (error){ onlineShowError(error); }
}

function onlineIsCurrentWinnerSet(ids){
  return phase === 'game-over' && ids.length === onlineWinnerIds.length &&
    ids.every((id, i) => id === onlineWinnerIds[i]);
}

async function onlineAcceptWinnerChoice(choice){
  if (!onlineIsHost() || !choice || typeof choice !== 'object' ||
      typeof choice.ruleId !== 'string' || !RULES.some(rule => rule.id === choice.ruleId) ||
      typeof choice.on !== 'boolean' || typeof choice.by !== 'string' || choice.by.length > 140 ||
      !choice.by.trim() ||
      !Array.isArray(choice.winnerIds) || choice.winnerIds.length < 1 ||
      choice.winnerIds.some(id => !Number.isInteger(id) || id < 0 || id >= onlinePlayers.length) ||
      typeof choice.userId !== 'string' || !onlineIsCurrentWinnerSet(choice.winnerIds) ||
      choice.on !== !game.rules[choice.ruleId] || onlineWinnerChoiceMade || onlineWinnerChoicePending)
    throw new Error('De ontvangen regelkeuze van de winnaar is ongeldig.');
  const playerIndex = onlinePlayers.findIndex(item => item.user_id === choice.userId);
  if (playerIndex < 0 || !choice.winnerIds.includes(playerIndex)) throw new Error('De regelkeuze kwam niet van een winnaar in deze kamer.');
  const settings = onlineReadSettings(onlineRoom.settings);
  settings.winnerRules[choice.ruleId] = { on: choice.on, by: choice.by.trim() };
  const winnerChoice = { ruleId: choice.ruleId, on: choice.on, by: choice.by.trim(), generation: onlineGeneration };
  onlineWinnerChoicePending = true;
  try {
    const { data, error } = await onlineClient().from('rooms')
      .update({ settings: Object.assign({}, onlineRoom.settings, { winnerRules: settings.winnerRules, winnerChoice }) })
      .eq('code', onlineRoom.code).select('*').single();
    if (error) throw error;
    if (!onlineValidRoom(data)) throw new Error('De server bevestigde de regelkeuze niet.');
    onlineWinnerChoiceMade = true;
    onlineReceiveRoom(data);
    onlineSetStatus('De winnaar heeft de regelkeuze opgeslagen.');
  } finally {
    onlineWinnerChoicePending = false;
  }
}

async function onlineStartGame(){
  if (!onlineRoom) return;
  if (!onlineIsHost()){
    onlineSetStatus('Alleen de host kan het spel starten.', true);
    return;
  }
  if (onlinePlayers.length < 2 || onlinePlayers.length > 8){
    onlineSetStatus('Er zijn 2 tot 8 spelers nodig om te starten.', true);
    return;
  }
  try {
    const settings = onlineReadSettings(Object.assign(onlineRoomSettings(), { generation: onlineGeneration + 1, winnerChoice: null }));
    const { data, error } = await onlineClient().from('rooms')
      .update({ phase: 'playing', settings, step: 0 })
      .eq('code', onlineRoom.code).select('*').single();
    if (error) throw error;
    if (!onlineValidRoom(data)) throw new Error('De server bevestigde de start niet.');
    onlineReceiveRoom(data);
  } catch (error){ onlineShowError(error); }
}

async function onlineStartNextGame(){
  try {
    if (!onlineRoom || !onlineIsHost()){
      if (onlineRoom && onlineChannel){
        const { error } = await onlineChannel.send({
          type: 'broadcast', event: 'next-game',
          payload: { userId: onlineUser.id, winnerIds: onlineWinnerIds.slice() }
        });
        if (error) throw error;
        onlineSetStatus('De host is gevraagd het volgende spel te starten.');
      }
      return;
    }
    const seedInput = document.getElementById('seedInput');
    const firstSeed = seedInput.value.trim();
    let firstResult = null;
    for (let i = 0; i < NEXT_GAME_TRIES; i++){
      seedInput.value = firstSeed ? nextSeed(seedInput.value) : onlineRandomSeed();
      dealNewGame();
      const result = simulateOutcome(game.players, game.rules);
      if (!firstResult) firstResult = { seed: seedInput.value, result };
      if (result.outcome === 'win'){
        await onlineStartGame();
        return;
      }
    }
    seedInput.value = firstResult.seed;
    dealNewGame();
    document.getElementById('game').classList.add('hidden');
    document.getElementById('setup').classList.remove('hidden');
    showCycleWarning(firstResult.result);
  } catch (error){
    onlineShowError(error);
  }
}

async function onlineAcceptNextGameRequest(request){
  if (!onlineIsHost() || !request || typeof request !== 'object' ||
      typeof request.userId !== 'string' || !Array.isArray(request.winnerIds) ||
      request.winnerIds.length < 1 || request.winnerIds.some(id => !Number.isInteger(id) || id < 0 || id >= onlinePlayers.length))
    throw new Error('Het verzoek om een volgend spel is ongeldig.');
  if (!onlineIsCurrentWinnerSet(request.winnerIds)) throw new Error('Er is nog geen winnaar om het volgende spel aan te vragen.');
  const playerIndex = onlinePlayers.findIndex(item => item.user_id === request.userId);
  if (playerIndex < 0 || !request.winnerIds.includes(playerIndex)) throw new Error('Het verzoek kwam niet van een winnaar.');
  await onlineStartNextGame();
}

async function onlineRetryStep(){
  if (!onlineRoom || !onlineIsHost() || !onlineWriteFailed || onlineWritePending) return;
  onlineWritePending = true;
  try {
    const { data, error } = await onlineClient().from('rooms').update({ step: onlineLocalStep })
      .eq('code', onlineRoom.code).select('step').single();
    if (error) throw error;
    if (!data || data.step !== onlineLocalStep) throw new Error('De server heeft het stapnummer niet bevestigd.');
    onlineRoom.step = data.step;
    onlineWriteFailed = false;
    onlineSetStatus('Verbonden. Stap ' + onlineLocalStep + '.');
  } catch (error){ onlineShowError(error); }
  finally {
    onlineWritePending = false;
    onlineRender();
  }
}

async function onlineCreateRoom(){
  try {
    const user = await onlineSignIn();
    const name = onlineName(document.getElementById('onlineName').value);
    for (let attempt = 0; attempt < 5; attempt++){
      const code = onlineRandomCode();
      const { error } = await onlineClient().from('rooms')
        .insert({ code, host: user.id, phase: 'lobby', settings: {}, step: 0, created_at: new Date().toISOString() });
      if (error && (error.code === '23505' || /duplicate key/i.test(error.message || ''))) continue;
      if (error) throw error;
      const { error: playerError } = await onlineClient().from('room_players')
        .insert({ room: code, user_id: user.id, name, seat: 0, joined_at: new Date().toISOString() });
      if (playerError) throw playerError;
      await onlineOpenRoom(code);
      onlineSetStatus('Kamer aangemaakt. Deel de code met de andere spelers.');
      return;
    }
    throw new Error('Er kon geen unieke kamercode worden gemaakt. Probeer het opnieuw.');
  } catch (error){ onlineShowError(error); }
}

async function onlineJoinRoom(){
  try {
    const code = document.getElementById('onlineCode').value.trim().toUpperCase();
    if (!ONLINE_CODE_PATTERN.test(code)) throw new Error('De kamercode bestaat uit precies 5 letters of cijfers.');
    const name = onlineName(document.getElementById('onlineName').value);
    const user = await onlineSignIn();
    const room = await onlineFetchRoom(code);
    if (room.phase !== 'lobby') throw new Error('Dit spel is al gestart.');
    let players = await onlineFetchPlayers(code);
    if (players.some(player => player.user_id === user.id)){
      const { error } = await onlineClient().from('room_players').update({ name })
        .eq('room', code).eq('user_id', user.id);
      if (error) throw error;
    } else {
      if (players.length >= 8) throw new Error('Deze kamer zit vol (8 spelers).');
      const taken = new Set(players.map(player => player.seat));
      const seat = Array.from({ length: 8 }, (_, i) => i).find(i => !taken.has(i));
      if (seat === undefined) throw new Error('Er is geen vrije plaats meer in deze kamer.');
      const { error } = await onlineClient().from('room_players')
        .insert({ room: code, user_id: user.id, name, seat, joined_at: new Date().toISOString() });
      if (error) throw error;
    }
    await onlineOpenRoom(code);
  } catch (error){ onlineShowError(error); }
}

function onlineDisconnect(message){
  if (typeof autoPlayActive !== 'undefined' && autoPlayActive) stopAutoPlay();
  onlineClearChannel();
  onlineRoom = null;
  onlineUser = null;
  onlinePlayers = [];
  onlineStarted = false;
  onlineWritePending = false;
  onlineWriteFailed = false;
  onlineSetSavedCode('');
  onlineRender();
  if (typeof setPhase === 'function') setPhase(phase);
  onlineSetStatus(message, true);
}

async function onlineDeleteMembership(code, userId){
  const { data, error } = await onlineClient().from('room_players').delete()
    .eq('room', code).eq('user_id', userId).select('user_id').single();
  if (error) throw error;
  if (!data || data.user_id !== userId) throw new Error('De server heeft het vertrek niet bevestigd.');
}

async function onlineLeaveRoom(){
  if (!onlineRoom || !onlineUser || onlineLeaving) return;
  onlineLeaving = true;
  const room = onlineRoom;
  const user = onlineUser;
  const host = room.host === user.id;
  let successor = null;
  let hostTransferred = false;
  onlineSetStatus('Kamer verlaten…');
  try {
    if (host){
      successor = onlinePlayers.find(player => player.user_id !== user.id) || null;
      if (successor){
        const { data, error } = await onlineClient().from('rooms').update({ host: successor.user_id })
          .eq('code', room.code).eq('host', user.id).select('*').single();
        if (error) throw error;
        if (!onlineValidRoom(data) || data.host !== successor.user_id) throw new Error('De hostoverdracht is niet bevestigd.');
        hostTransferred = true;
        onlineReceiveRoom(data);
      } else {
        const { data, error } = await onlineClient().from('rooms').delete()
          .eq('code', room.code).eq('host', user.id).select('code').single();
        if (error) throw error;
        if (!data || data.code !== room.code) throw new Error('De verwijdering van de lege kamer is niet bevestigd.');
        onlineDisconnect('De kamer is verwijderd.');
        return;
      }
    }

    try {
      await onlineDeleteMembership(room.code, user.id);
    } catch (deleteError){
      const currentPlayers = await onlineFetchPlayers(room.code);
      if (!currentPlayers.some(player => player.user_id === user.id)){
        onlineDisconnect('Je hebt de kamer verlaten. Het lokale spel werkt weer normaal.');
        return;
      }
      if (hostTransferred){
        try {
          const { data, error } = await onlineClient().from('rooms').update({ host: user.id })
            .eq('code', room.code).eq('host', successor.user_id).select('*').single();
          if (error) throw error;
          if (!onlineValidRoom(data) || data.host !== user.id) throw new Error('De hostoverdracht kon niet worden teruggedraaid.');
          onlineReceiveRoom(data);
        } catch (rollbackError){
          try {
            const latestRoom = await onlineFetchRoom(room.code);
            onlineReceiveRoom(latestRoom);
            onlinePlayers = await onlineFetchPlayers(room.code);
            onlineRender();
          } catch (refreshError){
            onlineShowError(new Error(deleteError.message + ' De hostoverdracht kon niet worden teruggedraaid of opnieuw geladen: ' + refreshError.message));
            return;
          }
          onlineShowError(new Error(deleteError.message + ' De hostoverdracht kon niet worden teruggedraaid: ' + rollbackError.message));
          return;
        }
      }
      throw deleteError;
    }
    onlineDisconnect('Je hebt de kamer verlaten. Het lokale spel werkt weer normaal.');
  } catch (error){
    onlineShowError(error);
  } finally {
    onlineLeaving = false;
  }
}

onlineCreateBtn.addEventListener('click', onlineCreateRoom);
onlineJoinBtn.addEventListener('click', onlineJoinRoom);
onlineLeaveBtn.addEventListener('click', onlineLeaveRoom);
onlineLeaveGameBtn.addEventListener('click', onlineLeaveRoom);
onlineRetryBtn.addEventListener('click', onlineRetryStep);
document.getElementById('onlineCode').addEventListener('input', event => {
  event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
});

onlineRender();
try {
  const savedCode = localStorage.getItem(ONLINE_ROOM_KEY);
  if (savedCode && ONLINE_CODE_PATTERN.test(savedCode)){
    onlineSignIn().then(() => onlineOpenRoom(savedCode)).catch(error => onlineShowError(error));
  }
} catch (error){
  onlineShowError(error);
}
