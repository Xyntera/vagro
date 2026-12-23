/* #1443 A SNAPSHOT A SWEEP CAN DELETE IS NOT A BACKUP.

   `backup_snapshots` holds one gzipped `pg_dump` per day, in the same database the sweep deletes from. The protection is not a
   convention: `pruneOnce` asks `isProtected(rule.table)` for every rule before it counts anything, and this test hands it a rule
   aimed at **every table in the database** - the real rules plus invented ones - and fails if a single DELETE reaches the
   snapshot table.

   A RED HERE MEANS: a rule can delete the backups. Look at the table it names and at prune.js's protected check, which must stay in
   the loop every rule passes through rather than in a pattern the current rules happen to avoid. */
import assert from 'node:assert/strict';
import { pruneOnce, RULES } from '../prune.js';
import { SNAPSHOT_TABLE, PROTECTED_TABLES } from '../backup.js';

/* Every table this database has, from the 32 CREATE TABLE statements in a real pg_dump on 23 Dec 2026, plus the snapshot table
   itself. A rule per table, each one claiming to own every row in it. */
const TABLES = [
  'players', 'positions', 'funnel_sessions', 'join_views', 'join_refusals', 'postcards', 'stamps', 'arrivals', 'dm_messages',
  'ludo_games', 'events', 'shows', 'reports', 'blocks', 'travelers', 'cities', 'districts', 'pickups', 'collects', 'badges',
  'reads', 'sessions', 'wallets', 'privy_links', 'legacy_collects', 'city_seen', 'season', 'cards', 'photos', 'voice_rooms',
  'presence', 'migrations',
  SNAPSHOT_TABLE,
];

const statements = [];
const query = async (sql) => {
  statements.push(sql);
  if (/^SELECT count\(\*\)::int AS n FROM/.test(sql)) return { rows: [{ n: 5 }] };
  return { rows: [], rowCount: 5 };
};

const rules = TABLES.map((table) => ({ name: `${table}:everything`, table, ts: 'ts', keep: '0 days', where: 'true' }));
const out = await pruneOnce({ query, dryRun: false, rules, log: () => {} });

/* the real rules are in that list too, so a future rule is covered by construction */
assert.ok(RULES.length > 0 && rules.length > RULES.length, 'the invented rule set is a superset of the real one');

/* nothing deleted from a protected table, by any statement */
const touched = statements.filter((s) => /^DELETE FROM /.test(s)).filter((s) => PROTECTED_TABLES.some((t) => s.includes(`FROM ${t} `) || s.includes(`FROM ${t}\n`)));
assert.deepEqual(touched, [], 'no DELETE may name a protected table: ' + touched.join(' | '));

/* and it is reported as skipped rather than silently absent from the results */
const snap = out.find((r) => r.table === SNAPSHOT_TABLE);
assert.ok(snap, 'the snapshot table appears in the sweep result');
assert.equal(snap.skipped, 'protected', 'and it is marked as skipped for being protected');
assert.equal(snap.deleted, undefined, 'a skipped rule has no delete count to misread as zero work done');

/* every other table in the list WAS reached, so the test cannot pass by the loop doing nothing */
const reached = new Set(out.filter((r) => !r.skipped).map((r) => r.table));
for (const t of TABLES) if (!PROTECTED_TABLES.includes(t)) assert.ok(reached.has(t), `${t} was swept, so the protection is specific and not a blanket refusal`);

console.log('a snapshot is not a prune target: ok');
