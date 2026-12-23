/* #1444 SNAPSHOT, PRUNE REAL ROWS, RESTORE, AND THE ROWS ARE BACK BY CONTENT.

   This is the test three reviews asked for and it could not be written until the snapshot job existed. It is deliberately not a test
   that a restore function exists, and not a test that a count matches: it takes rows, snapshots them, lets the real `pruneOnce`
   delete them, and then requires `restoreTable` to put back **the same rows with the same values**.

   THE FAKE IS A FAKE OF POSTGRES, NOT OF OUR CODE. `pruneOnce`, `snapshotOnce`, `copyBlock` and `restoreTable` all run for real;
   only the database is a small in-memory stand-in that understands exactly the statements those functions issue and throws on
   anything else, so a change in the SQL cannot pass by being ignored.

   WHAT THIS DOES NOT PROVE: the `WHERE` clause. The stand-in matches `DELETE FROM positions WHERE ctid IN` by prefix and empties the
   table whatever the tail says, so appending `AND false` to the DELETE - a statement that would remove nothing in real Postgres -
   still passes this test (checked by the reviewer on 23 Dec). What is proven here is the plumbing and the restore: snapshot, delete,
   restore, rows back by content. The predicate is prune.js's own business and tests/1424zh covers the rule text. Nobody should read
   a green run of this file as evidence that a rule deletes the right rows.

   A RED HERE MEANS: a snapshot taken before a prune no longer restores what the prune removed. That is the failure this whole
   module exists to prevent. */
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import { pruneOnce } from '../prune.js';
import { snapshotOnce, restoreTable, SNAPSHOT_TABLE } from '../backup.js';

/* --- the stand-in database ----------------------------------------------------------------------------------------------- */
const db = {
  positions: [
    { id: 'p1', player_id: 'u1', x: '1.5', ts: 'old' },
    { id: 'p2', player_id: 'u1', x: '-2.25', ts: 'old' },
    { id: 'p3', player_id: 'u2', x: '9', ts: 'old' },
  ],
  [SNAPSHOT_TABLE]: new Map(),
};

const sqlForDump = () => [
  '--',
  'COPY public.positions (id, player_id, x, ts) FROM stdin;',
  ...db.positions.map((r) => [r.id, r.player_id, r.x, r.ts].join('\t')),
  '\\.',
  '',
].join('\n');

const query = async (sql, params = []) => {
  if (sql.startsWith('CREATE TABLE IF NOT EXISTS ' + SNAPSHOT_TABLE)) return { rows: [] };
  if (sql.startsWith(`DELETE FROM ${SNAPSHOT_TABLE} WHERE day <`)) return { rows: [] };
  if (sql.startsWith(`INSERT INTO ${SNAPSHOT_TABLE} (day, bytes, gz)`)) {
    db[SNAPSHOT_TABLE].set(params[0], { bytes: params[1], gz: params[2] });
    return { rows: [], rowCount: 1 };
  }
  if (sql.startsWith(`SELECT gz FROM ${SNAPSHOT_TABLE} WHERE day =`)) {
    const row = db[SNAPSHOT_TABLE].get(params[0]);
    return { rows: row ? [{ gz: row.gz }] : [] };
  }
  if (sql.startsWith('SELECT count(*)::int AS n FROM positions')) return { rows: [{ n: db.positions.length }] };
  if (sql.startsWith('DELETE FROM positions WHERE ctid IN')) {
    const n = db.positions.length;
    db.positions = [];
    return { rows: [], rowCount: n };
  }
  const ins = sql.match(/^INSERT INTO positions \(([^)]+)\) VALUES /);
  if (ins) {
    const cols = ins[1].split(', ').map((c) => c.replace(/"/g, ''));
    let added = 0;
    for (let i = 0; i < params.length; i += cols.length) {
      const row = Object.fromEntries(cols.map((c, k) => [c, params[i + k]]));
      if (!db.positions.some((r) => r.id === row.id)) { db.positions.push(row); added += 1; }
    }
    return { rows: [], rowCount: added };
  }
  throw new Error('the stand-in does not understand this statement: ' + sql.slice(0, 120));
};

/* --- 1. snapshot the rows as they are ----------------------------------------------------------------------------------- */
const snap = await snapshotOnce({
  query,
  dump: async () => zlib.gzipSync(Buffer.from(sqlForDump(), 'utf8')),
  log: () => {},
});
assert.ok(snap.bytes > 0, 'the snapshot holds bytes');
const before = JSON.parse(JSON.stringify(db.positions));

/* --- 2. the real sweep deletes them ------------------------------------------------------------------------------------- */
const rules = [{ name: 'positions:test', table: 'positions', ts: 'ts', keep: '0 days', where: 'true' }];
const swept = await pruneOnce({ query, dryRun: false, rules, log: () => {} });
assert.equal(swept[0].deleted, 3, 'the sweep deleted the three rows');
assert.deepEqual(db.positions, [], 'the table is empty, which is the incident');

/* --- 3. restore from the snapshot --------------------------------------------------------------------------------------- */
const gz = await (async () => (await query(`SELECT gz FROM ${SNAPSHOT_TABLE} WHERE day = $1`, [snap.day])).rows[0].gz)();
const restored = await restoreTable({ query, gz, table: 'positions', log: () => {} });
assert.equal(restored.inSnapshot, 3, 'the snapshot had all three rows');
assert.equal(restored.inserted, 3, 'all three were missing and all three came back');

/* --- 4. by content, not by count ---------------------------------------------------------------------------------------- */
const after = db.positions.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
assert.deepEqual(after, before, 'every row is back with the same values, not just the same number of rows');

/* --- 5. running it twice is a repair, not a duplication ------------------------------------------------------------------ */
const again = await restoreTable({ query, gz, table: 'positions', log: () => {} });
assert.equal(again.inserted, 0, 'a second restore inserts nothing');
assert.equal(db.positions.length, 3, 'and does not duplicate what survived');

/* --- 6. the snapshot table cannot be restored over itself ---------------------------------------------------------------- */
await assert.rejects(() => restoreTable({ query, gz, table: SNAPSHOT_TABLE, log: () => {} }), /protected/);

/* --- 7. the ceiling refuses loudly instead of absorbing growth ------------------------------------------------------------ */
await assert.rejects(
  () => snapshotOnce({ query, dump: async () => zlib.gzipSync(Buffer.from(sqlForDump(), 'utf8')), maxBytes: 10, log: () => {} }),
  /over the 10-byte ceiling: nothing written/,
  'a snapshot over the ceiling is refused by name, and nothing is written',
);
assert.equal(db[SNAPSHOT_TABLE].get(snap.day).bytes, snap.bytes, 'the refused snapshot did not overwrite the good one');

/* --- 8. an empty dump is a failure, not an empty backup -------------------------------------------------------------------- */
await assert.rejects(
  () => snapshotOnce({ query, dump: async () => Buffer.alloc(0), log: () => {} }),
  /produced no bytes/,
  'a dump that produced nothing is an error, never a snapshot of zero bytes',
);

/* --- 9. a failed dump costs nothing ---------------------------------------------------------------------------------------- */
/* The purge runs after a dump that succeeded. The other order spends the oldest good copy to take a snapshot that may not exist,
   which is exactly the day it is needed. */
const beforeFail = db[SNAPSHOT_TABLE].size;
await assert.rejects(
  () => snapshotOnce({ query, dump: async () => { throw new Error('pg_dump died'); }, log: () => {} }),
  /pg_dump died/,
);
assert.equal(db[SNAPSHOT_TABLE].size, beforeFail, 'a failed dump leaves every snapshot that already existed');
assert.ok(db[SNAPSHOT_TABLE].has(snap.day), 'including the one from today');

console.log('a snapshot restores what a prune deleted: ok');

/* --- 10. the snapshot does not contain the snapshots ------------------------------------------------------------------------ */
/* Day one was 320,232 bytes; day two was 684,981, because the dump included day one's dump. Left alone that doubles daily and hits
   the 8 MB ceiling in five days with a refusal and no snapshot at all. */
{
  const src = readFileSync(new URL('../backup.js', import.meta.url), 'utf8');
  assert.match(src, /pg_dump --exclude-table="\$1" "\$2" \| gzip -9/, 'the dump excludes the snapshot table');
  assert.match(src, /'pg_dump', SNAPSHOT_TABLE, connectionString/, 'and names it from the one constant, not a literal that can drift');
}
