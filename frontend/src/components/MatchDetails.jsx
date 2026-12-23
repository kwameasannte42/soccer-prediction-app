import React, { useCallback } from 'react';
import { getMatchPrediction } from '../services/apiService';
import { formatDate, percent, useLoad } from '../utils';
import { Chances } from './ChanceBar';
import { Failed } from './Status';

const RESULTS = { W: 'Won', D: 'Drew', L: 'Lost' };

const Form = ({ team }) => (
  <div className="form-row">
    <span className="form-team">{team.name}</span>
    {team.form.length === 0 && <span className="muted">No matches yet</span>}
    <span className="form-list">
      {team.form.map((m) => {
        const text = `${RESULTS[m.result]}: ${m.home.name} ${m.goals.home}–${m.goals.away} ${m.away.name}, ${m.date}`;
        return (
          <span key={`${m.date}${m.home.id}`} className={`form form-${m.result}`} title={text}>
            <span aria-hidden="true">{m.result}</span>
            <span className="sr-only">{text}</span>
          </span>
        );
      })}
    </span>
  </div>
);

const Stat = ({ value, label }) => (
  <div className="stat">
    <span className="stat-value">{value}</span>
    <span className="stat-label">{label}</span>
  </div>
);

const MatchDetails = ({ leagueId, match }) => {
  const load = useCallback(
    () => getMatchPrediction(leagueId, match.home.id, match.away.id),
    [leagueId, match.home.id, match.away.id]
  );
  const { data, failed, retry } = useLoad(load, match.id);
  if (failed) return <Failed what="this prediction" onRetry={retry} />;
  if (!data) return <div className="details-loading skeleton" role="status"><span className="sr-only">Loading</span></div>;

  const { home, away, pick, probabilities, market, headToHead, trainedOn } = data;
  const labels = { home: home.name, draw: 'Draw', away: away.name };

  return (
    <div className="details">
      <p className="verdict">
        <span className="eyebrow">Most likely</span>
        <strong>{pick === 'draw' ? 'Draw' : `${data[pick].name} win`}</strong>
        <span>{percent(probabilities[pick])}</span>
      </p>
      {data.lowConfidence && (
        <p className="caution">Rough guess: at least one of these teams has very few matches on record.</p>
      )}

      <div className="compare">
        <h4>Our model</h4>
        <Chances chances={probabilities} labels={labels} />
        {market && (
          <>
            <h4>Bookmakers</h4>
            <Chances chances={market} labels={labels} />
          </>
        )}
      </div>

      <div className="stats">
        {data.likelyScores.map((s, i) => (
          <Stat
            key={`${s.home}-${s.away}`}
            value={`${s.home}–${s.away}`}
            label={`${i === 0 ? 'Top score' : 'Also likely'}, ${percent(s.probability)}`}
          />
        ))}
        <Stat value={percent(data.over25)} label="3 or more goals" />
        <Stat value={percent(data.bothScore)} label="Both teams score" />
      </div>

      <div className="columns">
        <section>
          <h4>Last five, newest first</h4>
          <Form team={home} />
          <Form team={away} />
        </section>
        <section>
          <h4>Previous meetings</h4>
          {headToHead.length === 0 && <p className="muted">None on record.</p>}
          <ul className="meetings">
            {headToHead.slice(0, 6).map((m) => (
              <li key={`${m.date}${m.home.id}`}>
                <span className="muted">{formatDate(m.date, { month: 'short', year: 'numeric' })}</span>
                <span>{m.home.name} <b>{m.goals.home}–{m.goals.away}</b> {m.away.name}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="muted small">
        Learned from {trainedOn.matches.toLocaleString()} matches in this competition
        {trainedOn.since && ` since ${formatDate(trainedOn.since, { month: 'long', year: 'numeric' })}`}.
      </p>
    </div>
  );
};

export default MatchDetails;
