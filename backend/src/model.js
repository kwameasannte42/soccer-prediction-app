// Goal model: every team has an attack and a defence rating, updated after each match
// by how far the result was from what the model expected. Expected goals become
// win/draw/loss chances through a Poisson score grid with the Dixon-Coles
// low-score correction.
//
// The values below were chosen by scripts/backtest.js. Re-run it before changing them.
const DEFAULTS = {
  rate: 0.03,         // rating change per goal of surprise, for established teams
  earlyRate: 0.1,     // larger changes while a team is new to the model
  earlyMatches: 10,   // how quickly earlyRate fades
  carryOver: 0.85,    // share of a rating kept from one season to the next
  newcomer: -0.15,    // starting attack and defence for promoted teams
  goalWeight: 0.5,    // goals vs shots on target when judging a performance
  rho: -0.05,         // Dixon-Coles correction
};
const LEAGUE_RATE = 0.003;
const MAX_GOALS = 10;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function createModel(options = {}) {
  const p = { ...DEFAULTS, ...options };
  const teams = new Map();
  let base = Math.log(1.25);
  let homeEdge = 0.2;
  let goalsPerShot = 0.3;
  let season = null;
  let seasonIndex = 0;

  function rating(id) {
    let t = teams.get(id);
    if (!t) {
      const start = seasonIndex > 1 ? p.newcomer : 0;
      t = { attack: start, defence: start, matches: 0, season: seasonIndex };
      teams.set(id, t);
    } else if (t.season !== seasonIndex) {
      if (seasonIndex - t.season === 1) {
        t.attack *= p.carryOver;
        t.defence *= p.carryOver;
      } else {
        // Away from this league for a while: treat as newly promoted.
        t.attack = p.newcomer;
        t.defence = p.newcomer;
        t.matches = 0;
      }
      t.season = seasonIndex;
    }
    return t;
  }

  function expectedGoals(home, away) {
    const h = rating(home);
    const a = rating(away);
    return {
      home: clamp(Math.exp(base + homeEdge / 2 + h.attack - a.defence), 0.15, 6),
      away: clamp(Math.exp(base - homeEdge / 2 + a.attack - h.defence), 0.15, 6),
    };
  }

  function update(m) {
    if (m.season !== season) {
      season = m.season;
      seasonIndex += 1;
    }
    const exp = expectedGoals(m.home, m.away);
    const h = teams.get(m.home);
    const a = teams.get(m.away);

    let hg = m.homeGoals;
    let ag = m.awayGoals;
    const shots = (m.homeOnTarget ?? 0) + (m.awayOnTarget ?? 0);
    if (m.homeOnTarget !== null && m.awayOnTarget !== null && shots > 0) {
      hg = p.goalWeight * hg + (1 - p.goalWeight) * m.homeOnTarget * goalsPerShot;
      ag = p.goalWeight * ag + (1 - p.goalWeight) * m.awayOnTarget * goalsPerShot;
      goalsPerShot += 0.002 * ((m.homeGoals + m.awayGoals) / shots - goalsPerShot);
    }

    const rate = (t) => p.rate + p.earlyRate * Math.exp(-t.matches / p.earlyMatches);
    const homeMiss = hg - exp.home;
    const awayMiss = ag - exp.away;
    h.attack += rate(h) * homeMiss;
    a.defence -= rate(a) * homeMiss;
    a.attack += rate(a) * awayMiss;
    h.defence -= rate(h) * awayMiss;
    h.matches += 1;
    a.matches += 1;

    const goalMiss = m.homeGoals - exp.home + (m.awayGoals - exp.away);
    const edgeMiss = m.homeGoals - exp.home - (m.awayGoals - exp.away);
    base += LEAGUE_RATE * goalMiss;
    homeEdge += LEAGUE_RATE * edgeMiss;
  }

  function predict(home, away) {
    const matchesSeen = Math.min(teams.get(home)?.matches ?? 0, teams.get(away)?.matches ?? 0);
    const xg = expectedGoals(home, away);
    return { ...outcomes(xg.home, xg.away, p.rho), expectedGoals: xg, matchesSeen };
  }

  // Call before predicting the first match of a season nobody has played in yet.
  function startSeason(next) {
    if (next !== season) {
      season = next;
      seasonIndex += 1;
    }
  }

  return { update, predict, startSeason };
}

function poisson(mean) {
  const out = [Math.exp(-mean)];
  for (let k = 1; k <= MAX_GOALS; k++) out.push((out[k - 1] * mean) / k);
  return out;
}

// `from` is the score so far when only the rest of a match is being predicted.
function outcomes(homeMean, awayMean, rho, from = { home: 0, away: 0 }) {
  const h = poisson(homeMean);
  const a = poisson(awayMean);
  let home = 0;
  let draw = 0;
  let away = 0;
  let over25 = 0;
  let bothScore = 0;
  let total = 0;
  const scores = [];

  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      let q = h[i] * a[j];
      if (i === 0 && j === 0) q *= Math.max(0, 1 - homeMean * awayMean * rho);
      else if (i === 0 && j === 1) q *= Math.max(0, 1 + homeMean * rho);
      else if (i === 1 && j === 0) q *= Math.max(0, 1 + awayMean * rho);
      else if (i === 1 && j === 1) q *= 1 - rho;
      total += q;
      const hg = from.home + i;
      const ag = from.away + j;
      if (hg > ag) home += q;
      else if (hg < ag) away += q;
      else draw += q;
      if (hg + ag > 2) over25 += q;
      if (hg && ag) bothScore += q;
      scores.push({ home: hg, away: ag, probability: q });
    }
  }
  return {
    probabilities: { home: home / total, draw: draw / total, away: away / total },
    over25: over25 / total,
    bothScore: bothScore / total,
    likelyScores: scores
      .sort((x, y) => y.probability - x.probability)
      .slice(0, 3)
      .map((s) => ({ ...s, probability: s.probability / total })),
  };
}

// Bookmaker odds as probabilities, with the bookmaker margin removed.
function marketProbabilities(odds) {
  if (!odds) return null;
  const raw = [1 / odds.home, 1 / odds.draw, 1 / odds.away];
  const sum = raw[0] + raw[1] + raw[2];
  return { home: raw[0] / sum, draw: raw[1] / sum, away: raw[2] / sum };
}

module.exports = { createModel, outcomes, marketProbabilities, DEFAULTS };
