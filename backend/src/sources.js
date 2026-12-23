const fs = require('fs/promises');
const path = require('path');
const { parseCsv, toNumber } = require('./csv');
const { teamId } = require('./teams');
const countries = require('./countries.json');

const MATCHDAY = 'https://raw.githubusercontent.com/oladeeayo/open-matchday/master';
const HISTORY = 'https://raw.githubusercontent.com/datasets/football-datasets/main/datasets';
// Written daily by .github/workflows/save-odds.yml.
const SAVED_ODDS = 'https://raw.githubusercontent.com/kwameasannte42/soccer-prediction-app/odds-data/odds.csv';
const CACHE_DIR = process.env.CACHE_DIR || path.join(__dirname, '..', '.cache');

const SEASON = '2627';
const FIRST_HISTORY_YEAR = 1993;
const REFRESH_MS = 6 * 60 * 60 * 1000; // open-matchday publishes once a day
const DAY_MS = 24 * 60 * 60 * 1000;

// Leagues that football-datasets covers.
const HISTORY_FOLDERS = {
  'ENG_1_premier-league': 'premier-league',
  'ESP_1_la-liga': 'la-liga',
  'GER_1_bundesliga': 'bundesliga',
  'ITA_1_serie-a': 'serie-a',
  'FRA_1_ligue-1': 'ligue-1',
};

// Limits simultaneous downloads so loading every league stays polite and small in memory.
const MAX_DOWNLOADS = 12;
let active = 0;
const waiting = [];
async function limited(task) {
  if (active >= MAX_DOWNLOADS) await new Promise((resolve) => waiting.push(resolve));
  else active += 1;
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next(); // hands this slot straight to the next task
    else active -= 1;
  }
}

// Returns the file's text, or null when the source has no such file.
// Falls back to a stale cached copy if the network fails.
async function fetchText(url, cacheName, maxAgeMs) {
  const file = path.join(CACHE_DIR, cacheName);
  const stat = await fs.stat(file).catch(() => null);
  if (stat && Date.now() - stat.mtimeMs < maxAgeMs) return fs.readFile(file, 'utf8');

  try {
    const text = await limited(async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} from ${url}`);
      return res.text();
    });
    if (text === null) return null;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    await fs.writeFile(tmp, text);
    await fs.rename(tmp, file);
    return text;
  } catch (error) {
    if (!stat) throw error;
    console.warn(`Using cached ${cacheName}: ${error.message}`);
    return fs.readFile(file, 'utf8');
  }
}

async function matchdayCsv(league, name) {
  const file = `${name}_${SEASON}.csv`;
  const text = await fetchText(`${MATCHDAY}/data/${league}/${file}`, `matchday/${league}/${file}`, REFRESH_MS);
  return text ? parseCsv(text) : [];
}

async function loadLeagues() {
  const text = await fetchText(`${MATCHDAY}/build_summary.json`, 'matchday/build_summary.json', REFRESH_MS);
  if (!text) throw new Error('open-matchday league list is missing');
  const summary = JSON.parse(text);
  return {
    updatedAt: summary.generated_utc,
    leagues: summary.leagues.map((l) => {
      const id = l.folder.replace(/^data\//, '');
      return {
        id,
        name: l.league,
        country: id.split('_')[0],
        countryName: countries[id.split('_')[0]]?.name ?? id.split('_')[0],
        flag: countries[id.split('_')[0]]?.flag ?? '',
        results: l.results,
        fixtures: l.fixtures,
        hasHistory: id in HISTORY_FOLDERS,
      };
    }),
  };
}

// Saved pre-match odds, grouped by league. Parsed once and shared, since every league needs
// it. The site works without them, so a failure only costs the bookmaker comparison.
let savedOdds = null;
function loadSavedOdds() {
  if (!savedOdds || Date.now() - savedOdds.at > REFRESH_MS) {
    const value = fetchText(SAVED_ODDS, 'odds/odds.csv', REFRESH_MS)
      .then((text) => {
        const byLeague = new Map();
        for (const r of parseCsv(text ?? '')) {
          if (!byLeague.has(r.league)) byLeague.set(r.league, []);
          byLeague.get(r.league).push(r);
        }
        return byLeague;
      })
      .catch((error) => {
        console.error('Saved odds unavailable:', error.message);
        savedOdds = null;
        return new Map();
      });
    savedOdds = { at: Date.now(), value };
  }
  return savedOdds.value;
}

function seasonCodes() {
  const codes = [];
  const lastYear = 2000 + Number(SEASON.slice(0, 2));
  for (let y = FIRST_HISTORY_YEAR; y < lastYear; y++) {
    codes.push(String(y % 100).padStart(2, '0') + String((y + 1) % 100).padStart(2, '0'));
  }
  return codes;
}

async function loadHistory(league) {
  const folder = HISTORY_FOLDERS[league];
  if (!folder) return [];
  const seasons = await Promise.all(
    seasonCodes().map(async (season) => {
      const text = await fetchText(
        `${HISTORY}/${folder}/season-${season}.csv`,
        `history/${folder}/${season}.csv`,
        30 * DAY_MS
      );
      if (!text) throw new Error(`Missing history: ${folder} ${season}`);
      return parseCsv(text).map((r) => ({
        season,
        date: r.Date,
        home: teamId(league, r.HomeTeam),
        away: teamId(league, r.AwayTeam),
        homeName: r.HomeTeam,
        awayName: r.AwayTeam,
        homeGoals: toNumber(r.FTHG),
        awayGoals: toNumber(r.FTAG),
        homeOnTarget: toNumber(r.HST),
        awayOnTarget: toNumber(r.AST),
      }));
    })
  );
  return seasons.flat();
}

// open-matchday kickoffs use a fixed UTC+1 clock.
function kickoffUtc(date, time) {
  if (!/^\d{2}:\d{2}$/.test(time || '')) return null;
  return new Date(`${date}T${time}:00+01:00`).toISOString();
}

const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const filled = (m) => Object.values(m).filter((v) => v !== null && v !== '').length;

// The same match can appear twice under two spellings or either side of midnight.
// Keeps the more complete row.
function dedupe(matches) {
  const byPair = new Map();
  for (const m of matches) {
    const key = `${m.home}|${m.away}`;
    const seen = byPair.get(key) ?? [];
    const i = seen.findIndex((s) => Math.abs(dayNumber(s.date) - dayNumber(m.date)) <= 1);
    if (i === -1) seen.push(m);
    else if (filled(m) > filled(seen[i])) seen[i] = m;
    byPair.set(key, seen);
  }
  return [...byPair.values()].flat().sort((a, b) => a.date.localeCompare(b.date));
}

// Finds clubs listed under two names. A club cannot play the same opponent twice on one
// day, so two rows that agree on date, one side and score must agree on the other side too.
// Returns a map from the rarer id to the more common one.
function findDuplicateTeams(matches) {
  const merged = new Map();
  const resolve = (id) => (merged.has(id) ? resolve(merged.get(id)) : id);
  const count = new Map();
  const met = new Set();
  for (const m of matches) {
    for (const t of [m.home, m.away]) count.set(t, (count.get(t) ?? 0) + 1);
    met.add(`${m.home}|${m.away}`).add(`${m.away}|${m.home}`);
  }

  for (let changed = true; changed; ) {
    changed = false;
    const seen = new Map();
    for (const m of matches) {
      const home = resolve(m.home);
      const away = resolve(m.away);
      const score = `${m.date}|${m.homeGoals ?? ''}-${m.awayGoals ?? ''}`;
      for (const [key, other] of [[`${score}|h|${home}`, away], [`${score}|a|${away}`, home]]) {
        const before = seen.get(key);
        if (before === undefined) seen.set(key, other);
        else if (resolve(before) !== resolve(other)) {
          const [x, y] = [resolve(before), resolve(other)];
          if (met.has(`${x}|${y}`)) continue; // they have played each other
          const [keep, drop] = count.get(x) >= count.get(y) ? [x, y] : [y, x];
          merged.set(drop, keep);
          changed = true;
        }
      }
    }
  }
  return new Map([...merged.keys()].map((id) => [id, resolve(id)]));
}

async function loadCurrent(league) {
  const [resultRows, fixtureRows, oddsRows, saved] = await Promise.all([
    matchdayCsv(league, 'results'),
    matchdayCsv(league, 'fixtures'),
    matchdayCsv(league, 'odds_fixtures'),
    loadSavedOdds(),
  ]);
  // The top 5 are matched to their history by name, so their aliases are complete already.
  const duplicates = league in HISTORY_FOLDERS
    ? new Map()
    : findDuplicateTeams(
        [...resultRows, ...fixtureRows].map((r) => ({
          date: r.date,
          home: teamId(league, r.home),
          away: teamId(league, r.away),
          homeGoals: r.ft_home,
          awayGoals: r.ft_away,
        }))
      );
  const id = (name) => {
    const t = teamId(league, name);
    return duplicates.get(t) ?? t;
  };
  const base = (r) => ({
    season: SEASON,
    date: r.date,
    kickoff: kickoffUtc(r.date, r.time),
    home: id(r.home),
    away: id(r.away),
    homeName: r.home,
    awayName: r.away,
  });

  const results = dedupe(
    resultRows
      .map((r) => ({
        ...base(r),
        homeGoals: toNumber(r.ft_home),
        awayGoals: toNumber(r.ft_away),
        homeOnTarget: toNumber(r.home_target),
        awayOnTarget: toNumber(r.away_target),
      }))
      .filter((m) => m.homeGoals !== null && m.awayGoals !== null && m.home !== m.away)
  );

  const near = (a, b) =>
    a.home === b.home && a.away === b.away && Math.abs(dayNumber(a.date) - dayNumber(b.date)) <= 1;

  // Today's prices first, so they win over saved ones for matches still to come.
  const odds = [...oddsRows, ...(saved.get(league) ?? [])]
    .map((r) => ({
      ...base(r),
      homeOdds: toNumber(r.home_odds),
      drawOdds: toNumber(r.draw_odds),
      awayOdds: toNumber(r.away_odds),
      books: toNumber(r.n_books),
    }))
    .filter((o) => o.homeOdds > 1 && o.drawOdds > 1 && o.awayOdds > 1);

  const oddsFor = (m) => {
    const o = odds.find((x) => near(x, m));
    return o ? { home: o.homeOdds, draw: o.drawOdds, away: o.awayOdds, books: o.books } : null;
  };
  for (const r of results) r.odds = oddsFor(r);

  const fixtures = dedupe(fixtureRows.map(base).filter((f) => f.home !== f.away))
    .filter((f) => !results.some((r) => near(r, f)))
    .map((f) => ({ ...f, odds: oddsFor(f) }));

  return { results, fixtures };
}

module.exports = { matchdayCsv, loadLeagues, loadHistory, loadCurrent, dedupe, findDuplicateTeams, kickoffUtc, SEASON, REFRESH_MS, HISTORY_FOLDERS };
