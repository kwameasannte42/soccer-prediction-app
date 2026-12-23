import React, { useState } from 'react';
import MatchRow from './MatchRow';

const LeagueCard = ({ league, matches, startOpen, favourite, onFavourite, showDate }) => {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="league">
      <header className="league-head">
        <h3>
          <button type="button" className="league-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="flag" aria-hidden="true">{league.flag}</span>
            <span className="league-name">
              <span className="country">{league.countryName}</span>
              {league.name}
            </span>
            <span className="count">{matches.length}<span className="sr-only"> matches</span></span>
            <span className="chevron" aria-hidden="true" />
          </button>
        </h3>
        <button
          type="button"
          className={favourite ? 'star on' : 'star'}
          aria-pressed={favourite}
          aria-label={`Keep ${league.countryName} ${league.name} at the top`}
          title="Keep at the top"
          onClick={() => onFavourite(league.id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.8l-5.3 2.9 1.1-5.9L3.5 9.7l5.9-.8z" />
          </svg>
        </button>
      </header>
      {open && (
        <ul className="matches">
          {matches.map((m) => <MatchRow key={m.id} leagueId={league.id} match={m} showDate={showDate} />)}
        </ul>
      )}
    </section>
  );
};

export default LeagueCard;
