import React, { useState } from 'react';
import { ChevronDown, Star, Trophy } from 'lucide-react';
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
              {/_CUP_|^UEFA/.test(league.id) && <Trophy className="cup" size={14} aria-hidden="true" />}
            </span>
            <span className="count">{matches.length}<span className="sr-only"> matches</span></span>
            <ChevronDown className="chevron" size={18} aria-hidden="true" />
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
          <Star size={20} strokeWidth={1.75} aria-hidden="true" />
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
