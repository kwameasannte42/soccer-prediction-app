// Keeps the last bookmaker odds seen before each kickoff. open-matchday only publishes odds
// for upcoming matches, so they are gone once a match is played unless they are saved.
const { parseCsv } = require('./csv');

const COLUMNS = ['league', 'match_id', 'date', 'time', 'home', 'away',
  'kickoff_utc', 'home_odds', 'draw_odds', 'away_odds', 'n_books', 'update_utc'];

const quote = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const keyOf = (r) => `${r.league}|${r.match_id}`;

function parseArchive(text) {
  return new Map(parseCsv(text || '').map((r) => [keyOf(r), r]));
}

// Adds one league's published odds. Newer prices replace older ones, but only prices from
// before kickoff count: anything later would know something about the match.
function addOdds(archive, league, rows) {
  for (const raw of rows) {
    const r = Object.fromEntries(COLUMNS.map((c) => [c, c === 'league' ? league : raw[c] ?? '']));
    const seen = Date.parse(r.update_utc);
    const complete = r.match_id && [r.home_odds, r.draw_odds, r.away_odds].every((o) => Number(o) > 1);
    if (!complete || !(seen < Date.parse(r.kickoff_utc))) continue;
    const old = archive.get(keyOf(r));
    if (!old || Date.parse(old.update_utc) < seen) archive.set(keyOf(r), r);
  }
}

function formatArchive(archive) {
  const rows = [...archive.values()].sort(
    (a, b) => a.kickoff_utc.localeCompare(b.kickoff_utc) || keyOf(a).localeCompare(keyOf(b))
  );
  return [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => quote(r[c])).join(','))].join('\n') + '\n';
}

module.exports = { parseArchive, addOdds, formatArchive };
