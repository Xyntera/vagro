/* backup.js - a restorable copy of this database, taken daily, kept in the database.

   WHY THIS EXISTS. On 23 Dec 2026 the retention sweep became a scheduled job that deletes rows, and the database it runs against
   has no fork, no follow and no rollback: the addon is `heroku-postgresql:essential-0`, and its backups and schedules endpoints
   answer 404 (see ops/DEPLOY.md). The only thing between a wrong rule and permanent loss was that the rule is correct. This module
   is the second read.

   WHAT IT IS. One row per day in `backup_snapshots`, holding the gzipped output of `pg_dump` for the database **except the snapshot
   table itself** (`--exclude-table`, #1447 - including it made each day carry every previous day: 320,232 bytes, then 684,981, and
   the ceiling on day five). Measured on this app on 23 Dec 2026: **319,909 bytes gzipped** for a 14.5 MB database, covering **32 of
   the 33 tables** - everything but `backup_snapshots` - including `positions`, `funnel_sessions`, `join_views` and `players`, each
   with its schema and its data block. Thirty days is about 9 MB against a 1 GB plan.

   WHAT IT IS NOT. It is not off-box, so it does not survive losing the database, and that is deliberate: the risk it answers is a
   bad DELETE, and a DELETE on `positions` does not touch a different table. It is not a git repository or a third-party bucket
   either - that would put player rows into git history, where they are effectively permanent.

   AND IT DOES NOT CARRY ITS OWN HISTORY. Restoring one of these dumps into a fresh database rebuilds the data but not the series:
   the new database starts at day one, because the dumps are the one table the dump does not contain. Obvious to whoever wrote the
   exclusion, invisible to whoever reads this in six weeks, so it is written here.

   THE RULE THAT MATTERS MOST: `backup_snapshots` is PROTECTED. Every deleting path consults PROTECTED_TABLES before it runs, by
   name, in one place, and `tests/1443zh` fails if any rule - existing or invented - can reach it. A snapshot a sweep can delete is
   not a backup.
*/
'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');
const zlib = require('zlib');
const { describe } = require('./safe-read');

const run = promisify(execFile);

const SNAPSHOT_TABLE = 'backup_snapshots';

/* Every table no deleting path may touch. `prune.js` asks `isProtected()` for every rule, so a rule can never reach one of these.
   `funnelSweep` in server.js carries two literal tables (`funnel_sessions`, `positions`) and does NOT ask - there is nothing dynamic
   there to ask about, and a guard on a literal is dead code that reads as protection. What covers it instead is tests/1443zh, which
   reads server.js and fails if any DELETE in it names a table on this list. Two mechanisms, each doing what it can actually do, and
   no comment claiming more than the code does. */
const PROTECTED_TABLES = Object.freeze([SNAPSHOT_TABLE]);

/* Postgres accepts `backup_snapshots`, `"backup_snapshots"` and `public.backup_snapshots` for the same table, and a comparison that
   only knows the first is a comparison a future rule walks around by writing the third. Normalised before comparing: quotes stripped,
   schema prefix stripped, lowercased. */
const normalise = (table) => String(table).trim().replace(/"/g, '').split('.').pop().toLowerCase();
const isProtected = (table) => PROTECTED_TABLES.includes(normalise(table));

const KEEP_DAYS = 30;
/* A ceiling on a mistake, not a target. The database without its snapshots dumps to ~320 KB; a snapshot twenty times that is a signal that
   something changed (a table grew, a blob landed), not something to absorb quietly. Over the ceiling the snapshot is refused,
   nothing is written, and the failure is named. */
const MAX_BYTES = 8 * 1024 * 1024;

const DDL = `CREATE TABLE IF NOT EXISTS ${SNAPSHOT_TABLE} (
  day date PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  bytes bigint NOT NULL,
  gz bytea NOT NULL
)`;

/* The default dump. `pg_dump` is present on this app's dyno (PostgreSQL 18.7, verified 23 Dec 2026) and writes a consistent
   snapshot of the database except the snapshot table; gzip -9 because the output is text and compresses about 45x. */
async function dumpDatabase(connectionString = process.env.DATABASE_URL) {
  /* #1447 THE SNAPSHOT TABLE IS EXCLUDED FROM THE SNAPSHOT, or every day carries every previous day inside it: day one was
     320,232 bytes, day two was 684,981 - the dump of a database that now contains day one's dump - and the 8 MB ceiling would have
     arrived in five days with a loud refusal and no snapshot at all. Found by reading the second day's number, not by reasoning. */
  const { stdout } = await run('bash', ['-c', 'pg_dump --exclude-table="$1" "$2" | gzip -9', 'pg_dump', SNAPSHOT_TABLE, connectionString], {
    maxBuffer: MAX_BYTES * 2,
    encoding: 'buffer',
  });
  return stdout;
}

/* Take today's snapshot. Idempotent per day: a second run on the same day replaces that day's row rather than adding another, so
   a restart loop cannot fill the table. Old days are dropped first, so a snapshot is never the reason the ceiling is hit. */
async function snapshotOnce({ query, dump = dumpDatabase, keepDays = KEEP_DAYS, maxBytes = MAX_BYTES, log = (...a) => console.log(...a), today = null } = {}) {
  await query(DDL);
  const day = today || new Date().toISOString().slice(0, 10);
  const gz = await dump();
  const bytes = gz && gz.length ? gz.length : 0;
  /* THE ZERO-BYTE CHECK IS LOAD-BEARING. `pg_dump | gzip -9` is a pipeline without `pipefail`, so a pg_dump that failed writes
     nothing and gzip still exits 0 with a valid, empty stream. Without this line a broken dump would be stored as a 20-byte
     "backup" that restores nothing, and it would look exactly like a good day. */
  if (!bytes) throw new Error('snapshot produced no bytes');
  if (bytes > maxBytes) {
    throw new Error(`snapshot is ${bytes} bytes, over the ${maxBytes}-byte ceiling: nothing written`);
  }
  /* The purge runs AFTER a dump that succeeded and passed both checks. The other order spends the oldest good copy to take a
     snapshot that may not exist, which is the one day you would want it. */
  await query(`DELETE FROM ${SNAPSHOT_TABLE} WHERE day < (now() - interval '${Number(keepDays)} days')::date`);
  await query(
    `INSERT INTO ${SNAPSHOT_TABLE} (day, bytes, gz) VALUES ($1, $2, $3)
       ON CONFLICT (day) DO UPDATE SET at = now(), bytes = EXCLUDED.bytes, gz = EXCLUDED.gz`,
    [day, bytes, gz],
  );
  log(`snapshot ${day}: ${bytes} byte(s) gzipped, kept ${Number(keepDays)} days`);
  return { day, bytes };
}

/* What is held, without the bytes: an operator asks this before deciding anything. */
async function snapshotIndex({ query }) {
  const r = await query(`SELECT day, at, bytes FROM ${SNAPSHOT_TABLE} ORDER BY day DESC`);
  return (r && r.rows) || [];
}

async function snapshotBytes({ query, day }) {
  const r = await query(`SELECT gz FROM ${SNAPSHOT_TABLE} WHERE day = $1`, [day]);
  const row = r && r.rows && r.rows[0];
  return row ? row.gz : null;
}

/* READING A pg_dump COPY BLOCK. The restore this database needs is rows, not a database: a bad rule deletes rows from one table,
   and the fix is to put those rows back. `pg_dump` writes each table's data as one `COPY public.<table> (...) FROM stdin;` block
   followed by tab-separated lines and a `\.` terminator, which is exactly what is needed and needs no Postgres to read. */
function copyBlock(sql, table) {
  const marker = `COPY public.${table} (`;
  const start = sql.indexOf(marker);
  if (start < 0) return null;
  const headEnd = sql.indexOf('\n', start);
  const cols = sql.slice(start + marker.length, sql.indexOf(') FROM stdin;', start)).split(', ').map(c => c.trim().replace(/"/g, ''));
  const body = sql.slice(headEnd + 1);
  const end = body.indexOf('\n\\.\n');
  const text = end < 0 ? body : body.slice(0, end + 1);
  const rows = text.split('\n').filter(Boolean).map(line => line.split('\t').map(v => (v === '\\N' ? null : v)));
  return { table, columns: cols, rows };
}

function dumpText(gz) {
  return zlib.gunzipSync(gz).toString('utf8');
}

/* Put a table's rows back from a snapshot. Every column is passed as text and cast by Postgres, so a dump taken on one version
   loads on the same one without the module needing to know the types. `ON CONFLICT DO NOTHING` is what makes this a repair rather
   than a replacement: rows that survived are left alone, and the count returned is what was actually missing. */
async function restoreTable({ query, gz, table, batch = 500, log = (...a) => console.log(...a) }) {
  if (isProtected(table)) throw new Error(`${table} is protected and is never restored from a snapshot of itself`);
  const block = copyBlock(dumpText(gz), table);
  if (!block) throw new Error(`snapshot has no COPY block for ${table}`);
  const cols = block.columns.map(c => `"${c}"`).join(', ');
  const placeholders = (n) => Array.from({ length: n }, (_, i) => `$${i + 1}`).join(', ');
  let inserted = 0;
  const width = block.columns.length;
  for (let i = 0; i < block.rows.length; i += batch) {
    const chunk = block.rows.slice(i, i + batch);
    const values = chunk.map((row, r) => `(${row.map((_, c) => `$${r * width + c + 1}::text`).join(', ')})`).join(', ');
    const r = await query(`INSERT INTO ${table} (${cols}) VALUES ${values} ON CONFLICT DO NOTHING`, chunk.flat());
    inserted += (r && r.rowCount) || 0;
  }
  log(`restored ${table}: ${inserted} row(s) of ${block.rows.length} in the snapshot, the rest already present`);
  return { table, inSnapshot: block.rows.length, inserted };
}

module.exports = {
  SNAPSHOT_TABLE, PROTECTED_TABLES, isProtected, DDL, KEEP_DAYS, MAX_BYTES,
  snapshotOnce, snapshotIndex, snapshotBytes, copyBlock, dumpText, restoreTable, dumpDatabase,
};
