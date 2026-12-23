// Walk-forward test: every match is predicted using only earlier matches.
//   node scripts/backtest.js          score the current settings
//   node scripts/backtest.js --tune   search settings on the tuning set first
// Add --top5 or --other to run one half; the halves are independent, so they can run in parallel.
// Settings are picked on the tuning set and reported on matches the search never saw.
const { loadLeagues, loadHistory, loadCurrent, HISTORY_FOLDERS } = require('../src/sources');
const { createModel, DEFAULTS } = require('../src/model');

const MIN_MATCHES = 5;
const TEST_SEASONS = new Set(['2324', '2425', '2526', '2627']);
const TUNE_FROM = '2010-07-01';
const isCup = (id) => /_CUP_|^UEFA/.test(id);

function score(matches, options, include) {
  const model = createModel(options);
  const counts = [45, 27, 28]; // prior for the "always predict the league average" baseline
  const s = { n: 0, loss: 0, baseLoss: 0, hits: 0, homeHits: 0, bins: {} };
  for (const m of matches) {
    model.startSeason(m.season);
    const p = model.predict(m.home, m.away);
    const actual = m.homeGoals > m.awayGoals ? 0 : m.homeGoals === m.awayGoals ? 1 : 2;
    if (p.matchesSeen >= MIN_MATCHES && include(m)) {
      const probs = [p.probabilities.home, p.probabilities.draw, p.probabilities.away];
      const total = counts[0] + counts[1] + counts[2];
      const top = Math.max(...probs);
      const hit = probs.indexOf(top) === actual;
      s.n += 1;
      s.loss -= Math.log(probs[actual]);
      s.baseLoss -= Math.log(counts[actual] / total);
      s.hits += hit;
      s.homeHits += actual === 0;
      const bin = (s.bins[Math.floor(top * 10) * 10] ??= { n: 0, said: 0, hit: 0 });
      bin.n += 1;
      bin.said += top;
      bin.hit += hit;
    }
    counts[actual] += 1;
    model.update(m);
  }
  return s;
}

function combine(list) {
  const t = { n: 0, loss: 0, baseLoss: 0, hits: 0, homeHits: 0, bins: {} };
  for (const s of list) {
    for (const k of ['n', 'loss', 'baseLoss', 'hits', 'homeHits']) t[k] += s[k];
    for (const [b, v] of Object.entries(s.bins)) {
      const x = (t.bins[b] ??= { n: 0, said: 0, hit: 0 });
      for (const k of ['n', 'said', 'hit']) x[k] += v[k];
    }
  }
  return t;
}

const run = (sets, options, include) => combine(sets.map((m) => score(m, options, include)));

function tune(sets, include, grid) {
  let best = { ...DEFAULTS };
  let bestLoss = run(sets, best, include).loss;
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (const [key, values] of Object.entries(grid)) {
      for (const v of values) {
        const loss = run(sets, { ...best, [key]: v }, include).loss;
        if (loss < bestLoss - 1e-6) {
          best = { ...best, [key]: v };
          bestLoss = loss;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return best;
}

function report(name, s) {
  const pct = (x) => `${((100 * x) / s.n).toFixed(1)}%`;
  console.log(`\n${name}: ${s.n} matches`);
  console.log(`  log loss   ${(s.loss / s.n).toFixed(4)}  (league-average baseline ${(s.baseLoss / s.n).toFixed(4)})`);
  console.log(`  top pick   ${pct(s.hits)}  (always picking home ${pct(s.homeHits)})`);
  for (const [b, v] of Object.entries(s.bins)) {
    console.log(`  said ${b}-${+b + 10}%: average ${((100 * v.said) / v.n).toFixed(1)}%, came true ${((100 * v.hit) / v.n).toFixed(1)}% (${v.n})`);
  }
}

async function main() {
  const { leagues } = await loadLeagues();
  const history = [];
  const single = [];
  const doTop5 = !process.argv.includes('--other');
  const doOther = !process.argv.includes('--top5');
  const queue = leagues.filter((l) => (l.hasHistory ? doTop5 : doOther && !isCup(l.id)));
  const worker = async () => {
    for (let l = queue.shift(); l; l = queue.shift()) {
      const matches = [...(await loadHistory(l.id)), ...(await loadCurrent(l.id)).results];
      if (l.id in HISTORY_FOLDERS) history.push({ id: l.id, matches });
      else if (matches.length >= 40) single.push({ id: l.id, matches });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  single.sort((a, b) => a.id.localeCompare(b.id));

  const top5 = history.map((h) => h.matches);
  const tuneTop5 = (m) => m.date >= TUNE_FROM && !TEST_SEASONS.has(m.season);
  const testTop5 = (m) => TEST_SEASONS.has(m.season);
  const tuneOther = single.filter((_, i) => i % 2 === 0).map((s) => s.matches);
  const testOther = single.filter((_, i) => i % 2 === 1).map((s) => s.matches);
  const all = () => true;

  const { SETTINGS } = require('../src/predictions');
  let settings = SETTINGS;
  if (process.argv.includes('--tune')) {
    const grid = {
      rate: [0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.06],
      earlyRate: [0, 0.02, 0.04, 0.07, 0.1, 0.15],
      earlyMatches: [5, 10, 20, 40],
      carryOver: [0.7, 0.8, 0.85, 0.9, 0.95, 1],
      newcomer: [-0.45, -0.4, -0.35, -0.3, -0.25, -0.2, -0.15, -0.1, 0],
      goalWeight: [0.1, 0.2, 0.3, 0.4, 0.5, 0.7, 1],
      rho: [-0.12, -0.08, -0.05, -0.02, 0],
    };
    const { carryOver, newcomer, ...singleGrid } = grid; // these need more than one season
    settings = {
      ...(doTop5 && { history: tune(top5, tuneTop5, grid) }),
      ...(doOther && { single: tune(tuneOther, all, singleGrid) }),
    };
    console.log('Best settings:', JSON.stringify(settings, null, 2));
  }

  if (doTop5) report('Top 5 leagues, held-out seasons 2023/24 onwards', run(top5, settings.history, testTop5));
  if (doOther) report(`Other leagues, ${testOther.length} held-out leagues`, run(testOther, settings.single, all));
}

main().catch((e) => { console.error(e); process.exit(1); });
