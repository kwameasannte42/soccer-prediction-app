import axios from 'axios';

// Local backend during development, hosted backend in production builds.
const API_URL =
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://soccer-prediction-app-backend.onrender.com'
    : 'http://localhost:5001');

const get = async (path, params) => (await axios.get(`${API_URL}${path}`, { params })).data;

export const getLeagues = async () => (await get('/leagues')).leagues;

// Without a date, returns the next 20 fixtures.
export const getUpcomingMatches = async (league, date) =>
  (await get('/matches', { league, date: date || undefined })).matches;

export const getMatchPrediction = (league, home, away) => get('/prediction', { league, home, away });
