import React from 'react';

const percent = (x) => `${Math.round(x * 100)}%`;

const Chances = ({ label, chances, home, away }) => (
  <div className="chances">
    <p className="chances-label">{label}</p>
    <div className="chances-bar" aria-hidden="true">
      <span className="bar-home" style={{ width: percent(chances.home) }} />
      <span className="bar-draw" style={{ width: percent(chances.draw) }} />
      <span className="bar-away" style={{ width: percent(chances.away) }} />
    </div>
    <p className="chances-values">
      <span>{home} {percent(chances.home)}</span>
      <span>Draw {percent(chances.draw)}</span>
      <span>{away} {percent(chances.away)}</span>
    </p>
  </div>
);

const Form = ({ team }) => (
  <p>
    {team.name}:{' '}
    {team.form.length === 0 && 'no matches yet'}
    {team.form.map((m) => (
      <span
        key={`${m.date}-${m.home.id}`}
        className={`form form-${m.result}`}
        title={`${m.date}: ${m.home.name} ${m.goals.home}-${m.goals.away} ${m.away.name}`}
      >
        {m.result}
      </span>
    ))}
  </p>
);

const PredictionResult = ({ prediction }) => {
  const { home, away, pick, probabilities, market, likelyScores, headToHead, trainedOn } = prediction;
  const pickName = pick === 'draw' ? 'Draw' : prediction[pick].name;

  return (
    <div className="prediction-result">
      <p className="pick">
        Most likely: <strong>{pickName}</strong> ({percent(probabilities[pick])})
      </p>
      {prediction.lowConfidence && (
        <p className="low-confidence">Low confidence: too few matches on record for at least one team.</p>
      )}

      <Chances label="Our model" chances={probabilities} home={home.name} away={away.name} />
      {market && <Chances label="Bookmakers" chances={market} home={home.name} away={away.name} />}

      <p>
        Likely scores: {likelyScores.map((s) => `${s.home}-${s.away} (${percent(s.probability)})`).join(', ')}
      </p>
      <p>
        Over 2.5 goals: {percent(prediction.over25)} · Both teams score: {percent(prediction.bothScore)}
      </p>

      <h3>Recent form (newest first)</h3>
      <Form team={home} />
      <Form team={away} />

      <h3>Head to head</h3>
      {headToHead.length === 0 && <p>No previous meetings on record.</p>}
      {headToHead.map((m) => (
        <p key={`${m.date}-${m.home.id}`}>
          {m.date}: {m.home.name} {m.goals.home}-{m.goals.away} {m.away.name}
        </p>
      ))}

      <p className="trained-on">
        Based on {trainedOn.matches.toLocaleString()} matches since {trainedOn.since}.
      </p>
    </div>
  );
};

export default PredictionResult;
