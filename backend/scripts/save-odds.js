// Adds today's published odds to an archive file. Run daily by .github/workflows/save-odds.yml.
//   node scripts/save-odds.js path/to/odds.csv
const fs = require('fs');
const { loadLeagues, matchdayCsv } = require('../src/sources');
const { parseArchive, addOdds, formatArchive } = require('../src/oddsArchive');

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: node scripts/save-odds.js path/to/odds.csv');
  const archive = parseArchive(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  const before = archive.size;
  const { leagues } = await loadLeagues();
  let published = 0;
  await Promise.all(leagues.map(async ({ id }) => {
    const rows = await matchdayCsv(id, 'odds_fixtures');
    published += rows.length;
    addOdds(archive, id, rows);
  }));
  // Fail loudly, so GitHub sends an email, if the source stops publishing odds.
  if (!published) throw new Error('open-matchday published no odds at all');
  fs.writeFileSync(file, formatArchive(archive));
  console.log(`${published} published, ${archive.size - before} new, ${archive.size} saved`);
}

main().catch((e) => { console.error(e); process.exit(1); });
