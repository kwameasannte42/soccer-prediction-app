import React, { useEffect, useState } from 'react';
import { getLeagues, getUpcomingMatches, getMatchPrediction } from '../services/apiService';
import PredictionResult from './PredictionResult';
import '../styles/styles.css';

const LeagueOptions = ({ leagues }) =>
  leagues.map((l) => (
    <option key={l.id} value={l.id}>
      {l.hasHistory ? l.name : `${l.country} – ${l.name}`}
    </option>
  ));

const kickoffText = (match) =>
  match.kickoff
    ? new Date(match.kickoff).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : `${match.date} (time to be confirmed)`;

const PredictionForm = () => {
  const [leagues, setLeagues] = useState([]);
  const [league, setLeague] = useState('');
  const [date, setDate] = useState('');
  const [results, setResults] = useState(null); // { league, matches } from the last search
  const [predictions, setPredictions] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getLeagues()
      .then(setLeagues)
      .catch(() => setError('Could not load the leagues. Is the backend running?'));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setPredictions({});
    try {
      setResults({ league, matches: await getUpcomingMatches(league, date) });
    } catch {
      setResults(null);
      setError('Could not load matches. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePredict = async (match) => {
    setError('');
    try {
      const prediction = await getMatchPrediction(results.league, match.home.id, match.away.id);
      setPredictions((prev) => ({ ...prev, [match.id]: prediction }));
    } catch {
      setError('Could not get that prediction. Please try again.');
    }
  };

  const available = leagues.filter((l) => l.fixtures > 0);

  return (
    <>
      <form onSubmit={handleSubmit} className="prediction-form">
        <label htmlFor="league">League</label>
        <select id="league" value={league} onChange={(e) => setLeague(e.target.value)} required>
          <option value="">Select a league</option>
          <optgroup label="Top 5 (history since 1993)">
            <LeagueOptions leagues={available.filter((l) => l.hasHistory)} />
          </optgroup>
          <optgroup label="Other competitions (this season only)">
            <LeagueOptions leagues={available.filter((l) => !l.hasHistory)} />
          </optgroup>
        </select>

        <label htmlFor="date">Date (leave empty for the next fixtures)</label>
        <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

        <button type="submit" disabled={loading}>{loading ? 'Loading...' : 'Show matches'}</button>
      </form>

      {error && <p className="error" role="alert">{error}</p>}
      {results && results.matches.length === 0 && <p>No upcoming matches found.</p>}
      {results && results.matches.length > 0 && (
        <>
          <h2>Upcoming matches</h2>
          <ul>
            {results.matches.map((match) => (
              <li key={match.id} className="match-item">
                <div>
                  <p>{match.home.name} vs {match.away.name}</p>
                  <p className="kickoff">{kickoffText(match)}</p>
                </div>
                {predictions[match.id] ? (
                  <PredictionResult prediction={predictions[match.id]} />
                ) : (
                  <button type="button" onClick={() => handlePredict(match)}>Predict</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
};

export default PredictionForm;
