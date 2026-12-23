const { loadLeagues, loadHistory, loadCurrent, REFRESH_MS, SEASON } = require('./sources');
const { createModel, marketProbabilities } = require('./model');

// Chosen by scripts/backtest.js --tune.
const SETTINGS = {
  history: { rate: 0.03, earlyRate: 0.04, earlyMatches: 5, carryOver: 1, newcomer: -0.3, goalWeight: 0.5, rho: -0.08 },
  single: { rate: 0.015, earlyRate: 0.1, earlyMatches: 10, goalWeight: 0.3, rho: -0.08 },
};
const MIN_MATCHES = 5; // fewer than this and a prediction is flagged as low confidence

const cache = new Map();

// Shares one load between simultaneous requests; a failed load is not cached.
function cached(key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < REFRESH_MS) return hit.value;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

const getLeagues = () => cached('leagues', loadLeagues);

async function getLeague(id) {
  const { leagues } = await getLeagues();
  const info = leagues.find((l) => l.id === id);
  if (!info) return null; // also keeps arbitrary input out of URLs and file paths
  return cached(`league:${id}`, async () => {
    const [history, current] = await Promise.all([loadHistory(id), loadCurrent(id)]);
    const matches = [...history, ...current.results];
    const model = createModel(info.hasHistory ? SETTINGS.history : SETTINGS.single);
    for (const m of matches) model.update(m);
    model.startSeason(SEASON);

    // Show each team under its most recent spelling.
    const names = new Map();
    for (const m of [...matches, ...current.fixtures]) {
      names.set(m.home, m.homeName);
      names.set(m.away, m.awayName);
    }
    return { info, matches, fixtures: current.fixtures, model, names };
  });
}

const publicMatch = (league, m) => ({
  date: m.date,
  kickoff: m.kickoff ?? null,
  home: { id: m.home, name: league.names.get(m.home) },
  away: { id: m.away, name: league.names.get(m.away) },
  ...(m.homeGoals === undefined ? {} : { goals: { home: m.homeGoals, away: m.awayGoals } }),
});

function upcoming(league, date, today) {
  return league.fixtures
    .filter((f) => (date ? f.date === date : f.date >= today))
    .slice(0, date ? undefined : 20)
    .map((f) => ({ id: `${f.date}_${f.home}_${f.away}`, ...publicMatch(league, f) }));
}

function recentForm(league, team) {
  return league.matches
    .filter((m) => m.home === team || m.away === team)
    .slice(-5)
    .reverse()
    .map((m) => {
      const diff = (m.homeGoals - m.awayGoals) * (m.home === team ? 1 : -1);
      return { ...publicMatch(league, m), result: diff > 0 ? 'W' : diff < 0 ? 'L' : 'D' };
    });
}

function predictMatch(league, home, away) {
  if (home === away || !league.names.has(home) || !league.names.has(away)) return null;
  const { matchesSeen, ...prediction } = league.model.predict(home, away);
  const { probabilities } = prediction;
  const pick = Object.keys(probabilities).reduce((a, b) => (probabilities[b] > probabilities[a] ? b : a));
  const fixture = league.fixtures.find((f) => f.home === home && f.away === away);
  const meetings = league.matches.filter(
    (m) => (m.home === home && m.away === away) || (m.home === away && m.away === home)
  );
  return {
    home: { id: home, name: league.names.get(home), form: recentForm(league, home) },
    away: { id: away, name: league.names.get(away), form: recentForm(league, away) },
    pick,
    ...prediction,
    lowConfidence: matchesSeen < MIN_MATCHES,
    market: marketProbabilities(fixture?.odds),
    headToHead: meetings.slice(-10).reverse().map((m) => publicMatch(league, m)),
    trainedOn: { matches: league.matches.length, since: league.matches[0]?.date ?? null },
  };
}

module.exports = { getLeagues, getLeague, upcoming, predictMatch, SETTINGS };
