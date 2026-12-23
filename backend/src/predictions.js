const { loadLeagues, loadHistory, loadCurrent, REFRESH_MS, SEASON } = require('./sources');
const { createModel, marketProbabilities } = require('./model');
const { liveChances, liveEvents } = require('./live');
const logos = require('./logos.json'); // built by scripts/build-logos.js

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
    for (const m of matches) {
      if (m.season === SEASON) {
        // What the model said before this match, knowing only the matches before it.
        model.startSeason(m.season);
        const { probabilities, matchesSeen } = model.predict(m.home, m.away);
        m.forecast = { probabilities, lowConfidence: matchesSeen < MIN_MATCHES };
      }
      model.update(m);
    }
    model.startSeason(SEASON);

    // Show each team under its most recent spelling.
    const names = new Map();
    for (const m of [...matches, ...current.fixtures]) {
      names.set(m.home, m.homeName);
      names.set(m.away, m.awayName);
    }
    return { info, matches, current: current.results, fixtures: current.fixtures, model, names };
  });
}

// `crest` is ESPN's id for the club badge, or null when there is none.
const publicTeam = (league, id) => ({
  id,
  name: league.names.get(id),
  crest: logos[league.info?.id]?.[id] ?? null,
});

const publicMatch = (league, m) => ({
  date: m.date,
  kickoff: m.kickoff ?? null,
  home: publicTeam(league, m.home),
  away: publicTeam(league, m.away),
  ...(m.homeGoals === undefined ? {} : { goals: { home: m.homeGoals, away: m.awayGoals } }),
});

function upcoming(league, date, today) {
  return league.fixtures
    .filter((f) => (date ? f.date === date : f.date >= today))
    .slice(0, date ? undefined : 20)
    .map((f) => fixtureWithChances(league, f));
}

const matchId = (m) => `${m.date}_${m.home}_${m.away}`;

function fixtureWithChances(league, f) {
  const { probabilities, matchesSeen } = league.model.predict(f.home, f.away);
  return {
    id: matchId(f),
    ...publicMatch(league, f),
    probabilities,
    lowConfidence: matchesSeen < MIN_MATCHES,
  };
}

const topPick = (p) => Object.keys(p).reduce((a, b) => (p[b] > p[a] ? b : a));
const outcome = (m) =>
  m.homeGoals > m.awayGoals ? 'home' : m.homeGoals < m.awayGoals ? 'away' : 'draw';

const finishedMatch = (league, m) => ({
  id: matchId(m),
  ...publicMatch(league, m),
  ...m.forecast,
  correct: m.forecast.lowConfidence ? null : topPick(m.forecast.probabilities) === outcome(m),
});

// Brier score: 0 is perfect, and saying a third for everything scores 0.67.
const brier = (p, actual) =>
  ['home', 'draw', 'away'].reduce((sum, k) => sum + (p[k] - (k === actual ? 1 : 0)) ** 2, 0);

// Our forecasts and the bookmakers', over just the matches where we have both.
function compareWithMarket(matches) {
  const s = { matches: 0, correct: 0, marketCorrect: 0, error: 0, marketError: 0 };
  for (const m of matches) {
    const market = marketProbabilities(m.odds);
    if (!market || !m.forecast || m.forecast.lowConfidence) continue;
    const actual = outcome(m);
    s.matches += 1;
    s.correct += topPick(m.forecast.probabilities) === actual ? 1 : 0;
    s.marketCorrect += topPick(market) === actual ? 1 : 0;
    s.error += brier(m.forecast.probabilities, actual);
    s.marketError += brier(market, actual);
  }
  if (s.matches) {
    s.error /= s.matches;
    s.marketError /= s.matches;
  }
  return s;
}

// Scores forecasts against results. Low-confidence forecasts are not counted, because the
// app does not show them as predictions either.
function scoreForecasts(matches) {
  const s = { matches: 0, correct: 0, homeWins: 0 };
  const bins = new Map();
  for (const m of matches) {
    if (!m.forecast || m.forecast.lowConfidence) continue;
    const pick = topPick(m.forecast.probabilities);
    const chance = m.forecast.probabilities[pick];
    const hit = pick === outcome(m) ? 1 : 0;
    s.matches += 1;
    s.correct += hit;
    s.homeWins += outcome(m) === 'home' ? 1 : 0;
    const from = Math.min(80, Math.floor(chance * 10) * 10); // 80% and up share a group
    const bin = bins.get(from) ?? { from, matches: 0, correct: 0, said: 0 };
    bin.matches += 1;
    bin.correct += hit;
    bin.said += chance;
    bins.set(from, bin);
  }
  return {
    ...s,
    confidence: [...bins.values()]
      .sort((a, b) => a.from - b.from)
      .map((b) => ({ ...b, said: b.said / b.matches })),
  };
}

// This season's record, optionally for matches on or after `since` (YYYY-MM-DD).
async function accuracy(since) {
  const { leagues, updatedAt } = await getLeagues();
  let unavailable = 0;
  const loaded = (await Promise.all(leagues.map((l) =>
    getLeague(l.id).catch((error) => {
      console.error(`${l.id}: ${error.message}`);
      unavailable += 1;
      return null;
    })
  ))).filter(Boolean);

  const played = loaded.map((league) => ({
    league,
    matches: league.current.filter((m) => !since || m.date >= since),
  }));
  const { confidence, ...overall } = scoreForecasts(played.flatMap((p) => p.matches));
  const { confidence: _, ...top5 } = scoreForecasts(
    played.filter((p) => p.league.info.hasHistory).flatMap((p) => p.matches)
  );
  return {
    updatedAt,
    unavailable,
    overall,
    top5,
    market: compareWithMarket(played.flatMap((p) => p.matches)),
    confidence,
    leagues: played
      .map(({ league, matches }) => {
        const { id, name, countryName, flag } = league.info;
        const { confidence: _bins, ...score } = scoreForecasts(matches);
        return { id, name, countryName, flag, ...score };
      })
      .filter((l) => l.matches > 0),
  };
}

// Every competition's matches on one calendar day in the given time zone.
// Finished matches carry the score and the forecast made before kickoff.
async function matchesOn(date, timeZone) {
  const { leagues, updatedAt } = await getLeagues();
  const localDay = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const around = [-1, 0, 1].map((d) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10)
  );
  const onDay = (m) =>
    around.includes(m.date) && (m.kickoff ? localDay.format(new Date(m.kickoff)) : m.date) === date;

  let unavailable = 0;
  const days = await Promise.all(
    leagues.map(async (info) => {
      try {
        const league = await getLeague(info.id);
        const { id, name, country, countryName, flag, hasHistory } = info;
        const matches = [
          ...league.current.filter(onDay).map((m) => finishedMatch(league, m)),
          ...league.fixtures.filter(onDay).map((f) => fixtureWithChances(league, f)),
        ].sort((a, b) => (a.kickoff ?? '~').localeCompare(b.kickoff ?? '~'));
        return { id, name, country, countryName, flag, hasHistory, matches };
      } catch (error) {
        console.error(`${info.id}: ${error.message}`);
        unavailable += 1;
        return null;
      }
    })
  );
  return { date, updatedAt, unavailable, leagues: days.filter((l) => l?.matches.length) };
}

// Pairs live events with our fixtures by ESPN club id and kickoff time. Two fixtures fitting
// one event would mean a wrong score on one of them, so neither is used.
function linkLive(events, leagues) {
  const byClubs = new Map();
  for (const league of leagues) {
    const crests = logos[league.info.id] ?? {};
    for (const fixture of league.fixtures) {
      if (!crests[fixture.home] || !crests[fixture.away] || !fixture.kickoff) continue;
      const key = `${crests[fixture.home]}-${crests[fixture.away]}`;
      if (!byClubs.has(key)) byClubs.set(key, []);
      byClubs.get(key).push({ league, fixture });
    }
  }
  return events.flatMap((event) => {
    const fits = (byClubs.get(`${event.home}-${event.away}`) ?? [])
      .filter(({ fixture }) => Math.abs(Date.parse(fixture.kickoff) - event.kickoff) <= 3 * 3600000);
    return fits.length === 1 ? [{ event, ...fits[0] }] : [];
  });
}

function liveMatch({ event, league, fixture }) {
  const { probabilities, expectedGoals, matchesSeen } = league.model.predict(fixture.home, fixture.away);
  const { phase, label, goals, reds } = event;
  const out = { id: matchId(fixture), league: league.info.id, phase, label, goals, reds };
  const known = matchesSeen >= MIN_MATCHES;
  if (phase === 'live' && known) {
    const rho = (league.info.hasHistory ? SETTINGS.history : SETTINGS.single).rho;
    const now = liveChances(expectedGoals, event, rho);
    out.probabilities = now.probabilities;
    out.likelyScore = now.likelyScores[0];
  }
  // Forecasts are for 90 minutes, so a match decided later is not judged here.
  if (phase === 'finished') {
    out.correct = known && label === 'FT'
      ? topPick(probabilities) === outcome({ homeGoals: goals.home, awayGoals: goals.away })
      : null;
  }
  return out;
}

// Matches that have started but are not in the daily results yet.
async function liveMatches() {
  const [{ source, events }, { leagues }] = await Promise.all([liveEvents(), getLeagues()]);
  const loaded = await Promise.all(leagues.map((l) => getLeague(l.id).catch(() => null)));
  return { source, matches: linkLive(events, loaded.filter(Boolean)).map(liveMatch) };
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
  const pick = topPick(probabilities);
  const fixture = league.fixtures.find((f) => f.home === home && f.away === away);
  const meetings = league.matches.filter(
    (m) => (m.home === home && m.away === away) || (m.home === away && m.away === home)
  );
  return {
    home: { ...publicTeam(league, home), form: recentForm(league, home) },
    away: { ...publicTeam(league, away), form: recentForm(league, away) },
    pick,
    ...prediction,
    lowConfidence: matchesSeen < MIN_MATCHES,
    market: marketProbabilities(fixture?.odds),
    headToHead: meetings.slice(-10).reverse().map((m) => publicMatch(league, m)),
    trainedOn: { matches: league.matches.length, since: league.matches[0]?.date ?? null },
  };
}

module.exports = { getLeagues, getLeague, upcoming, matchesOn, accuracy, scoreForecasts, compareWithMarket, predictMatch, linkLive, liveMatch, liveMatches, SETTINGS };
