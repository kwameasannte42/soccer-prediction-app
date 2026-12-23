const aliases = require('./aliases.json');

// Generic club words that sources add or drop freely ("Silkeborg" / "Silkeborg IF").
const CLUB_WORDS = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'fk', 'sk', 'if', 'bk', 'ff']);
const LETTERS = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ı: 'i' };

function normalise(name) {
  const words = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[øæœßłđı]/g, (c) => LETTERS[c])
    .replace(/[.'’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ');
  const core = words.filter((w) => !CLUB_WORDS.has(w));
  return (core.length ? core : words).join('-');
}

// Stable id for a team within one competition, whichever source spelled it.
const teamId = (league, name) => normalise(aliases[league]?.[name] ?? name);

module.exports = { teamId, normalise };
