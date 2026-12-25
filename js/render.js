// Weergave: tafel, spelers, stapelviewer, pot en controle op 52 kaarten.
function setDispatch(text, isWar){
  const el = document.getElementById('dispatch');
  el.className = 'dispatch' + (isWar ? ' war' : '');
  el.textContent = text;
}

// Wie zit waar aan tafel? De tafel is een cirkel (doorsnede TABLE_W) in een vlak van TABLE_W bij TABLE_H: boven en onder is er wat
// ruimte voor de naambordjes. Alle plekken zijn een deel van dat vlak, zodat ze op elk scherm kloppen. place 0 zit onderaan, daarna met
// de klok mee. Geeft de plek van het naambordje (op de rand) en van de kaart (ervoor, met de onderkant naar de speler).
// De breedte van een kaart per aantal spelers staat ook in css/style.css (--card-w).
const TABLE_W = 356, TABLE_H = 406;
const TABLE_CARD_W = { 2: 74, 3: 50, 4: 48, 5: 49, 6: 50, 7: 46, 8: 44 };
function tableSeat(place, count){
  const angle = Math.PI / 2 + 2 * Math.PI * place / count;
  const x = Math.cos(angle), y = Math.sin(angle);
  const plateX = Math.max(-138, Math.min(138, x * 166)), plateY = y * 183;
  // De kaart ligt zo ver naar buiten als kan zonder het naambordje (ongeveer 80 bij 40) te raken.
  const r = x * plateX + y * plateY - (40 * Math.abs(x) + 20 * Math.abs(y)) - 4 - TABLE_CARD_W[count] * 0.7;
  const at = (dx, dy) => ({ left: (50 + 100 * dx / TABLE_W).toFixed(2) + '%', top: (50 + 100 * dy / TABLE_H).toFixed(2) + '%' });
  return { plate: at(plateX, plateY), card: at(x * r, y * r), turn: Math.round(360 * place / count) };
}

// Zet de waarde op een open kaart. turn: hoeveel graden de kaart gedraaid ligt. De tekst staat altijd rechtop, anders is een 6 op zijn
// kop een 9. Het tweede label is alleen te zien in een thema met tekeningen op de kaarten (css/cards-bobr.css).
function fillCard(el, card, turn){
  el.dataset.card = cardKey(card);
  for (const [cls, text] of [['card-text', card.rank + card.suit], ['card-rank', card.rank]]){
    const label = document.createElement('span');
    label.className = cls;
    label.textContent = text;
    label.style.rotate = -(turn || 0) + 'deg';
    if (cls === 'card-rank') label.setAttribute('aria-hidden', 'true');
    el.appendChild(label);
  }
}

function renderGrid(faceDown, warFlags){
  if (typeof animFinishAll === 'function') animFinishAll(); // een nieuwe stap: lopende kaartanimaties springen naar hun eind
  const grid = document.getElementById('playerGrid');
  // Het rooster wordt opnieuw opgebouwd: staat de toetsenbordfocus op een naambordje, dan gaat die straks terug naar dezelfde speler.
  const focused = Array.from(grid.children).findIndex(slot => slot.children[0] === document.activeElement);
  grid.innerHTML = '';
  const count = game.players.length;
  grid.dataset.count = count;
  // Speel je in een groep, dan zit je zelf onderaan; anders de eerste speler.
  const me = typeof groupsMySeat === 'function' ? groupsMySeat() : -1;
  const inBattle = (phase === 'battle-pending' || phase === 'battle-revealed');
  game.players.forEach((p, i) => {
    const slot = document.createElement('div');
    const isTied = inBattle && !p.out && game.contenders.includes(p.id);
    slot.className = 'pslot' + (p.out ? ' eliminated' : '') + (warFlags && warFlags[i] ? ' winner-flash' : '') + (isTied ? ' tie-flash' : '') + (i === me ? ' is-me' : '');
    const seat = tableSeat((i - Math.max(me, 0) + count) % count, count);
    const plate = document.createElement('button');
    plate.type = 'button';
    plate.className = 'pplate';
    plate.title = 'Bekijk de stapel';
    plate.style.left = seat.plate.left;
    plate.style.top = seat.plate.top;
    const pname = document.createElement('span');
    pname.className = 'pname';
    pname.textContent = p.name;
    const cardEl = document.createElement('div');
    const isSidelined = inBattle && !p.out && !game.contenders.includes(p.id);
    // Na een battle: de kaart van wie niet meedeed ligt in de pot en blijft dicht tot de tafel is opgeruimd.
    const inPotOnly = !inBattle && !p.out && typeof roundSidelined !== 'undefined' && roundSidelined.includes(p.id);
    if (p.out){
      cardEl.className = 'card back';
      cardEl.style.opacity = '0.4';
    } else if (isSidelined){
      cardEl.className = 'card back';
      cardEl.style.opacity = '0.35';
    } else if (faceDown || !p.faceCard || inPotOnly){
      cardEl.className = 'card back';
    } else {
      cardEl.className = 'card flip' + (isRed(p.faceCard) ? ' red-suit' : '');
      fillCard(cardEl, p.faceCard, seat.turn);
    }
    cardEl.style.left = seat.card.left;
    cardEl.style.top = seat.card.top;
    cardEl.style.rotate = seat.turn + 'deg';
    const pcount = document.createElement('span');
    pcount.className = 'pcount';
    pcount.textContent = isSidelined ? 'in de pot' : (visibleDeck(p).length + ' kaarten');
    plate.appendChild(pname);
    plate.appendChild(pcount);
    slot.appendChild(plate);
    slot.appendChild(cardEl);
    slot.addEventListener('click', () => showDeckViewer(p));
    grid.appendChild(slot);
  });
  if (focused >= 0 && focused < count) grid.children[focused].children[0].focus({ preventScroll: true });
  updatePotPile();
  updateDiscardPile();
  updateIntegrity();
}

// Venster met een lijst kaarten, bovenste kaart eerst (stapel van een speler of de aflegstapel).
function showCardList(title, subtitle, cards, emptyText){
  document.getElementById('deckViewerTitle').textContent = title;
  document.getElementById('deckViewerSub').textContent = subtitle;
  const listEl = document.getElementById('deckViewerList');
  listEl.innerHTML = '';
  if (cards.length === 0){
    const empty = document.createElement('div');
    empty.className = 'deck-viewer-empty';
    empty.textContent = emptyText;
    listEl.appendChild(empty);
  } else {
    cards.forEach(c => {
      const cd = document.createElement('div');
      cd.className = 'deck-viewer-card' + (isRed(c) ? ' red-suit' : '');
      cd.textContent = c.rank + c.suit;
      cd.dataset.card = cardKey(c);
      listEl.appendChild(cd);
    });
  }
  document.getElementById('deckViewer').classList.add('show');
}

// Zonder de kaarten van de pot die de spelkern al heeft toegekend maar die nog op tafel liggen (zie roundPending in game.js): de
// stapels en de aflegstapel tonen dan hetzelfde als de tellers, tot "Ruim tafel op" ze laat wegschuiven.
function withoutPotCards(cards){
  if (typeof roundPot === 'undefined' || !roundPot.length) return cards;
  const onTable = new Set(roundPot.map(cardKey));
  return cards.filter(c => !onTable.has(cardKey(c)));
}
function visibleDeck(p){
  return typeof roundPending !== 'undefined' && roundPending.players[p.id] ? withoutPotCards(p.deck) : p.deck;
}
function visibleDiscard(){
  return typeof roundPending !== 'undefined' && roundPending.discard ? withoutPotCards(game.discard) : game.discard;
}

function showDeckViewer(p){
  const deck = visibleDeck(p);
  showCardList(p.name + ' — stapel (' + deck.length + ')', 'Bovenste kaart eerst', deck, 'Geen kaarten meer.');
}

// De aflegstapel ligt gesloten, maar op volgorde: hier zie je de kaarten.
function showDiscardViewer(){
  const discard = visibleDiscard();
  showCardList('Aflegstapel (' + discard.length + ')', 'Ligt gesloten, op volgorde. Bovenste kaart eerst.', discard, 'De aflegstapel is leeg.');
}

function hideDeckViewer(){
  document.getElementById('deckViewer').classList.remove('show');
}
document.getElementById('deckViewerClose').addEventListener('click', hideDeckViewer);
document.getElementById('discardPile').addEventListener('click', showDiscardViewer);
document.getElementById('deckViewer').addEventListener('click', (e) => {
  if (e.target.id === 'deckViewer') hideDeckViewer();
});

function updateIntegrity(){
  const line = document.getElementById('integrityLine');
  const totalEl = document.getElementById('totalCount');
  const statusEl = document.getElementById('integrityStatus');
  // "In het spel" zijn de stapels en de pot; afgelegde kaarten staan er apart bij. Samen moeten het er 52 zijn.
  const inGame = game.players.reduce((sum, p) => sum + p.deck.length, 0) + game.pot.length;
  const away = game.discard.length;
  totalEl.textContent = inGame;
  document.getElementById('discardNote').textContent = away > 0 ? ' (afgelegd: ' + away + ')' : '';
  if (inGame + away === 52){
    statusEl.textContent = '✓ klopt';
    line.classList.remove('mismatch');
  } else {
    statusEl.textContent = '⚠ klopt niet (verwacht 52)';
    line.classList.add('mismatch');
  }
}

// De aflegstapel is alleen zichtbaar als een actieve regel hem gebruikt of er kaarten op liggen.
function updateDiscardPile(){
  const used = game.discard.length > 0 || RULES.some(r => r.usesDiscard && game.rules[r.id]);
  document.getElementById('discardPile').classList.toggle('hidden', !used);
  document.getElementById('discardCount').textContent = visibleDiscard().length;
}

function updatePotPile(){
  const potPile = document.getElementById('potPile');
  const potCount = document.getElementById('potCount');
  potCount.textContent = displayPot;
  if (displayPot > 0){
    potPile.classList.remove('empty');
  } else {
    potPile.classList.add('empty');
  }
}

// Het stempel in het midden van het speelveld: wat er net gebeurde, met eronder in gewone taal wat het betekent (lines). Het blijft
// staan tot de volgende klik (clearStamps, aangeroepen aan het begin van elke stap), zodat je het rustig kunt lezen.
let currentStamp = null;
function showStamp(text, lines, color){
  clearStamps();
  const bf = document.getElementById('battlefield');
  const s = document.createElement('div');
  s.className = 'stamp';
  s.appendChild(document.createTextNode(text));
  for (const line of (lines || []).filter(Boolean)){
    const sub = document.createElement('div');
    sub.className = 'stamp-sub';
    sub.textContent = line;
    s.appendChild(sub);
  }
  if (color) s.style.borderColor = color, s.style.color = color;
  bf.appendChild(s);
  currentStamp = s;
  requestAnimationFrame(()=>s.classList.add('show'));
}

function clearStamps(){
  if (currentStamp && typeof currentStamp.remove === 'function') currentStamp.remove();
  currentStamp = null;
}

