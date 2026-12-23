// Matches this season's teams to ESPN's crests and writes src/logos.json.
//   node scripts/build-logos.js            rebuild (run once a season, or after adding aliases)
//   node scripts/build-logos.js --review   also print every match that was not an exact name
// Teams are only matched within their own country, so a shared name cannot borrow a crest.
// logo-overrides.json fixes individual teams, by country or competition: the ESPN name to
// use, or null for "no crest".
const fs = require('fs');
const path = require('path');
const { loadLeagues, loadHistory, loadCurrent } = require('../src/sources');
const { normalise } = require('../src/teams');
const overrides = require('./logo-overrides.json');

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const COUNTRIES = {
  ENG: 'eng.1 eng.2 eng.3 eng.4 eng.5 eng.league_cup eng.trophy eng.fa',
  ESP: 'esp.1 esp.2 esp.copa_del_rey', GER: 'ger.1 ger.2 ger.dfb_pokal',
  ITA: 'ita.1 ita.2 ita.coppa_italia', FRA: 'fra.1 fra.2 fra.coupe_de_france',
  NED: 'ned.1 ned.2 ned.cup', POR: 'por.1 por.taca.portugal', SCO: 'sco.1 sco.2 sco.3 sco.4 sco.cis sco.tennents',
  BEL: 'bel.1', TUR: 'tur.1', GRE: 'gre.1', AUT: 'aut.1', DEN: 'den.1', NOR: 'nor.1', SWE: 'swe.1', SUI: 'sui.1',
  RUS: 'rus.1', CYP: 'cyp.1', ISR: 'isr.1', ROU: 'rou.1', WAL: 'wal.1', USA: 'usa.1 usa.usl.1 usa.usl.l1',
  MEX: 'mex.1 mex.2', BRA: 'bra.1 bra.2', ARG: 'arg.1 arg.2', CHI: 'chi.1', COL: 'col.1', ECU: 'ecu.1', PER: 'per.1',
  BOL: 'bol.1', CRC: 'crc.1', JPN: 'jpn.1', CHN: 'chn.1', AUS: 'aus.1', IND: 'ind.1', IDN: 'idn.1', THA: 'tha.1',
  SAU: 'ksa.1', RSA: 'rsa.1', NGA: 'nga.1', GHA: 'gha.1',
  UEFA: 'uefa.champions uefa.europa uefa.europa.conf uefa.nations',
};

// Words that do not tell clubs apart, dropped only for the looser second pass.
const FILLER = new Set('club de cd ca cp ud sd rc rcd as ss us ssc sv vfb vfl tsv tsg fsv 1 04 05 07 96 98 1846 1860 calcio futbol football city town united and'.split(' '));
const loose = (name) => normalise(name).split('-').filter((w) => !FILLER.has(w));
// Youth and reserve sides wear the club's crest.
const parent = (name) => name.replace(/\s+(U2[0-3]|B|C|II)$/, '').replace(/\bUtd\b/, 'United');

// The ESPN list for exactly this league, if there is one. Only there is a loose match safe:
// anywhere else "Oxford City" would happily become Oxford United.
function rosterSlug(id, country) {
  const special = {
    UEFA_1_champions_league: 'uefa.champions', UEFA_1_europa_league: 'uefa.europa',
    UEFA_1_conference_league: 'uefa.europa.conf', USA_2_usl_championship: 'usa.usl.1',
  }[id.replace(/-/g, '_')];
  if (special) return special;
  const code = COUNTRIES[country]?.split('.')[0];
  const slug = `${code}.${id.split('_')[1]}`;
  return COUNTRIES[country]?.split(' ').includes(slug) ? slug : null;
}

async function espnTeams(slugs) {
  const lists = await Promise.all(slugs.split(' ').map(async (slug) => {
    const res = await fetch(`${ESPN}/${slug}/teams?limit=1000`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${slug}: ${res.status}`);
    const teams = (await res.json()).sports?.[0]?.leagues?.[0]?.teams ?? [];
    return teams.map(({ team }) => ({ ...team, slug }));
  }));
  const byId = new Map();
  for (const t of lists.flat().filter((x) => x.logos?.length)) {
    if (!byId.has(t.id)) byId.set(t.id, { ...t, slugs: new Set() });
    byId.get(t.id).slugs.add(t.slug);
  }
  return [...byId.values()].map((t) => ({
    id: Number(t.id),
    slugs: t.slugs,
    label: t.displayName,
    names: [...new Set([t.displayName, t.shortDisplayName, t.nickname, t.name, t.location]
      .filter((n) => n && loose(n).length))], // "United" alone names nobody
  }));
}

const only = (list) => (new Set(list.map((t) => t.id)).size === 1 ? list[0] : null);

function findCrest(names, pool, roster) {
  const wanted = new Set(names.map(normalise));
  const exact = only(pool.filter((t) => wanted.has(normalise(t.label)))) ??
    only(pool.filter((t) => t.names.some((n) => wanted.has(normalise(n)))));
  if (exact || !roster.length) return exact && { team: exact, exact: true };
  for (const name of names) {
    const a = loose(name);
    if (!a.length) continue;
    const near = only(roster.filter((t) => {
      const b = loose(t.label);
      return b.length > 0 && (a.every((w) => b.includes(w)) || b.every((w) => a.includes(w)));
    }));
    if (near) return { team: near, exact: false };
  }
  return null;
}

async function main() {
  const review = process.argv.includes('--review');
  const { leagues } = await loadLeagues();
  const pools = Object.fromEntries(
    await Promise.all(Object.entries(COUNTRIES).map(async ([c, slugs]) => [c, await espnTeams(slugs)]))
  );
  const out = {};
  await Promise.all(leagues.map(async ({ id, country }) => {
    const pool = pools[country] ?? [];
    const slug = rosterSlug(id, country);
    const roster = pool.filter((t) => t.slugs.has(slug));
    const [history, { results, fixtures }] = await Promise.all([loadHistory(id), loadCurrent(id)]);
    const names = new Map();
    for (const m of [...results, ...fixtures]) {
      for (const [t, n] of [[m.home, m.homeName], [m.away, m.awayName]]) {
        names.set(t, (names.get(t) ?? new Set()).add(n));
      }
    }
    for (const m of history) names.get(m.home)?.add(m.homeName);

    const found = {};
    const missing = [];
    const loosely = [];
    for (const [team, spellings] of names) {
      const fixed = overrides[id]?.[team] ?? overrides[country]?.[team];
      const blocked = overrides[id]?.[team] === null;
      let hit = null;
      if (fixed && !blocked) {
        hit = { team: pool.find((t) => t.label === fixed), exact: true };
        if (!hit.team) throw new Error(`Override for ${team}: ESPN has no "${fixed}"`);
      } else if (!blocked) {
        // The main club first: ESPN also lists some youth sides, often without a crest.
        hit = findCrest([...spellings].map(parent), pool, []) ?? findCrest([...spellings], pool, roster);
      }
      if (!hit) missing.push([...spellings][0]);
      else {
        found[team] = hit.team.id;
        if (!hit.exact) loosely.push(`${[...spellings][0]} -> ${hit.team.label}`);
      }
    }
    // Two teams in one competition cannot share a crest: at least one match is wrong.
    const owners = {};
    for (const [team, crest] of Object.entries(found)) (owners[crest] ??= []).push(team);
    const shared = Object.values(owners).filter((o) => o.length > 1);
    for (const team of shared.flat()) delete found[team];
    if (Object.keys(found).length) out[id] = found;
    if (review && pool.length) {
      console.log(`${id}: ${Object.keys(found).length}/${names.size}` +
        (loosely.length ? `\n  loose: ${loosely.join('; ')}` : '') +
        (shared.length ? `\n  SHARED (dropped): ${shared.map((o) => o.join(' = ')).join('; ')}` : '') +
        (missing.length ? `\n  missing: ${missing.slice(0, 12).join(', ')}` : ''));
    }
  }));

  const lines = Object.keys(out).sort().map((id) => {
    const sorted = Object.fromEntries(Object.entries(out[id]).sort(([a], [b]) => a.localeCompare(b)));
    return `  ${JSON.stringify(id)}: ${JSON.stringify(sorted)}`;
  });
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'logos.json'), `{\n${lines.join(',\n')}\n}\n`);
  console.log(`${Object.values(out).reduce((n, l) => n + Object.keys(l).length, 0)} crests in ${lines.length} competitions`);
}

main().catch((e) => { console.error(e); process.exit(1); });
