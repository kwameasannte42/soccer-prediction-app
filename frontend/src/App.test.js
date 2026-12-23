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
      fixture('Fulham', 'Everton', { goals: { home: 2, away: 1 }, probabilities: undefined }),
    ]),
  ],
};
const prediction = {
  home: { id: 'Arsenal', name: 'Arsenal', form: [] }, away: { id: 'Leeds', name: 'Leeds', form: [] },
  pick: 'home', probabilities: chances, market: null, lowConfidence: false, over25: 0.5, bothScore: 0.5,
  likelyScores: [{ home: 1, away: 0, probability: 0.1 }], headToHead: [], trainedOn: { matches: 100, since: '1993-08-14' },
};

beforeEach(() => {
  localStorage.clear();
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    json: async () => (url.includes('/day') ? day : url.includes('/prediction') ? prediction : { leagues: day.leagues, matches: [] }),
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

test('offers a retry when the backend is down', async () => {
  const working = global.fetch;
  global.fetch = jest.fn().mockRejectedValue(new Error('down'));
  render(<App />);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  global.fetch = working;
  fireEvent.click(retry);
  expect(await screen.findByText('Arsenal')).toBeInTheDocument();
});
