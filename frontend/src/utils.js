import { useCallback, useEffect, useState } from 'react';

export const percent = (x) => `${Math.round(x * 100)}%`;

// Calendar dates are handled as YYYY-MM-DD strings in the visitor's own time zone.
export const toDateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const fromDateKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const addDays = (key, days) => {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
};

export const formatDate = (key, options) => fromDateKey(key).toLocaleDateString([], options);

export const kickoffTime = (match) =>
  match.kickoff
    ? new Date(match.kickoff).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : 'TBC';

export const localDate = (match) => (match.kickoff ? toDateKey(new Date(match.kickoff)) : match.date);

// "sao paulo" finds "São Paulo".
export const searchable = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export const topPick = (chances) =>
  ['home', 'draw', 'away'].reduce((a, b) => (chances[b] > chances[a] ? b : a));

// Loads data for `key`, ignoring answers that arrive after the key has changed.
export function useLoad(load, key) {
  const [state, setState] = useState({ key: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState({ key });
    load(key).then(
      (data) => current && setState({ key, data }),
      () => current && setState({ key, failed: true })
    );
    return () => { current = false; };
  }, [load, key, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const fresh = state.key === key ? state : {};
  return { data: fresh.data, failed: Boolean(fresh.failed), retry };
}

const LIVE_EVERY = 30 * 1000;
const LIVE_EXPIRES = 3 * 60 * 1000; // an old score is worse than none
const NO_LIVE = new Map();

// Matches in progress by league and match id, refreshed while the page is being looked at.
export function useLive(load, enabled) {
  const [live, setLive] = useState(NO_LIVE);
  useEffect(() => {
    if (!enabled) {
      setLive(NO_LIVE);
      return undefined;
    }
    let current = true;
    let updated = 0;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const matches = await load();
        if (!current) return;
        updated = Date.now();
        setLive(new Map(matches.map((m) => [`${m.league}|${m.id}`, m])));
      } catch {
        if (current && Date.now() - updated > LIVE_EXPIRES) setLive(NO_LIVE);
      }
    };
    refresh();
    const timer = setInterval(refresh, LIVE_EVERY);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, enabled]);
  return live;
}

// Adds the live state to a fixture. One that has ended then looks like any other result.
export function withLive(leagueId, match, live) {
  const now = match.goals ? null : live.get(`${leagueId}|${match.id}`);
  if (!now) return match;
  return now.phase === 'finished'
    ? { ...match, live: now, goals: now.goals, correct: now.correct }
    : { ...match, live: now };
}

// Remembers a value between visits; still works when storage is blocked.
export function useStored(name, initial) {
  const [value, setValue] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(name)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(name, JSON.stringify(value));
    } catch { /* private browsing */ }
  }, [name, value]);
  return [value, setValue];
}
