// Checks the live data for every league: team spellings that still look like duplicates,
// teams with fixtures but no results, and matches lost or left over after merging names.
const { loadLeagues, loadHistory, loadCurrent } = require('../src/sources');

async function main() {
  const { leagues } = await loadLeagues();
  const queue = [...leagues];
  let results = 0, fixtures = 0, failed = 0;
  const worker = async () => {
    for (let l = queue.shift(); l; l = queue.shift()) {
      try {
        const [history, now] = await Promise.all([loadHistory(l.id), loadCurrent(l.id)]);
        results += now.results.length;
        fixtures += now.fixtures.length;
        const known = new Set([...history, ...now.results].flatMap((m) => [m.home, m.away]));
        const notes = [];
        const fresh = [...new Set(now.fixtures.flatMap((m) => [m.home, m.away]))].filter((t) => !known.has(t));
        if (fresh.length && now.results.length) notes.push(`no results for: ${fresh.join(', ')}`);
        // One club playing twice on a day usually means a second spelling.
        const days = new Map();
        for (const m of now.results) for (const t of [m.home, m.away]) {
          const k = `${t} ${m.date}`;
          days.set(k, (days.get(k) ?? 0) + 1);
        }
        const doubles = [...days].filter(([, n]) => n > 1).map(([k]) => k);
        if (doubles.length) notes.push(`${doubles.length} double-booked: ${doubles.slice(0, 4).join('; ')}`);
        if (l.hasHistory) {
          const old = new Set(history.flatMap((m) => [m.home, m.away]));
          const newTeams = [...new Set(now.results.flatMap((m) => [m.home, m.away]))].filter((t) => !old.has(t));
          notes.push(`${history.length} historical matches; not in history: ${newTeams.join(', ') || 'none'}`);
        }
        if (notes.length) console.log(`${l.id}: ${notes.join(' | ')}`);
      } catch (error) {
        failed += 1;
        console.log(`${l.id}: FAILED ${error.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`\n${leagues.length} leagues, ${results} results, ${fixtures} fixtures, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main();
