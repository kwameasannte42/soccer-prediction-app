import React, { useState } from 'react';
import { CircleCheck, Gauge, Landmark, ListOrdered } from 'lucide-react';
import { getAccuracy } from '../services/apiService';
import { percent, useLoad } from '../utils';
import { Failed, Loading } from './Status';

const PERIODS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['season', 'This season']];
const MIN_LEAGUE_MATCHES = 20; // below this a percentage is mostly luck
const FIRST_LEAGUES = 15;

const Record = ({ title, score }) => (
  <div className="record">
    <h3>{title}</h3>
    {score.matches === 0 ? <p className="muted">No finished matches in this period.</p> : (
      <>
        <p className="record-value">{percent(score.correct / score.matches)}</p>
        <p>Right in {score.correct.toLocaleString()} of {score.matches.toLocaleString()} matches</p>
        <p className="muted small">
          Always picking the home team: {percent(score.homeWins / score.matches)}
        </p>
      </>
    )}
  </div>
);

const Versus = ({ market }) => (
  <section className="panel">
    <h3><Landmark size={18} aria-hidden="true" />Against the bookmakers</h3>
    <p className="muted small">
      The {market.matches.toLocaleString()} matches where we have both our forecast and bookmaker odds from before kickoff.
    </p>
    <table className="versus">
      <thead>
        <tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col">Us</th><th scope="col">Bookmakers</th></tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Top pick right</th>
          <td>{percent(market.correct / market.matches)}</td>
          <td>{percent(market.marketCorrect / market.matches)}</td>
        </tr>
        <tr>
          <th scope="row">Error in the percentages<span className="country">Lower is better, 0 is perfect</span></th>
          <td>{market.error.toFixed(3)}</td>
          <td>{market.marketError.toFixed(3)}</td>
        </tr>
      </tbody>
    </table>
    <p className="muted small versus-note">Odds have been saved since November 20, 2026, so earlier matches are not included.</p>
  </section>
);

const AccuracyView = () => {
  const [period, setPeriod] = useState('season');
  const [showAll, setShowAll] = useState(false);
  const { data, failed, retry } = useLoad(getAccuracy, period);

  // Kept in the backend's order, major competitions first. Sorting by score would put the
  // smallest, luckiest samples on top.
  const listed = (data?.leagues ?? []).filter((l) => l.matches >= MIN_LEAGUE_MATCHES);

  return (
    <>
      <div className="toolbar">
        <h2>How we are doing</h2>
        <div className="periods" role="group" aria-label="Period">
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>
          ))}
        </div>
      </div>

      {failed && <Failed what="the results" onRetry={retry} />}
      {!failed && !data && <Loading />}
      {data && (
        <>
          {data.unavailable > 0 && (
            <p className="notice">{data.unavailable} competitions could not be loaded and are not counted.</p>
          )}
          <div className="records">
            <Record title="All competitions" score={data.overall} />
            <Record title="Top 5 leagues" score={data.top5} />
          </div>

          {data.confidence.length > 0 && (
            <section className="panel">
              <h3><Gauge size={18} aria-hidden="true" />Can you trust the percentages?</h3>
              <p className="muted small">
                If they are honest, the bar should reach the line: picks we gave 60% should come true about 60% of the time.
              </p>
              <table className="confidence">
                <thead>
                  <tr><th scope="col">We said</th><th scope="col">Came true</th><th scope="col">Matches</th></tr>
                </thead>
                <tbody>
                  {data.confidence.map((b) => (
                    <tr key={b.from}>
                      <th scope="row">{b.from === 80 ? '80% or more' : `${b.from}–${b.from + 10}%`}</th>
                      <td>
                        <span className="gauge">
                          <span
                            className="gauge-track"
                            aria-hidden="true"
                            title={`Said ${percent(b.said)} on average, came true ${percent(b.correct / b.matches)}`}
                          >
                            <span className="gauge-bar" style={{ width: percent(b.correct / b.matches) }} />
                            <span className="gauge-line" style={{ left: percent(b.said) }} />
                          </span>
                          <b>{percent(b.correct / b.matches)}</b>
                        </span>
                      </td>
                      <td>{b.matches.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="legend small muted" aria-hidden="true">
                <span className="key gauge-bar" />Came true <span className="legend-line" />What we said, on average
              </p>
            </section>
          )}

          {data.market?.matches > 0 && <Versus market={data.market} />}

          {listed.length > 0 && (
            <section className="panel">
              <h3><ListOrdered size={18} aria-hidden="true" />By competition</h3>
              <p className="muted small">Competitions with at least {MIN_LEAGUE_MATCHES} predictions in this period.</p>
              <table className="ranking">
                <thead>
                  <tr>
                    <th scope="col">Competition</th><th scope="col">Right</th>
                    <th scope="col">Home team</th><th scope="col">Matches</th>
                  </tr>
                </thead>
                <tbody>
                  {(showAll ? listed : listed.slice(0, FIRST_LEAGUES)).map((l) => (
                    <tr key={l.id}>
                      <th scope="row">
                        <span className="flag" aria-hidden="true">{l.flag}</span>
                        <span><span className="country">{l.countryName}</span>{l.name}</span>
                      </th>
                      <td><b>{percent(l.correct / l.matches)}</b></td>
                      <td>{percent(l.homeWins / l.matches)}</td>
                      <td>{l.matches}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {listed.length > FIRST_LEAGUES && (
                <button type="button" className="button" onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'Show fewer' : `Show all ${listed.length}`}
                </button>
              )}
            </section>
          )}

          <p className="notice how">
            <CircleCheck size={18} aria-hidden="true" />
            <span>
              Each forecast is worked out using only the matches played before that one, then compared with the real
              score. Matches with too little data for a prediction are not counted.
            </span>
          </p>
        </>
      )}
    </>
  );
};

export default AccuracyView;
