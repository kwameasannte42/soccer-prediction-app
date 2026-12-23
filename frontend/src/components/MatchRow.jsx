import React, { useState } from 'react';
import { formatDate, kickoffTime, localDate } from '../utils';
import { Chances } from './ChanceBar';
import MatchDetails from './MatchDetails';

const Team = ({ name, goals, won }) => (
  <span className={won ? 'team won' : 'team'}>
    <span className="team-name">{name}</span>
    {goals !== undefined && <span className="goals">{goals}</span>}
  </span>
);

const MatchRow = ({ leagueId, match, showDate }) => {
  const [open, setOpen] = useState(false);
  const { home, away, goals, probabilities } = match;
  const teams = (
    <span className="teams">
      <Team name={home.name} goals={goals?.home} won={goals?.home > goals?.away} />
      <Team name={away.name} goals={goals?.away} won={goals?.away > goals?.home} />
    </span>
  );

  if (goals) {
    return (
      <li className="match">
        <div className="match-row">
          <span className="time">FT</span>
          {teams}
        </div>
      </li>
    );
  }
  return (
    <li className={open ? 'match open' : 'match'}>
      <button type="button" className="match-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="time">
          {showDate && <span className="day">{formatDate(localDate(match), { month: 'short', day: 'numeric' })}</span>}
          {kickoffTime(match)}
        </span>
        {teams}
        <span className="outlook">
          {match.lowConfidence
            ? <span className="muted small">Too little data for a firm prediction</span>
            : <Chances chances={probabilities} />}
        </span>
        <span className="chevron" aria-hidden="true" />
      </button>
      {open && <MatchDetails leagueId={leagueId} match={match} />}
    </li>
  );
};

export default MatchRow;
