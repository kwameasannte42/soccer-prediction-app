import React, { useCallback } from 'react';
import { Goal, History, Info, Landmark, Radio, Sparkles, Swords, Target, TrendingUp } from 'lucide-react';
import { getMatchPrediction } from '../services/apiService';
import { formatDate, kickoffTime, localDate, percent, topPick, useLoad } from '../utils';
import { Chances } from './ChanceBar';
import Crest from './Crest';
import { Failed } from './Status';

const RESULTS = { W: 'Won', D: 'Drew', L: 'Lost' };

const Form = ({ team }) => (
  <div className="form-row">
    <span className="form-team"><Crest team={team} size={20} />{team.name}</span>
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

const Heading = ({ icon: Icon, children }) => (
  <h4><Icon size={15} aria-hidden="true" />{children}</h4>
);

const Stat = ({ icon: Icon, value, label }) => (
  <div className="stat">
    <Icon size={16} aria-hidden="true" />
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
  const live = match.live?.phase === 'live' && match.live.probabilities ? match.live : null;
  const shown = live?.probabilities ?? probabilities;
  const leader = live ? topPick(shown) : pick;
  const labels = { home: home.name, draw: 'Draw', away: away.name };

  return (
    <div className="details">
      <div className="faceoff">
        <div className={leader === 'home' ? 'side picked' : 'side'}>
          <Crest team={home} size={72} />
          <span>{home.name}</span>
        </div>
        <p className="verdict">
          <span className="eyebrow">{live ? 'Most likely now' : 'Most likely'}</span>
          <strong>{leader === 'draw' ? 'Draw' : `${data[leader].name} win`}</strong>
          <span className="verdict-chance">{percent(shown[leader])}</span>
          <span className="eyebrow">
            {live
              ? `${live.goals.home}–${live.goals.away} (${live.label}), likely to end ${live.likelyScore.home}–${live.likelyScore.away}`
              : `${formatDate(localDate(match), { weekday: 'short', month: 'short', day: 'numeric' })}, ${kickoffTime(match)}`}
          </span>
        </p>
        <div className={leader === 'away' ? 'side picked' : 'side'}>
          <Crest team={away} size={72} />
          <span>{away.name}</span>
        </div>
      </div>
      {data.lowConfidence && (
        <p className="caution"><Info size={16} aria-hidden="true" />Rough guess: at least one of these teams has very few matches on record.</p>
      )}

      <div className="compare">
        {live && (
          <>
            <Heading icon={Radio}>Right now</Heading>
            <Chances chances={live.probabilities} labels={labels} />
          </>
        )}
        <Heading icon={Sparkles}>{live ? 'Our model before kickoff' : 'Our model'}</Heading>
        <Chances chances={probabilities} labels={labels} />
        {market && (
          <>
            <Heading icon={Landmark}>{live ? 'Bookmakers before kickoff' : 'Bookmakers'}</Heading>
            <Chances chances={market} labels={labels} />
          </>
        )}
      </div>

      {live && <p className="muted small before">Before kickoff, we expected:</p>}
      <div className="stats">
        {data.likelyScores.map((s, i) => (
          <Stat
            key={`${s.home}-${s.away}`}
            icon={Target}
            value={`${s.home}–${s.away}`}
            label={`${i === 0 ? 'Top score' : 'Also likely'}, ${percent(s.probability)}`}
          />
        ))}
        <Stat icon={TrendingUp} value={percent(data.over25)} label="3 or more goals" />
        <Stat icon={Goal} value={percent(data.bothScore)} label="Both teams score" />
      </div>

      <div className="columns">
        <section>
          <Heading icon={History}>Last five, newest first</Heading>
          <Form team={home} />
          <Form team={away} />
        </section>
        <section>
          <Heading icon={Swords}>Previous meetings</Heading>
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
