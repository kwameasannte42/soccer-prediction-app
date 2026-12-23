import React from 'react';
import { percent, topPick } from '../utils';

// Home / draw / away split. The numbers beside it carry the same information as text.
const ChanceBar = ({ chances }) => (
  <span className="bar" aria-hidden="true">
    {['home', 'draw', 'away'].map((k) => (
      <span key={k} className={`bar-${k}`} style={{ flexGrow: chances[k] }} />
    ))}
  </span>
);

export const Chances = ({ chances, labels = { home: '1', draw: 'X', away: '2' } }) => {
  const pick = topPick(chances);
  const spoken = { home: 'Home win', draw: 'Draw', away: 'Away win' };
  return (
    <span className="chances">
      <ChanceBar chances={chances} />
      <span className="chance-values">
        {['home', 'draw', 'away'].map((k) => (
          <span key={k} className={k === pick ? 'chance top' : 'chance'}>
            <span className={`key key-${k}`} aria-hidden="true" />
            <span className="chance-label" aria-hidden="true">{labels[k]}</span>
            <span className="sr-only">{spoken[k]} </span>
            {percent(chances[k])}
          </span>
        ))}
      </span>
    </span>
  );
};
