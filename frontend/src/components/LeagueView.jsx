import React, { useMemo } from 'react';
import { getLeagues, getLive, getUpcomingMatches } from '../services/apiService';
import { useLive, useLoad, useStored, withLive } from '../utils';
import LeagueCard from './LeagueCard';
import { Failed, Loading } from './Status';

const loadLeagues = () => getLeagues();

const Fixtures = ({ league, favourites, onFavourite }) => {
  const { data, failed, retry } = useLoad(getUpcomingMatches, league.id);
  const live = useLive(getLive, true);
  if (failed) return <Failed what="fixtures" onRetry={retry} />;
  if (!data) return <Loading />;
  if (!data.length) return <p className="notice">No upcoming matches in this competition.</p>;
  return (
    <LeagueCard
      key={league.id}
      league={league}
      matches={data.map((m) => withLive(league.id, m, live))}
      startOpen
      showDate
      favourite={favourites.includes(league.id)}
      onFavourite={onFavourite}
    />
  );
};

const LeagueView = ({ favourites, onFavourite }) => {
  const [selected, setSelected] = useStored('league', 'ENG_1_premier-league');
  const { data, failed, retry } = useLoad(loadLeagues, 'leagues');

  const groups = useMemo(() => {
    const available = (data ?? []).filter((l) => l.fixtures > 0);
    const byCountry = new Map();
    for (const l of available) byCountry.set(l.countryName, [...(byCountry.get(l.countryName) ?? []), l]);
    return [
      ['Top 5 leagues', available.filter((l) => l.hasHistory)],
      ...[...byCountry]
        .map(([country, ls]) => [country, ls.filter((l) => !l.hasHistory)])
        .filter(([, ls]) => ls.length)
        .sort(([a], [b]) => a.localeCompare(b)),
    ];
  }, [data]);

  if (failed) return <Failed what="competitions" onRetry={retry} />;
  if (!data) return <Loading />;
  const league = data.find((l) => l.id === selected);

  return (
    <>
      <div className="toolbar">
        <h2>Next fixtures</h2>
        <div className="filters">
          <select aria-label="Competition" value={selected} onChange={(e) => setSelected(e.target.value)}>
            {groups.map(([label, ls]) => (
              <optgroup key={label} label={label}>
                {ls.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      </div>
      {league
        ? <Fixtures league={league} favourites={favourites} onFavourite={onFavourite} />
        : <p className="notice">Choose a competition.</p>}
    </>
  );
};

export default LeagueView;
