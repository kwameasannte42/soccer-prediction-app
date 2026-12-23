const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv, toNumber } = require('../src/csv');
const { teamId } = require('../src/teams');
const { dedupe, kickoffUtc } = require('../src/sources');
const { createModel, outcomes, marketProbabilities } = require('../src/model');
const { predictMatch } = require('../src/predictions');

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
