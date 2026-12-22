# Incidents with a number worth keeping after the rows are gone

**Status: the retention rule is written but not deployed.** It is held on pull request #808. Checked at `main` = `b9caed25`:

```
$ git ls-tree main --name-only | grep -x 'prune.js' || echo "absent from main tree"
absent from main tree
```

No sweep has run and no row has been deleted.

This file exists because a retention rule deletes rows, and a row can be the only record that something happened at a particular
size. Before a sweep may take a block of data, the block's numbers go here.

**How this file is written, because it was rewritten seven times before it held.** Every claim is a query, then its pasted output,
then at most one sentence of orientation. No number appears in a sentence unless it also appears in an output block above it,
produced by the query printed there. A reader should be able to re-run every block and get the same numbers without reading a
sentence of interpretation. Where a claim cannot be produced by a query, it is written as a status line with the sha it was
checked at, not as an assertion about behaviour.

Every query below was run against production in one session. Its clock, taken first:

```sql
SELECT now() AS measured_at;
```

```
          measured_at
-------------------------------
 2026-12-22 19:06:18.046209+00
```

So the measurement date is **2026-12-22** UTC. All literals are `timestamptz` with an explicit `+00:00` offset; the last section
shows what a bare date would do instead.

**Every output below is a point-in-time figure: true when it was pasted, and not after.** The tables grow, so re-running a block
later returns a different number for the same question - one day's block keeps its size, the whole-table counts do not. A
pasted output without its date would be the same kind of lie as prose, only harder to check, which is why the clock is the first
block in this file. Where a figure here disagrees with a fresh run, the fresh run is right.

## 14 December 2026: the orphaned `positions` rows

### The day

```sql
SELECT count(*) AS rows_14dec
  FROM positions
 WHERE ts >= '2026-12-14T00:00:00+00:00' AND ts < '2026-12-15T00:00:00+00:00';
```

```
 rows_14dec
------------
       6858
```

### Of those, the rows whose player no longer exists

```sql
SELECT count(*) AS orphan_14dec
  FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00'
   AND p.id IS NULL;
```

```
 orphan_14dec
--------------
         6794
```

```sql
SELECT count(DISTINCT pos.player_id) AS orphan_ids_14dec
  FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00'
   AND p.id IS NULL;
```

```
 orphan_ids_14dec
------------------
              358
```

### Across every day, and what is in the table at all

`total_rows` is the guard: without it an empty result reads the same as a clean one, because `min()` and `max()` of nothing are
NULL. A zero below with `total_rows` above zero means the table is clean; a zero with `total_rows` zero means the query has told
you nothing.

```sql
SELECT count(*) AS orphan_rows, count(DISTINCT pos.player_id) AS orphan_ids,
       min(pos.ts) AS oldest, max(pos.ts) AS newest,
       (SELECT count(*) FROM positions) AS total_rows
  FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE p.id IS NULL;
```

```
 orphan_rows | orphan_ids |            oldest             |            newest             | total_rows
-------------+------------+-------------------------------+-------------------------------+------------
        7476 |        534 | 2026-12-13 05:36:20.806234+00 | 2026-12-18 09:04:34.182501+00 |       8383
```

```sql
SELECT min(ts) AS oldest_row, count(*) AS total_rows FROM positions;
```

```
          oldest_row           | total_rows
-------------------------------+------------
 2026-12-13 05:36:20.806234+00 |       8383
```

```sql
SELECT to_char(pos.ts,'YYYY-MM-DD') AS day, count(*) AS orphan_rows
  FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE p.id IS NULL GROUP BY 1 ORDER BY 1;
```

```
    day     | orphan_rows
------------+-------------
 2026-12-13 |         344
 2026-12-14 |        6794
 2026-12-15 |         329
 2026-12-16 |           8
 2026-12-18 |           1
```

```sql
SELECT count(*) AS players FROM players;
```

```
 players
---------
     338
```

```sql
SELECT round(100.0 * (SELECT count(*) FROM positions pos LEFT JOIN players p ON p.id = pos.player_id WHERE p.id IS NULL)
                    / (SELECT count(*) FROM positions), 1) AS orphan_pct_of_table,
       round(100.0 * 6794 / 7476, 1) AS dec14_pct_of_orphans;
```

```
 orphan_pct_of_table | dec14_pct_of_orphans
---------------------+----------------------
                89.2 |                 90.9
```

### What the sweep's own predicates match today

The rules those predicates come from, quoted from `prune.js` so the windows a sentence below mentions are a block above it:

```
{ name: 'positions:rig',    table: 'positions', keep: '24 hours', where: "player_id IN (SELECT id FROM players WHERE test_marker LIKE 'rig%')" },
{ name: 'positions:orphan', table: 'positions', keep: '24 hours', where: 'NOT EXISTS (SELECT 1 FROM players p WHERE p.id = positions.player_id)' },
{ name: 'positions:player', table: 'positions', keep: '14 days',  where: 'player_id IN (SELECT id FROM players WHERE test_marker IS NULL)' },
```

Copied from `RULES` in `prune.js` on the held branch, not paraphrased, so this block and the code can be compared line for line.

```sql
SELECT
 (SELECT count(*) FROM positions WHERE ts < now() - interval '24 hours'
    AND player_id IN (SELECT id FROM players WHERE test_marker LIKE 'rig%'))        AS positions_rig,
 (SELECT count(*) FROM positions WHERE ts < now() - interval '24 hours'
    AND NOT EXISTS (SELECT 1 FROM players p WHERE p.id = positions.player_id))      AS positions_orphan,
 (SELECT count(*) FROM positions WHERE ts < now() - interval '14 days'
    AND player_id IN (SELECT id FROM players WHERE test_marker IS NULL))            AS positions_player,
 (SELECT count(*) FROM funnel_sessions WHERE started_at < now() - interval '7 days'
    AND player_id IN (SELECT id FROM players WHERE test_marker LIKE 'rig%'))        AS funnel_rig,
 (SELECT count(*) FROM funnel_sessions WHERE started_at < now() - interval '90 days'
    AND player_id IN (SELECT id FROM players WHERE test_marker IS NULL))            AS funnel_player,
 (SELECT count(*) FROM join_views WHERE at < now() - interval '7 days' AND rig)     AS join_rig,
 (SELECT count(*) FROM join_views WHERE at < now() - interval '180 days' AND NOT rig) AS join_unmarked,
 now() AS measured_at;
```

```
 positions_rig | positions_orphan | positions_player | funnel_rig | funnel_player | join_rig | join_unmarked |          measured_at
---------------+------------------+------------------+------------+---------------+----------+---------------+-------------------------------
           716 |             7476 |                0 |          0 |             0 |        0 |             0 | 2026-12-22 19:06:54.909219+00
```

### The rows that still have a player, and when each one crosses 14 days

These are the only rows in the block that belong to an account which still exists and carries no test marker.

```sql
SELECT count(*) AS n, min(pos.ts) AS first_ts, max(pos.ts) AS last_ts,
       min(pos.ts + interval '14 days') AS first_crossing,
       max(pos.ts + interval '14 days') AS last_crossing
  FROM positions pos JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00'
   AND p.test_marker IS NULL;
```

```
 n  |           first_ts            |            last_ts            |        first_crossing         |        last_crossing
----+-------------------------------+-------------------------------+-------------------------------+-------------------------------
 64 | 2026-12-14 13:11:56.554661+00 | 2026-12-14 13:32:50.150435+00 | 2026-12-28 13:11:56.554661+00 | 2026-12-28 13:32:50.150435+00
```

The rule is `ts < now() - interval '14 days'`, so each row crosses at its own `ts + 14 days`, between the two crossing instants in
the output above and not at any single moment. **The date is 28 December; the time of day is not one instant, and this file no
longer states one.** The 64 rows are taken by the player rule from the later of those two instants, not by the orphan rule, which
takes them 24 hours after they were written.

### Why the literals carry `+00:00`

The same day boundary, read three ways:

```sql
SET TimeZone='Asia/Kolkata';
SELECT current_setting('TimeZone') AS session_tz, count(*) AS rows_if_bare_date
  FROM positions WHERE ts >= '2026-12-14' AND ts < '2026-12-15';

SET TimeZone='UTC';
SELECT current_setting('TimeZone') AS session_tz, count(*) AS rows_if_bare_date
  FROM positions WHERE ts >= '2026-12-14' AND ts < '2026-12-15';
```

```
  session_tz  | rows_if_bare_date
--------------+-------------------
 Asia/Kolkata |              6818
(1 row)

 session_tz | rows_if_bare_date
------------+-------------------
 UTC        |              6858
(1 row)
```

A bare date is read in the session's `TimeZone`, so the same sentence gives two answers. With an explicit offset the answer does
not move:

```sql
SELECT current_setting('TimeZone') AS session_tz,
       (SELECT count(*) FROM positions WHERE ts >= '2026-12-14T00:00:00+00:00' AND ts < '2026-12-15T00:00:00+00:00') AS rows_14dec,
       (SELECT count(*) FROM positions pos LEFT JOIN players p ON p.id=pos.player_id
         WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00' AND p.id IS NULL) AS orphan_14dec,
       (SELECT count(*) FROM positions pos LEFT JOIN players p ON p.id=pos.player_id WHERE p.id IS NULL) AS orphan_all;
```

```
 session_tz | rows_14dec | orphan_14dec | orphan_all
------------+------------+--------------+------------
 UTC        |       6858 |         6794 |       7476
(1 row)

  session_tz  | rows_14dec | orphan_14dec | orphan_all
--------------+------------+--------------+------------
 Asia/Kolkata |       6858 |         6794 |       7476
(1 row)

     session_tz      | rows_14dec | orphan_14dec | orphan_all
---------------------+------------+--------------+------------
 America/Los_Angeles |       6858 |         6794 |       7476
(1 row)
```

Three sessions, one run each, same query, same answer.

### What a sweep takes from this block

Where the rig rows are, by the day they were written:

```sql
SELECT to_char(ts,'YYYY-MM-DD') AS day, count(*) AS rig_rows
  FROM positions
 WHERE player_id IN (SELECT id FROM players WHERE test_marker LIKE 'rig%')
 GROUP BY 1 ORDER BY 1;
```

```
    day     | rig_rows
------------+----------
 2026-12-19 |       16
 2026-12-20 |      640
 2026-12-21 |       60
 2026-12-22 |      100
```

**What a sweep would delete from this block on the day of measurement:** all 6,794 of its orphaned rows, which are part of the
7,476 the orphan rule matches, and none of the 64, which the player rule does not reach until 28 December. None of the 716 rig
rows was written on 14 December.

After the sweep runs, the counts above change but do not all become zero: `positions_orphan` becomes 0, `positions_rig` keeps
matching as new rig rows age past 24 hours, and the day and orphan-id queries at the top of this file return 64 and 0 — 6,858
written, 6,794 of them orphaned. Re-run this block rather than trusting that sentence.

## What is known, as opposed to inferred

- Known: the rows carry `player_id`s with no row in `players`. Whatever created the accounts was removed; the positions were not.
- Known: `positions` has no foreign key to `players`, so a deleted player leaves its position rows behind. That is why this is
  possible at all.
- Known: the suite guard that refuses a non-dyno process pointing at a remote database (#601, `suiteDbRefusal` in `server.js`)
  landed on 16 December, two days after this. Its own comment records a separate incident, quoted from `server.js:3139`:

  ```
  /* #601 the suite must never touch the live database. On 16 Dec a test that inherited DATABASE_URL from the shell booted this
     server against production Postgres and joined four players into it while the gate was running.
  ```

- **Inferred, not known: the cause was a test or rig run against production that created accounts, followed by a reset or
  rollback that removed the accounts while the position rows survived.** The evidence is the shape: one day, 358 ids, a dense
  burst of writes, and no surviving account for any of them. A person leaves one id and one account.
- **Not known: which run it was.** Nothing in the database or the deploy record names it, and the deploy log for that day is not
  kept.

**What would settle it.** The Heroku build and release log for 14 December, if it is still retrievable, would name the release and
the dyno that was serving. A rollback on that day would show as two releases a few minutes apart. That is worth an hour if the
question ever matters again; it does not change the retention decision, which is why it is not done here.

**Why the rows are being deleted anyway.** They are rows that no route reads, for accounts that cannot come back. Keeping them
forever is not the way to remember the incident; this file is.

**What stops a repeat.** `suiteDbRefusal` refuses to boot against a database that is not on the local machine unless the process
is on Heroku (`DYNO` is set), so a test or a local run cannot reach production by inheriting an environment variable. It is the
default rather than a flag somebody has to remember to set, because the flag version protected the path that never needed it.
