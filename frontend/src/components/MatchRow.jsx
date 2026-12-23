import React, { useState } from 'react';
import { ChevronDown, CircleCheck, CircleX } from 'lucide-react';
import { formatDate, kickoffTime, localDate } from '../utils';
import { Chances } from './ChanceBar';
import Crest from './Crest';
import MatchDetails from './MatchDetails';

const Team = ({ team, goals, won, reds = 0 }) => (
  <span className={won ? 'team won' : 'team'}>
    <Crest team={team} />
    <span className="team-name">{team.name}</span>
    {reds > 0 && (
      <span className="red-card" title={`${reds} sent off`}>{reds > 1 && reds}<span className="sr-only">{reds} sent off</span></span>
    )}
    {goals !== undefined && <span className="goals">{goals}</span>}
  </span>
);

const MatchRow = ({ leagueId, match, showDate }) => {
  const [open, setOpen] = useState(false);
  const { home, away, live } = match;
  const goals = match.goals ?? live?.goals;
  const playing = live?.phase === 'live' || live?.phase === 'extra';
  // In extra time there is no forecast to show: ours are for 90 minutes.
  const probabilities = live?.phase === 'live' ? live.probabilities : match.probabilities;
  const teams = (
    <span className="teams">
      <Team team={home} goals={goals?.home} won={goals?.home > goals?.away} reds={live?.reds?.home} />
      <Team team={away} goals={goals?.away} won={goals?.away > goals?.home} reds={live?.reds?.away} />
    </span>
  );

  if (match.goals) {
    return (
      <li className="match">
        <div className="match-row">
          <span className="time">{live?.label ?? 'FT'}</span>
          {teams}
          <span className="outlook">
            {match.correct === null && (!live || match.lowConfidence)
              ? <span className="muted small">Too little data for a prediction</span>
              : probabilities && <Chances chances={probabilities} />}
          </span>
          {match.correct === true && (
            <span className="hit" title="Our top pick was right">
              <CircleCheck size={18} aria-hidden="true" /><span className="sr-only">Our top pick was right</span>
            </span>
          )}
          {match.correct === false && (
            <span className="miss" title="Our top pick was wrong">
              <CircleX size={18} aria-hidden="true" /><span className="sr-only">Our top pick was wrong</span>
            </span>
          )}
        </div>
      </li>
    );
  }
  return (
    <li className={open ? 'match open' : 'match'}>
      <button type="button" className="match-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={playing ? 'time playing' : 'time'}>
          {!playing && showDate && <span className="day">{formatDate(localDate(match), { month: 'short', day: 'numeric' })}</span>}
          {playing && <span className="live-badge">Live</span>}
          {live ? live.label : kickoffTime(match)}
        </span>
        {teams}
        <span className="outlook">
          {match.lowConfidence
            ? <span className="muted small">Too little data for a firm prediction</span>
            : live?.phase === 'extra'
              ? <span className="muted small">Our predictions cover 90 minutes</span>
              : <Chances chances={probabilities} />}
        </span>
        <ChevronDown className="chevron" size={18} aria-hidden="true" />
      </button>
      {open && <MatchDetails leagueId={leagueId} match={match} />}
    </li>
  );
};

export default MatchRow;
