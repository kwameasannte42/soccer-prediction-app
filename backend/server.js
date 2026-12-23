const express = require('express');
const cors = require('cors');
const { getLeagues, getLeague, upcoming, matchesOn, accuracy, predictMatch, liveMatches } = require('./src/predictions');

const app = express();
app.use(cors());

// Sends unexpected failures (usually a data source being down) to the error handler.
const route = (handler) => (req, res, next) => handler(req, res).catch(next);

async function findLeague(req, res) {
  const league = await getLeague(String(req.query.league ?? ''));
  if (!league) res.status(404).json({ error: 'Unknown league' });
  return league;
}

app.get('/leagues', route(async (req, res) => {
  res.json(await getLeagues());
}));

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const isTimeZone = (timeZone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
};

// Every league's matches on one day, in the visitor's time zone.
app.get('/day', route(async (req, res) => {
  const date = String(req.query.date ?? '');
  const tz = String(req.query.tz || 'UTC');
  if (!isDate(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  if (!isTimeZone(tz)) return res.status(400).json({ error: 'Unknown time zone' });
  res.json(await matchesOn(date, tz));
}));

// Scores and updated chances for matches in progress or finished since the daily refresh.
app.get('/live', route(async (req, res) => {
  res.json(await liveMatches());
}));

// How this season's forecasts compared with results; ?days=30 limits it to recent matches.
app.get('/accuracy', route(async (req, res) => {
  const { days } = req.query;
  if (days !== undefined && !/^[1-9]\d{0,2}$/.test(days)) {
    return res.status(400).json({ error: 'days must be a number from 1 to 999' });
  }
  const since = days && new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  res.json(await accuracy(since));
}));

// Upcoming matches: one date, or the next 20 when no date is given.
app.get('/matches', route(async (req, res) => {
  const date = req.query.date || null;
  if (date && !isDate(String(date))) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  }
  const league = await findLeague(req, res);
  if (league) res.json({ matches: upcoming(league, date, new Date().toISOString().slice(0, 10)) });
}));

app.get('/prediction', route(async (req, res) => {
  const league = await findLeague(req, res);
  if (!league) return;
  const prediction = predictMatch(league, req.query.home, req.query.away);
  if (!prediction) return res.status(404).json({ error: 'Unknown teams for this league' });
  res.json(prediction);
}));

app.use((error, req, res, next) => {
  console.error(error);
  res.status(502).json({ error: 'Football data is unavailable right now' });
});

if (require.main === module) {
  const port = process.env.PORT || 5001;
  app.listen(port, () => {
    console.log(`Prediction server running on port ${port}`);
    // Load every league now so the first visitor does not wait for all of them.
    const started = Date.now();
    matchesOn(new Date().toISOString().slice(0, 10), 'UTC')
      .then(({ unavailable }) =>
        console.log(`Leagues loaded in ${Date.now() - started} ms, ${unavailable} unavailable`))
      .catch((error) => console.error('Could not preload leagues:', error.message));
  });
}

module.exports = app;
