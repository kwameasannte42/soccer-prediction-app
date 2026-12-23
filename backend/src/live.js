// Live scores, and win/draw/loss chances for a match in progress.
// ESPN is asked first: one request covers every competition and it is seconds old.
// worldcup26.ir serves the same format for about 35 competitions and is the backup.
const { outcomes } = require('./model');

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?limit=1000&dates=';
const BACKUP = 'https://worldcup26.ir/get/soccer';
const FRESH_MS = 20 * 1000;
const BACKUP_FRESH_MS = 60 * 1000; // its own cache time; it also allows only 120 requests a minute
const SETTLED_MS = 10 * 60 * 1000; // a day whose matches are all over
const HOUR = 3600000;

// Share of a match's goals still to come after each minute, and after each minute of
// second-half stoppage time. Measured on 33,547 goals from August to December 2026.
const GOALS_LEFT = [[0, 1], [15, 0.87], [30, 0.733], [40, 0.638], [45, 0.557], [60, 0.394], [75, 0.232], [85, 0.123], [90, 0.064]];
const STOPPAGE_LEFT = [0.064, 0.053, 0.041, 0.03, 0.021, 0.013, 0.008];
// Scoring rate a man down and a man up, compared with eleven against eleven (same matches).
const MAN_DOWN = 0.55;
const MAN_UP = 1.6;

function goalsLeft({ minute, stoppage }) {
  if (minute >= 90) return STOPPAGE_LEFT[Math.min(stoppage, STOPPAGE_LEFT.length - 1)];
  const i = GOALS_LEFT.findIndex(([m]) => m > minute);
  const [m0, s0] = GOALS_LEFT[i - 1];
  const [m1, s1] = GOALS_LEFT[i];
  return s0 + ((s1 - s0) * (minute - m0)) / (m1 - m0);
}

// `expectedGoals` is the pre-match forecast. Only goals still to come are uncertain, so it is
// scaled down to the time left and added to the current score.
function liveChances(expectedGoals, { goals, reds, clock }, rho) {
  const left = goalsLeft(clock);
  const extra = Math.max(-2, Math.min(2, reds.away - reds.home)); // players more than the away side
  const factor = (n) => (n < 0 ? MAN_DOWN ** -n : MAN_UP ** n);
  return outcomes(
    expectedGoals.home * left * factor(extra),
    expectedGoals.away * left * factor(-extra),
    rho,
    goals
  );
}

const OFF = { STATUS_POSTPONED: 'Postponed', STATUS_CANCELED: 'Cancelled', STATUS_ABANDONED: 'Abandoned', STATUS_SUSPENDED: 'Suspended' };

// One scoreboard event as the app needs it, or null before kickoff and when incomplete.
// phase: 'live', 'extra' (extra time or penalties), 'finished' or 'off'.
function parseEvent(event) {
  const comp = event.competitions?.[0];
  const status = event.status ?? comp?.status;
  const side = (s) => comp?.competitors?.find((c) => c.homeAway === s);
  const [home, away] = [side('home'), side('away')];
  if (!status?.type || !home || !away) return null;
  const match = { home: Number(home.team.id), away: Number(away.team.id), kickoff: Date.parse(event.date) };
  const { name, state } = status.type;
  if (OFF[name]) return { ...match, phase: 'off', label: OFF[name] };
  if (state !== 'in' && !(state === 'post' && status.type.completed)) return null;

  const goals = { home: parseInt(home.score, 10), away: parseInt(away.score, 10) };
  if (Number.isNaN(goals.home) || Number.isNaN(goals.away)) return null;
  const reds = { home: 0, away: 0 };
  for (const d of comp.details ?? []) {
    if (!d.redCard) continue;
    if (d.team?.id === home.team.id) reds.home += 1;
    else if (d.team?.id === away.team.id) reds.away += 1;
  }
  const found = { ...match, goals, reds };
  if (state === 'post') {
    const label = /PEN/.test(name) ? 'Pens' : name === 'STATUS_FULL_TIME' ? 'FT' : 'AET';
    return { ...found, phase: 'finished', label };
  }
  if (/PEN|SHOOTOUT/.test(name)) return { ...found, phase: 'extra', label: 'Pens' };
  if (status.period > 2) return { ...found, phase: 'extra', label: 'Extra time' };
  if (name === 'STATUS_HALFTIME') return { ...found, phase: 'live', label: 'HT', clock: { minute: 45, stoppage: 0 } };
  const [, minute, stoppage] = String(status.displayClock ?? '').match(/^(\d+)'?(?:\+(\d+))?/) ?? [];
  if (minute === undefined) return null;
  return {
    ...found,
    phase: 'live',
    label: stoppage ? `${minute}+${stoppage}'` : `${minute}'`,
    clock: { minute: Number(minute), stoppage: Number(stoppage ?? 0) },
  };
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

async function backupEvents(day) {
  const { leagues } = await getJson(`${BACKUP}/leagues?available=true`);
  const boards = await Promise.allSettled(
    leagues.map((l) => getJson(`${BACKUP}/${encodeURIComponent(l.slug)}/scoreboard?dates=${day}`))
  );
  const answered = boards.filter((b) => b.status === 'fulfilled');
  if (!answered.length) throw new Error('worldcup26.ir returned no scoreboards');
  return answered.flatMap((b) => b.value.events ?? []);
}

// Shares one request between visitors, and drops it once stale or failed.
const cache = new Map();
function shared(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

// ESPN files matches under the US Eastern date they kick off on.
const easternDay = (time) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(time)).replaceAll('-', '');

async function liveEvents(now = Date.now()) {
  const today = easternDay(now);
  const yesterday = easternDay(now - 24 * HOUR);
  const stillPlaying = easternDay(now - 4 * HOUR) === yesterday;
  let source = 'espn';
  let days;
  try {
    days = await Promise.all([
      shared(`espn${today}`, FRESH_MS, () => getJson(ESPN + today)),
      shared(`espn${yesterday}`, stillPlaying ? FRESH_MS : SETTLED_MS, () => getJson(ESPN + yesterday)),
    ]);
    days = days.map((d) => d.events ?? []);
  } catch (error) {
    console.error('ESPN live scores unavailable, using the backup:', error.message);
    source = 'worldcup26.ir';
    const wanted = stillPlaying ? [today, yesterday] : [today];
    days = await Promise.all(wanted.map((d) => shared(`backup${d}`, BACKUP_FRESH_MS, () => backupEvents(d))));
  }
  for (const key of cache.keys()) if (!key.endsWith(today) && !key.endsWith(yesterday)) cache.delete(key);
  return { source, events: days.flat().map(parseEvent).filter(Boolean) };
}

module.exports = { goalsLeft, liveChances, parseEvent, liveEvents };
