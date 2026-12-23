import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleCheck, Search } from 'lucide-react';
import { getDay, getLive } from '../services/apiService';
import { addDays, formatDate, searchable, toDateKey, useLive, useLoad, withLive } from '../utils';
import LeagueCard from './LeagueCard';
import { Failed, Loading } from './Status';

const POPULAR = new Set([
  'ENG_1_premier-league', 'ESP_1_la-liga', 'GER_1_bundesliga', 'ITA_1_serie-a', 'FRA_1_ligue-1',
  'UEFA_1_champions-league', 'UEFA_1_europa-league', 'UEFA_1_conference-league', 'UEFA_CUP_nations-league',
  'ENG_2_championship', 'ENG_CUP_fa-cup', 'ENG_CUP_efl-cup', 'ESP_CUP_copa-del-rey', 'GER_CUP_dfb-pokal',
  'ITA_CUP_coppa-italia', 'NED_1_eredivisie', 'POR_1_primeira-liga', 'SCO_1_premiership', 'USA_1_mls',
]);
const OPEN_ALL_BELOW = 40; // on a quiet day there is no need to fold anything away

const DayView = ({ favourites, onFavourite }) => {
  const today = toDateKey(new Date());
  const [date, setDate] = useState(today);
  const [search, setSearch] = useState('');
  const { data, failed, retry } = useLoad(getDay, date);
  const live = useLive(getLive, date === today || date === addDays(today, -1));

  const { leagues, total } = useMemo(() => {
    const term = searchable(search.trim());
    const rank = (l) => (favourites.includes(l.id) ? 0 : POPULAR.has(l.id) ? 1 : 2);
    const shown = (data?.leagues ?? [])
      .map((l) => ({
        ...l,
        matches: l.matches
          .filter((m) => !term || searchable(`${l.countryName} ${l.name} ${m.home.name} ${m.away.name}`).includes(term))
          .map((m) => withLive(l.id, m, live)),
      }))
      .filter((l) => l.matches.length)
      .sort((a, b) => rank(a) - rank(b)); // stable, so the backend's order holds within a group
    return { leagues: shown, total: shown.reduce((n, l) => n + l.matches.length, 0) };
  }, [data, search, favourites, live]);

  const judged = leagues.flatMap((l) => l.matches).filter((m) => typeof m.correct === 'boolean');
  const right = judged.filter((m) => m.correct).length;

  const strip = Array.from({ length: 7 }, (_, i) => addDays(date, i - 3));
  const heading = { [addDays(today, -1)]: 'Yesterday', [today]: 'Today', [addDays(today, 1)]: 'Tomorrow' }[date];

  return (
    <>
      <nav className="days" aria-label="Choose a day">
        <button type="button" className="step" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={22} aria-hidden="true" /></button>
        <div className="strip">
          {strip.map((d) => (
            <button
              key={d}
              type="button"
              className="day-button"
              aria-pressed={d === date}
              aria-label={formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}
              onClick={() => setDate(d)}
            >
              <span>{d === today ? 'Today' : formatDate(d, { weekday: 'short' })}</span>
              <b>{formatDate(d, { day: 'numeric' })}</b>
            </button>
          ))}
        </div>
        <button type="button" className="step" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight size={22} aria-hidden="true" /></button>
      </nav>

      <div className="toolbar">
        <h2>
          {heading ?? formatDate(date, { weekday: 'long' })}
          <span className="muted">
            {formatDate(date, { month: 'long', day: 'numeric' })}
            {data && `, ${total} ${total === 1 ? 'match' : 'matches'}`}
          </span>
        </h2>
        <div className="filters">
          <span className="search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Find a team or league"
              aria-label="Find a team or league"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </span>
          <input
            type="date"
            aria-label="Go to date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
      </div>

      {judged.length > 0 && (
        <p className="day-score">
          <CircleCheck size={18} aria-hidden="true" />
          Our top pick was right in {right} of {judged.length} finished {judged.length === 1 ? 'match' : 'matches'}.
        </p>
      )}
      {failed && <Failed what="matches" onRetry={retry} />}
      {!failed && !data && <Loading />}
      {data?.unavailable > 0 && (
        <p className="notice">{data.unavailable} competitions could not be loaded, so some matches may be missing.</p>
      )}
      {data && leagues.length === 0 && (
        <p className="notice">{search ? `Nothing matches “${search}” on this day.` : 'No matches on this day.'}</p>
      )}
      {leagues.map((l) => {
        const favourite = favourites.includes(l.id);
        const startOpen = Boolean(search) || favourite || POPULAR.has(l.id) || total <= OPEN_ALL_BELOW;
        return (
          <LeagueCard
            key={`${date}${l.id}${search ? 'search' : ''}`}
            league={l}
            matches={l.matches}
            startOpen={startOpen}
            favourite={favourite}
            onFavourite={onFavourite}
          />
        );
      })}
    </>
  );
};

export default DayView;
