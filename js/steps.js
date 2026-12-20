// Stappenteller per speler. Geen scherm, geen database en geen toeval: alleen rekenwerk op tellers.
//
// Het idee: elke speler schrijft alleen zijn eigen teller (hoeveel stappen hij heeft bevestigd). De tafel staat op de laagste teller van
// de spelers die nog meedoen: de tafel gaat pas een stap verder als iedereen die stap heeft bevestigd. Niemand overschrijft de teller van
// een ander, en de uitkomst hangt niet af van wie het eerst klikt. De spelstand zelf wordt niet opgeslagen: elk apparaat speelt de stappen
// zelf na vanaf de deling (seed), zoals js/engine.js dat al deterministisch doet.
//
// Wat een "stap" is, bepaalt de aanroeper (bijvoorbeeld één advance() uit js/game.js). Dit bestand weet daar niets van.
// Het is nog niet aangesloten op het online spelen (js/online.js); zie docs/multiplayer.md.

const STEPS_MAX = 100000; // de ene bron van deze grens; online.js en groups.js gebruiken stepsValid

// Is dit een geldige teller? Een geheel getal van 0 tot en met STEPS_MAX.
function stepsValid(n){
  return Number.isInteger(n) && n >= 0 && n <= STEPS_MAX;
}

// De stap waarop de tafel staat: de laagste teller van de spelers in members (lijst van speler-ids die nog meedoen).
// Een speler zonder teller telt als 0. Zonder spelers is de tafelstap 0.
function stepsTable(counters, members){
  if (!members.length) return 0;
  let low = Infinity;
  for (const id of members){
    const n = counters && stepsValid(counters[id]) ? counters[id] : 0;
    if (n < low) low = n;
  }
  return low;
}

// Mag deze speler een stap bevestigen? Alleen een speler die meedoet, en hoogstens één stap voor de tafel uit: wie al een stap verder
// is dan de tafel, wacht op de anderen. Zo kan niemand de teller opjagen of meerdere stappen in één keer zetten.
function stepsCanConfirm(counters, id, members){
  if (!members.includes(id)) return false;
  const own = counters && stepsValid(counters[id]) ? counters[id] : 0;
  return own < STEPS_MAX && own <= stepsTable(counters, members);
}

// Bevestigt één stap voor deze speler. Geeft nieuwe tellers terug (de oude blijven ongewijzigd), of null als het niet mag.
function stepsConfirm(counters, id, members){
  if (!stepsCanConfirm(counters, id, members)) return null;
  const next = Object.assign({}, counters);
  next[id] = (stepsValid(next[id]) ? next[id] : 0) + 1;
  return next;
}

// Wie moet de tafel nog bevestigen om verder te gaan? De spelers die op de laagste teller staan.
// Staan alle tellers gelijk, dan zijn dat alle spelers: iedereen moet dan de volgende stap nog bevestigen.
function stepsWaitingFor(counters, members){
  const low = stepsTable(counters, members);
  return members.filter(id => (counters && stepsValid(counters[id]) ? counters[id] : 0) === low);
}

// Speelt stappen na tot de tafel op stap target staat. stepFn() voert één stap uit en geeft false terug als het spel niet verder kan
// (bijvoorbeeld voorbij het einde). Begint bij stap from. Geeft het stapnummer terug waarop het uitkwam.
function stepsReplay(from, target, stepFn){
  let at = from;
  while (at < target){
    if (stepFn() === false) break;
    at++;
  }
  return at;
}
