// Het archief van een groep: ranglijst, jaaroverzicht, export (CSV) en een back-up (JSON). Alleen zichtbaar samen met het groepspaneel
// (#groepen). Het rekenwerk (punten, rangschikken, jaar, CSV, back-up) zit in losse functies zonder scherm; de rest haalt de gegevens
// op en zet tekst op de pagina (alleen als tekst, nooit als HTML). De punten bepaalt deze client: 2 voor een winst, 1 voor een gedeelde.

const ARCHIVE_POINTS_WIN = 2;
const ARCHIVE_POINTS_SHARED = 1;

function archivePoints(row){
  return (row.wins || 0) * ARCHIVE_POINTS_WIN + (row.shared_wins || 0) * ARCHIVE_POINTS_SHARED;
}

// rows: [{ name, played, wins, shared_wins }]. Meer punten eerst, dan meer winsten, dan op naam; gelijke stand geeft dezelfde plaats.
function archiveRanking(rows){
  const list = rows.map(r => ({ name: String(r.name), played: r.played || 0, wins: r.wins || 0, shared_wins: r.shared_wins || 0, points: archivePoints(r) }));
  list.sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  let place = 0;
  list.forEach((r, i) => {
    const prev = list[i - 1];
    if (!prev || prev.points !== r.points || prev.wins !== r.wins) place = i + 1;
    r.place = place;
  });
  return list;
}

// games: [{ finished_at, status, players: [{ name, outcome }] }]. Alleen afgesloten spellen uit dat jaar (UTC) tellen mee.
function archiveYear(games, year){
  const byName = new Map();
  let count = 0;
  for (const g of games){
    if (g.status !== 'finished' || typeof g.finished_at !== 'string' || new Date(g.finished_at).getUTCFullYear() !== year) continue;
    count++;
    for (const p of g.players){
      const row = byName.get(p.name) || { name: p.name, played: 0, wins: 0, shared_wins: 0 };
      row.played++;
      if (p.outcome === 'win') row.wins++;
      if (p.outcome === 'shared') row.shared_wins++;
      byName.set(p.name, row);
    }
  }
  return { year, games: count, ranking: archiveRanking([...byName.values()]) };
}

// Een cel die met = + - @ begint, kan in een spreadsheet als formule worden uitgevoerd: zet er een apostrof voor.
function archiveCsvCell(value){
  let text = String(value === null || value === undefined ? '' : value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[";,\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function archiveCsv(ranking){
  const lines = [['Plaats', 'Naam', 'Gespeeld', 'Gewonnen', 'Gedeeld gewonnen', 'Punten']];
  for (const r of ranking) lines.push([r.place, r.name, r.played, r.wins, r.shared_wins, r.points]);
  return lines.map(l => l.map(archiveCsvCell).join(',')).join('\r\n') + '\r\n';
}

// De back-up bevat alles wat een groepslid zelf mag lezen: leden (alleen naam en eigenaar), spellen met uitslag, het regellogboek.
function archiveBackup(data, now){
  return JSON.stringify({
    version: 1,
    exported_at: (now || new Date()).toISOString(),
    group: data.group,
    members: data.members.map(m => ({ id: m.id, name: m.name, is_owner: !!m.is_owner })),
    games: data.games,
    rule_changes: data.rule_changes
  }, null, 2);
}

async function archiveLoad(client, groupId){
  const read = async q => { const { data, error } = await q; if (error) throw error; return data || []; };
  const [group, members, games, changes] = await Promise.all([
    read(client.from('groups').select('id,name,rules').eq('id', groupId)),
    read(client.from('group_members').select('id,name,is_owner').eq('group_id', groupId)),
    read(client.from('games').select('id,number,status,seed,settings,rounds,battles,shared,created_at,finished_at').eq('group_id', groupId)),
    read(client.from('rule_changes').select('game_id,member_id,rule_id,turned_on,created_at').eq('group_id', groupId))
  ]);
  const ids = games.map(g => g.id);
  const players = ids.length ? await read(client.from('game_players').select('game_id,member_id,seat,steps,outcome').in('game_id', ids)) : [];
  const names = {};
  for (const m of members) names[m.id] = String(m.name);
  return {
    group: group[0] || null,
    members,
    games: games.sort((a, b) => a.number - b.number).map(g => Object.assign({}, g, {
      players: players.filter(p => p.game_id === g.id).map(p => ({ name: names[p.member_id] || '?', seat: p.seat, steps: p.steps, outcome: p.outcome }))
    })),
    rule_changes: changes.map(c => Object.assign({}, c, { name: names[c.member_id] || '?' }))
  };
}

// ---- het scherm ----

const archivePanel = document.getElementById('archivePanel');
const archiveStatus = document.getElementById('archiveStatus');
const archiveList = document.getElementById('archiveList');
if (archivePanel && typeof location !== 'undefined' && /(^|[#&])groepen\b/.test(location.hash)) archivePanel.classList.remove('hidden');
let archiveData = null;

function archiveSetStatus(text, isError){
  archiveStatus.textContent = text || '';
  archiveStatus.classList.toggle('is-error', !!isError);
}

function archiveShow(ranking, title){
  archiveList.textContent = '';
  archiveSetStatus(title);
  for (const r of ranking){
    const li = document.createElement('li');
    li.textContent = r.place + '. ' + r.name + ' · ' + r.points + ' punten · ' + r.wins + ' gewonnen, ' + r.shared_wins + ' gedeeld, ' + r.played + ' gespeeld';
    archiveList.appendChild(li);
  }
}

async function archiveFetch(){
  if (!groupsGroupId) throw new Error('Open eerst een groep.');
  archiveData = await archiveLoad(groupsClient(), groupsGroupId);
  return archiveData;
}

// Alle afgesloten spellen samen. De totaalranglijst rekent uit dezelfde spellen als het jaaroverzicht, zodat beide kloppen.
function archiveAll(data){
  const years = data.games.filter(g => g.status === 'finished' && g.finished_at).map(g => new Date(g.finished_at).getUTCFullYear());
  const min = years.length ? Math.min(...years) : 0, max = years.length ? Math.max(...years) : -1;
  const all = { games: 0, ranking: [] };
  const merged = new Map();
  for (let y = min; y <= max; y++){
    const part = archiveYear(data.games, y);
    all.games += part.games;
    for (const r of part.ranking){
      const m = merged.get(r.name) || { name: r.name, played: 0, wins: 0, shared_wins: 0 };
      m.played += r.played; m.wins += r.wins; m.shared_wins += r.shared_wins;
      merged.set(r.name, m);
    }
  }
  all.ranking = archiveRanking([...merged.values()]);
  return all;
}

function archiveDownload(filename, mime, text){
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function archiveRun(fn){
  try { await fn(); } catch (error){ archiveSetStatus(error && error.message || String(error), true); }
}

if (archivePanel){
  const on = (id, fn) => document.getElementById(id).addEventListener('click', () => archiveRun(fn));
  on('archiveRankingBtn', async () => { const a = archiveAll(await archiveFetch()); archiveShow(a.ranking, 'Ranglijst over ' + a.games + ' afgesloten spellen.'); });
  on('archiveYearBtn', async () => {
    const year = Number(document.getElementById('archiveYear').value) || new Date().getUTCFullYear();
    const y = archiveYear((await archiveFetch()).games, year);
    archiveShow(y.ranking, 'Overzicht ' + y.year + ': ' + y.games + ' afgesloten spellen.');
  });
  on('archiveCsvBtn', async () => { const a = archiveAll(await archiveFetch()); archiveDownload('ranglijst.csv', 'text/csv;charset=utf-8', archiveCsv(a.ranking)); archiveSetStatus('Ranglijst als CSV bewaard.'); });
  on('archiveBackupBtn', async () => { archiveDownload('groepsback-up.json', 'application/json', archiveBackup(await archiveFetch())); archiveSetStatus('Back-up bewaard.'); });
}
