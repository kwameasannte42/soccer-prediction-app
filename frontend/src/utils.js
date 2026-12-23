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
