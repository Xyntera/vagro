/* #1581 MOVE PLAYERS OUT OF A CITY THE CLIENT CANNOT BUILD.

   The server gave every new player `kerala`, and `public/cities.js` has never contained it. A player in that city stood in one
   world while the server held another, and every ping read as a city change the route refuses - they could not take a step.
   The join default is fixed; this is the same repair for the rows that already exist.

   WHAT IT MOVES, and what it does not: only a player whose stored city is missing from cities.js. A player in amsterdam, dubai
   or delhi is in a city the client can build and can walk in it - moving them to the hub would take a working player out of
   their city and call it a fix.

   THE CONDITION IS IN THE STATEMENT, not a list of ids from a query, so running it twice does nothing the second time and the
   set is whatever is true when it runs.

   THE ANCHOR IS CLEARED with the city, because coordinates are per city: a kerala x/z read against a hub spawn is a step the
   movement gate would refuse. Clearing last_x/last_z/last_ts makes the next ping a first point, which is accepted.

   Usage: node scripts/backfill-city.mjs            (counts only, writes nothing)
          node scripts/backfill-city.mjs --apply    (writes) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const APPLY = process.argv.includes('--apply');
const TARGET = 'elysiumhub';

const buildable = [...new Set([...fs.readFileSync(path.join(ROOT, 'public', 'cities.js'), 'utf8')
  .matchAll(/^ {2}([a-z][a-z0-9]*): \{/gm)].map(m => m[1]))];
if (buildable.length < 30) { console.error('refusing: read only ' + buildable.length + ' cities from cities.js'); process.exit(1); }

const url = process.env.DATABASE_URL || (fs.existsSync('/tmp/.dburl') ? fs.readFileSync('/tmp/.dburl', 'utf8').trim() : '');
if (!url) { console.error('no DATABASE_URL'); process.exit(1); }
const { default: pg } = await import('pg');
const c = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
await c.connect();

const where = 'test_marker IS NULL AND city <> ALL($1::text[])';
const before = await c.query(`SELECT city, count(*)::int AS n FROM players WHERE ${where} GROUP BY city ORDER BY n DESC`, [buildable]);
const total = before.rows.reduce((s, r) => s + r.n, 0);
console.log('BEFORE ' + JSON.stringify(before.rows) + ' total=' + total);

if (APPLY && total) {
  const r = await c.query(`UPDATE players SET city = $2, last_x = NULL, last_z = NULL, last_ts = NULL, last_city = NULL, pos = '{}'::jsonb
    WHERE ${where}`, [buildable, TARGET]);
  console.log('MOVED ' + r.rowCount);
}
const after = await c.query(`SELECT count(*)::int AS n FROM players WHERE ${where}`, [buildable]);
console.log('AFTER remaining=' + after.rows[0].n + (APPLY ? '' : ' (dry run: nothing written)'));
await c.end();
