const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv, toNumber } = require('../src/csv');
const { teamId } = require('../src/teams');
const { dedupe, findDuplicateTeams, kickoffUtc } = require('../src/sources');
const { createModel, outcomes, marketProbabilities } = require('../src/model');
const { parseArchive, addOdds, formatArchive } = require('../src/oddsArchive');
const { predictMatch, scoreForecasts, compareWithMarket } = require('../src/predictions');

const game = (home, away, homeGoals, awayGoals, extra = {}) => ({
  season: '2627', date: '2026-08-01', home, away, homeName: home, awayName: away,
  homeGoals, awayGoals, homeOnTarget: null, awayOnTarget: null, ...extra,
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test('csv: quotes, CRLF, BOM and blanks', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b,c\r\n"1,2","say ""hi""",\r\n'), [{ a: '1,2', b: 'say "hi"', c: '' }]);
  assert.equal(toNumber(''), null);
  assert.equal(toNumber('0'), 0);
});

test('teams: both sources resolve to one id', () => {
  const same = (league, a, b) => assert.equal(teamId(league, a), teamId(league, b));
  same('ENG_1_premier-league', 'Man Utd', 'Man United');
  same('GER_1_bundesliga', 'Borussia Mönchengladbach', "M'Gladbach");
  same('DEN_1_superliga', 'Brøndby IF', 'Brondby');
  same('FRA_1_ligue-1', 'Paris Saint-Germain', 'Paris SG');
  same('PER_1_liga-1', 'Cajamarca', 'UTC');
  assert.notEqual(teamId('PER_1_liga-1', 'Cajamarca'), teamId('PER_1_liga-1', 'FC Cajamarca'));
  assert.notEqual(teamId('FRA_1_ligue-1', 'Paris FC'), teamId('FRA_1_ligue-1', 'Paris SG'));
  assert.notEqual(teamId('GER_1_bundesliga', 'Leipzig'), teamId('GER_1_bundesliga', 'RB Leipzig'));
});

test('dedupe: merges within a day, keeps the fuller row and real rematches', () => {
  const out = dedupe([
    game('a', 'b', 1, 0),
    game('a', 'b', 1, 0, { date: '2026-08-02', homeOnTarget: 5, awayOnTarget: 2 }),
    game('a', 'b', 2, 2, { date: '2026-12-01' }),
  ]);
  assert.deepEqual(out.map((m) => m.date), ['2026-08-02', '2026-12-01']);
});

test('kickoff: fixed UTC+1 becomes UTC', () => {
  assert.equal(kickoffUtc('2026-12-30', '21:15'), '2026-12-30T20:15:00.000Z');
  assert.equal(kickoffUtc('2026-12-30', ''), null);
});

test('model: chances sum to 1 and favour the stronger side', () => {
  const p = outcomes(2, 0.8, -0.05).probabilities;
  close(p.home + p.draw + p.away, 1);
  assert.ok(p.home > p.away);

  const model = createModel();
  for (let i = 0; i < 20; i++) { model.update(game('strong', 'weak', 3, 0)); model.update(game('weak', 'strong', 0, 2)); }
  assert.ok(model.predict('weak', 'strong').probabilities.away > 0.5);
});

test('market: margin removed', () => {
  const m = marketProbabilities({ home: 1.9, draw: 3.4, away: 4 });
  close(m.home + m.draw + m.away, 1);
  assert.equal(marketProbabilities(null), null);
});

test('predictMatch: names the right team, survives no meetings, rejects unknown teams', () => {
  const matches = [];
  for (let i = 0; i < 10; i++) matches.push(game('strong', 'c', 4, 0), game('weak', 'c', 0, 3));
  const model = createModel();
  matches.forEach(model.update);
  const league = { matches, fixtures: [], model, names: new Map([['strong', 'Strong'], ['weak', 'Weak'], ['c', 'C']]) };
  const p = predictMatch(league, 'weak', 'strong');
  assert.equal(p.pick, 'away');
  assert.equal(p[p.pick].name, 'Strong');
  assert.deepEqual(p.headToHead, []);
  assert.equal(p.market, null);
  assert.equal(predictMatch(league, 'weak', 'nobody'), null);
  assert.equal(predictMatch(league, 'weak', 'weak'), null);
});

test('findDuplicateTeams: merges two names for one club, never two real clubs', () => {
  const found = findDuplicateTeams([
    game('hoogeveen', 'acv', 1, 2), game('hoogeveen', 'acv-assen', 1, 2),
    game('acv-assen', 'x', 0, 0, { date: '2026-09-01' }),
    game('bury', 'y', 1, 0), game('bury-town', 'z', 1, 0),        // different opponents
    game('p', 'q', 1, 1), game('p', 'r', 2, 0),                   // different scores
    game('s', 't', 1, 1), game('s', 'u', 1, 1), game('t', 'u', 0, 1, { date: '2026-09-01' }), // t and u have met
  ]);
  assert.deepEqual([...found], [['acv', 'acv-assen']]);
});

test('logos: big clubs have the right crest and no competition repeats one', () => {
  const logos = require('../src/logos.json');
  assert.equal(logos['ENG_1_premier-league'][teamId('ENG_1_premier-league', 'Man Utd')], 360);
  assert.equal(logos['ENG_1_premier-league'].arsenal, 359);
  assert.equal(logos['UEFA_1_champions-league'].inter, 110);
  for (const [league, crests] of Object.entries(logos)) {
    const ids = Object.values(crests);
    assert.equal(new Set(ids).size, ids.length, league);
  }
});

test('scoreForecasts: counts hits, groups by confidence, skips low confidence', () => {
  const said = (home, draw, away, lowConfidence = false) =>
    ({ forecast: { probabilities: { home, draw, away }, lowConfidence } });
  const s = scoreForecasts([
    game('a', 'b', 2, 0, said(0.62, 0.2, 0.18)),
    game('a', 'b', 0, 1, said(0.66, 0.2, 0.14)),
    game('a', 'b', 1, 1, said(0.3, 0.36, 0.34)),
    game('a', 'b', 0, 3, said(0.02, 0.05, 0.93)),
    game('a', 'b', 5, 0, said(0.9, 0.05, 0.05, true)),
  ]);
  assert.deepEqual([s.matches, s.correct, s.homeWins], [4, 3, 1]);
  assert.deepEqual(s.confidence.map((b) => [b.from, b.matches, b.correct]), [[30, 1, 1], [60, 2, 1], [80, 1, 1]]);
  close(s.confidence[1].said, 0.64);
});

test('odds archive: keeps the last price before kickoff and survives a round trip', () => {
  const row = (home_odds, update_utc, extra = {}) => ({
    match_id: 'm1', date: '2026-12-26', time: '16:00', home: 'A, B', away: 'C "D"',
    kickoff_utc: '2026-12-26T15:00:00Z', home_odds, draw_odds: '3.5', away_odds: '4', n_books: '9', update_utc, ...extra,
  });
  let archive = parseArchive('');
  addOdds(archive, 'L', [row('2.0', '2026-12-25T06:00:00Z'), row('1.9', '2026-12-26T06:00:00Z')]);
  addOdds(archive, 'L', [
    row('2.2', '2026-12-24T06:00:00Z'), // older than what we have
    row('1.1', '2026-12-26T16:00:00Z'), // after kickoff
    row('', '2026-12-26T07:00:00Z'),    // no price
  ]);
  archive = parseArchive(formatArchive(archive));
  assert.equal(archive.size, 1);
  const [saved] = archive.values();
  assert.deepEqual([saved.home_odds, saved.home, saved.away], ['1.9', 'A, B', 'C "D"']);
});

test('compareWithMarket: only matches with both forecasts count', () => {
  const forecast = { probabilities: { home: 0.6, draw: 0.2, away: 0.2 }, lowConfidence: false };
  const s = compareWithMarket([
    game('a', 'b', 1, 0, { forecast, odds: { home: 4, draw: 4, away: 2 } }),
    game('a', 'b', 1, 0, { forecast, odds: null }),
    game('a', 'b', 1, 0, { forecast: { ...forecast, lowConfidence: true }, odds: { home: 4, draw: 4, away: 2 } }),
  ]);
  assert.deepEqual([s.matches, s.correct, s.marketCorrect], [1, 1, 0]);
  close(s.error, 0.24);
  close(s.marketError, 0.875);
});
