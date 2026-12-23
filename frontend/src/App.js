import React, { useCallback, useEffect, useState } from 'react';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import DayView from './components/DayView';
import LeagueView from './components/LeagueView';
import { useStored } from './utils';
import './App.css';

const systemTheme = () =>
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

const App = () => {
  const [view, setView] = useState('day');
  const [theme, setTheme] = useStored('theme', null); // null follows the device
  const [favourites, setFavourites] = useStored('favourites', []);
  const shownTheme = theme ?? systemTheme();

  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleFavourite = useCallback(
    (id) => setFavourites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id])),
    [setFavourites]
  );

  const tab = (id, label) => (
    <button type="button" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
      {label}
    </button>
  );

  return (
    <>
      <header className="masthead">
        <div className="wrap">
          <h1>Soccer Predictions</h1>
          <nav aria-label="Views">
            {tab('day', 'By day')}
            {tab('league', 'By league')}
          </nav>
          <button
            type="button"
            className="theme"
            onClick={() => setTheme(shownTheme === 'dark' ? 'light' : 'dark')}
          >
            {shownTheme === 'dark' ? 'Light' : 'Dark'}<span className="sr-only"> theme</span>
          </button>
        </div>
      </header>

      <main className="wrap">
        {view === 'day'
          ? <DayView favourites={favourites} onFavourite={toggleFavourite} />
          : <LeagueView favourites={favourites} onFavourite={toggleFavourite} />}
      </main>

      <footer className="wrap credits">
        <p>1 is a home win, X a draw, 2 an away win. Predictions are estimates, not betting advice.</p>
        <p>
          Data from <a href="https://github.com/oladeeayo/open-matchday">open-matchday</a> and{' '}
          <a href="https://github.com/datasets/football-datasets">football-datasets</a> (football-data.co.uk),
          updated daily.
        </p>
      </footer>
    </>
  );
};

export default App;
