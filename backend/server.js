const express = require('express');
const cors = require('cors');
const { getLeagues, getLeague, upcoming, predictMatch } = require('./src/predictions');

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

// Upcoming matches: one date, or the next 20 when no date is given.
app.get('/matches', route(async (req, res) => {
  const date = req.query.date || null;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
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
  app.listen(port, () => console.log(`Prediction server running on port ${port}`));
}

module.exports = app;
