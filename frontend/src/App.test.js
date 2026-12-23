import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';

const chances = { home: 0.5, draw: 0.3, away: 0.2 };
const fixture = (home, away, extra = {}) => ({
  id: `${home}-${away}`, date: '2026-12-26', kickoff: '2026-12-26T15:00:00.000Z',
  home: { id: home, name: home }, away: { id: away, name: away }, probabilities: chances, lowConfidence: false, ...extra,
});
const league = (id, name, matches) => ({ id, name, countryName: 'X', flag: '', hasHistory: false, fixtures: 1, matches });
const day = {
  unavailable: 0,
  leagues: [
    league('BRA_1', 'Serie A', [fixture('São Paulo', 'Santos')]),
    league('ENG_1_premier-league', 'Premier League', [
      fixture('Arsenal', 'Leeds'),
      fixture('Fulham', 'Everton', { goals: { home: 2, away: 1 }, correct: true }),
    ]),
  ],
};
const prediction = {
  home: { id: 'Arsenal', name: 'Arsenal', form: [] }, away: { id: 'Leeds', name: 'Leeds', form: [] },
  pick: 'home', probabilities: chances, market: null, lowConfidence: false, over25: 0.5, bothScore: 0.5,
  likelyScores: [{ home: 1, away: 0, probability: 0.1 }], headToHead: [], trainedOn: { matches: 100, since: '1993-08-14' },
};

const accuracy = {
  unavailable: 0,
  overall: { matches: 200, correct: 104, homeWins: 88 },
  top5: { matches: 0, correct: 0, homeWins: 0 },
  market: { matches: 80, correct: 40, marketCorrect: 44, error: 0.612, marketError: 0.598 },
  confidence: [{ from: 60, matches: 50, correct: 33, said: 0.64 }],
  leagues: [
    { id: 'A', name: 'Big League', countryName: 'X', flag: '', matches: 40, correct: 20, homeWins: 18 },
    { id: 'B', name: 'Tiny League', countryName: 'X', flag: '', matches: 3, correct: 3, homeWins: 1 },
  ],
};

let live;

beforeEach(() => {
  live = [];
  localStorage.clear();
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    json: async () => (url.includes('/day') ? day : url.includes('/live') ? { matches: live } : url.includes('/prediction') ? prediction : url.includes('/accuracy') ? accuracy : { leagues: day.leagues, matches: [] }),
  }));
});

const leagueNames = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

test('lists the day with popular leagues first, and favourites above them', async () => {
  render(<App />);
  await screen.findByText('Arsenal');
  expect(leagueNames()[0]).toContain('Premier League');
  fireEvent.click(screen.getByRole('button', { name: /Keep X Serie A/ }));
  expect(leagueNames()[0]).toContain('Serie A');
});

test('search ignores accents', async () => {
  render(<App />);
  await screen.findByText('Arsenal');
  fireEvent.change(screen.getByLabelText('Find a team or league'), { target: { value: 'sao' } });
  expect(screen.getByText('São Paulo')).toBeInTheDocument();
  expect(screen.queryByText('Arsenal')).toBeNull();
});

test('opens a prediction; finished matches show a score and do not open', async () => {
  render(<App />);
  const row = (await screen.findByText('Arsenal')).closest('button');
  fireEvent.click(row);
  expect(await screen.findByText('Arsenal win')).toBeInTheDocument();
  const finished = screen.getByText('Fulham').closest('li');
  expect(within(finished).getByText('FT')).toBeInTheDocument();
  expect(within(finished).queryByRole('button')).toBeNull();
  expect(within(finished).getByText('Our top pick was right')).toBeInTheDocument();
  expect(screen.getByText(/right in 1 of 1 finished match\./)).toBeInTheDocument();
});

test('a match in progress shows its score, clock and new chances', async () => {
  live = [{
    league: 'ENG_1_premier-league', id: 'Arsenal-Leeds', phase: 'live', label: "63'", goals: { home: 0, away: 2 }, reds: { home: 1, away: 0 },
    probabilities: { home: 0.02, draw: 0.08, away: 0.9 }, likelyScore: { home: 0, away: 2 },
  }];
  render(<App />);
  const row = (await screen.findByText("63'")).closest('button');
  expect(row).toHaveTextContent('Live');
  expect(row).toHaveTextContent('90%');
  expect(within(row).getByText('1 sent off')).toBeInTheDocument();
  fireEvent.click(row);
  expect(await screen.findByText('Leeds win')).toBeInTheDocument();
  expect(screen.getByText('Our model before kickoff')).toBeInTheDocument();
});

test('a match that just ended becomes a result', async () => {
  live = [{ league: 'ENG_1_premier-league', id: 'Arsenal-Leeds', phase: 'finished', label: 'FT', goals: { home: 3, away: 0 }, reds: { home: 0, away: 0 }, correct: true }];
  render(<App />);
  expect(await screen.findByText(/right in 2 of 2 finished matches/)).toBeInTheDocument();
  expect(screen.getByText('Arsenal').closest('button')).toBeNull();
});

test('shows a crest, and initials when a club has none or it fails to load', async () => {
  day.leagues[1].matches[0].home.crest = 359;
  render(<App />);
  const row = (await screen.findByText('Arsenal')).closest('button');
  const crest = row.querySelector('img.crest');
  expect(crest.src).toContain('/500/359.png');
  expect(within(row).getByText('LE')).toBeInTheDocument();
  fireEvent.error(crest);
  expect(within(row).getByText('AR')).toBeInTheDocument();
});

test('accuracy page shows the record, handles an empty group and hides tiny leagues', async () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Accuracy' }));
  expect(await screen.findByText('52%')).toBeInTheDocument();
  expect(screen.getByText('No finished matches in this period.')).toBeInTheDocument();
  expect(screen.getByText('Big League')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'Top pick right 50% 55%' })).toBeInTheDocument();
  expect(screen.queryByText('Tiny League')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
  await screen.findByText('52%');
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/accuracy?days=7'))).toBe(true);
});

test('offers a retry when the backend is down', async () => {
  const working = global.fetch;
  global.fetch = jest.fn().mockRejectedValue(new Error('down'));
  render(<App />);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  global.fetch = working;
  fireEvent.click(retry);
  expect(await screen.findByText('Arsenal')).toBeInTheDocument();
});
