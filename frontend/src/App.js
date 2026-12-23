import React, { useCallback, useEffect, useState } from 'react';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import { CalendarDays, CircleCheck, Moon, Sun, Trophy } from 'lucide-react';
import { ThemeContext } from './components/Crest';
import AccuracyView from './components/AccuracyView';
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

  const tab = (id, label, Icon) => (
    <button type="button" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
      <Icon size={17} aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <ThemeContext.Provider value={shownTheme}>
      <header className="masthead">
        <div className="wrap">
          <h1>
            <img src={`${process.env.PUBLIC_URL}/favicon.svg`} alt="" width="30" height="30" />
            Soccer Predictions
          </h1>
          <nav aria-label="Views">
            {tab('day', 'By day', CalendarDays)}
            {tab('league', 'By league', Trophy)}
            {tab('accuracy', 'Accuracy', CircleCheck)}
          </nav>
          <button
            type="button"
            className="theme"
            onClick={() => setTheme(shownTheme === 'dark' ? 'light' : 'dark')}
          >
            {shownTheme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
            <span className="sr-only">Switch to {shownTheme === 'dark' ? 'light' : 'dark'} theme</span>
          </button>
        </div>
      </header>

      <main className="wrap">
        {view === 'day' && <DayView favourites={favourites} onFavourite={toggleFavourite} />}
        {view === 'league' && <LeagueView favourites={favourites} onFavourite={toggleFavourite} />}
        {view === 'accuracy' && <AccuracyView />}
      </main>

      <footer className="wrap credits">
        <p>1 is a home win, X a draw, 2 an away win. Predictions are estimates, not betting advice.</p>
        <p>
          Data from <a href="https://github.com/oladeeayo/open-matchday">open-matchday</a> and{' '}
          <a href="https://github.com/datasets/football-datasets">football-datasets</a> (football-data.co.uk),
          updated daily. Live scores from ESPN, or <a href="https://worldcup26.ir">worldcup26.ir</a> when it is down. Icons by <a href="https://lucide.dev">Lucide</a>.
        </p>
        <p>Club crests come from ESPN and belong to their clubs. This site is not affiliated with either.</p>
      </footer>
    </ThemeContext.Provider>
  );
};

export default App;
