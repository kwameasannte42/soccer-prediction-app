// Local backend during development, hosted backend in production builds.
const API_URL =
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://soccer-prediction-app-backend.onrender.com'
    : 'http://localhost:5001');

async function get(path, params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_URL}${path}${query ? `?${query}` : ''}`);
  if (!res.ok) throw new Error(`${path} failed with ${res.status}`);
  return res.json();
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const getLeagues = async () => (await get('/leagues')).leagues;
export const getDay = (date) => get('/day', { date, tz: timeZone() });
export const getLive = async () => (await get('/live')).matches;
export const getAccuracy = (days) => get('/accuracy', days === 'season' ? {} : { days });
export const getUpcomingMatches = async (league) => (await get('/matches', { league })).matches;
export const getMatchPrediction = (league, home, away) => get('/prediction', { league, home, away });
