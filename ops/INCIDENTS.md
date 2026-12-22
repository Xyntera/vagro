# Incidents with a number worth keeping after the rows are gone

This file exists because a retention rule deletes rows, and a row can be the only record that something happened at a
particular size. Before a sweep is allowed to take a block of data, the block's numbers go here: the date, the counts, and
what is known about the cause. A guess is labelled as a guess, with the evidence it rests on, because a record that states
an inference as fact is the same defect as a handover claiming a property the code does not have.

## 14 December 2026: 6,794 orphaned `positions` rows

**The numbers, measured from production on 22 December 2026.**

| fact | value |
|---|---|
| `positions` rows written on 14 Dec (UTC) | 6,858 |
| of those, rows whose `player_id` has no `players` row | 6,794 |
| distinct orphaned player ids on that day | 358 |
| orphaned rows across all days (13-18 Dec) | 7,476 |
| distinct orphaned player ids across all days | 534 |
| of the 14 Dec rows, rows belonging to an unmarked player who still exists | 64 |
| span of all orphaned rows | 13 Dec 05:36Z to 18 Dec 09:04Z |

**The queries behind those numbers**, so the record can be re-checked by anyone, including after the rows are gone (in which
case they return zeros, which is itself the check):

```sql
-- rows written on 14 Dec (UTC)
SELECT count(*) FROM positions WHERE ts >= '2026-12-14' AND ts < '2026-12-15';

-- of those, the rows whose player_id has no row in players
SELECT count(*) FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14' AND pos.ts < '2026-12-15' AND p.id IS NULL;

-- the distinct orphaned player ids on that day
SELECT count(DISTINCT pos.player_id) FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14' AND pos.ts < '2026-12-15' AND p.id IS NULL;

-- orphaned rows, distinct ids and the span, across every day
SELECT count(*), count(DISTINCT pos.player_id), min(pos.ts), max(pos.ts)
  FROM positions pos LEFT JOIN players p ON p.id = pos.player_id WHERE p.id IS NULL;

-- the 14 Dec rows that belong to an unmarked player who still exists
SELECT count(*) FROM positions pos JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14' AND pos.ts < '2026-12-15' AND p.test_marker IS NULL;
```

For scale: the table held 8,337 rows on 22 Dec and the world held 333 players. So 90% of the table belonged to ids that do
not exist, and 91% of that belonged to this one day.

**What is known, as opposed to inferred.**

- Known: the rows carry `player_id`s with no row in `players`. Whatever created the accounts was removed; the positions
  were not.
- Known: `positions` has no foreign key to `players`, so a deleted player leaves its position rows behind. That is why this
  is possible at all.
- Known: the suite guard that refuses a non-dyno process pointing at a remote database (#601, `suiteDbRefusal` in
  `server.js`) landed on 16 December, two days after this. Its own comment records a separate incident on 16 December, when
  a test that inherited `DATABASE_URL` booted the server against production and joined four players. Four, not 358.
- **Inferred, not known: the cause was a test or rig run against production that created accounts, followed by a reset or
  rollback that removed the accounts while the position rows survived.** The evidence is the shape: one day, 358 ids, a
  dense burst of writes, and no surviving account for any of them. A person leaves one id and one account.
- **Not known: which run it was.** Nothing in the database or the deploy record names it, and the deploy log for that day
  is not kept.

**What would settle it.** The Heroku build and release log for 14 December, if it is still retrievable, would name the
release and the dyno that was serving. A rollback on that day would show as two releases a few minutes apart. That is worth
an hour if the question ever matters again; it does not change the retention decision, which is why it is not done here.

**Why the rows are being deleted anyway.** They are 6,794 rows that no route reads, for accounts that cannot come back.
Keeping them forever is not the way to remember the incident; this file is. The retention rule (`prune.js`) takes
`positions` rows older than 24 hours for rig-marked or orphaned ids, and older than 14 days for unmarked players. This block
qualifies under the orphan rule.

**What stops a repeat.** `suiteDbRefusal` refuses to boot against a database that is not on the local machine unless the
process is on Heroku (`DYNO` is set), so a test or a local run cannot reach production by inheriting an environment
variable. It is the default rather than a flag somebody has to remember to set, because the flag version protected the path
that never needed it.
