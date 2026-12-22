# Incidents with a number worth keeping after the rows are gone

**Status: the retention rule described here is written but NOT DEPLOYED.** It is held on pull request #808 and is not on `main`,
so no sweep has run and no row has been deleted. Everything below is a measurement of what the rule *would* take.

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

**The queries behind those numbers**, so the record can be re-checked by anyone. All literals are `timestamptz` with an explicit
`+00:00` offset, so they mean the same day in every session timezone; a bare date would be read in the server's TimeZone and two
readers would get two answers.

After the sweep runs, these do **not** all return zero: the 14 Dec total at the top returns **64** (6,858 rows written, 6,794
orphaned), the unmarked-player query at the bottom returns exactly those 64, and only the two orphan counts return zero. The
`total_rows` guard in the fourth query is what tells a reader that a zero there means clean rather than that the query returned
nothing:

```sql
-- rows written on 14 Dec (UTC)
SELECT count(*) FROM positions WHERE ts >= '2026-12-14T00:00:00+00:00' AND ts < '2026-12-15T00:00:00+00:00';

-- of those, the rows whose player_id has no row in players
SELECT count(*) FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00' AND p.id IS NULL;

-- the distinct orphaned player ids on that day
SELECT count(DISTINCT pos.player_id) FROM positions pos LEFT JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00' AND p.id IS NULL;

-- orphaned rows, distinct ids and the span, across every day. `total_rows` is the guard: without it an empty result reads the
-- same as a clean one, because min() and max() of nothing are NULL. A zero here with total_rows above zero means the table is
-- clean; a zero with total_rows zero means the table is empty and this query has told you nothing.
SELECT count(*) AS orphan_rows, count(DISTINCT pos.player_id) AS orphan_ids, min(pos.ts) AS oldest, max(pos.ts) AS newest,
       (SELECT count(*) FROM positions) AS total_rows
  FROM positions pos LEFT JOIN players p ON p.id = pos.player_id WHERE p.id IS NULL;

-- the oldest row in the table, which is what makes "nothing was older than 14 days" checkable rather than asserted
SELECT min(ts) AS oldest_row, count(*) AS total_rows FROM positions;

-- the 14 Dec rows that belong to an unmarked player who still exists
SELECT count(*) FROM positions pos JOIN players p ON p.id = pos.player_id
 WHERE pos.ts >= '2026-12-14T00:00:00+00:00' AND pos.ts < '2026-12-15T00:00:00+00:00' AND p.test_marker IS NULL;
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

**What the sweep takes from this block, exactly.** Two of the three rules touch `positions`; only one of them applies here.

- `positions:orphan` takes **every** row whose `player_id` has no `players` row and which is older than 24 hours. On 22 December
  that was **7,476 rows across 534 ids**, of which **6,794** were written on 14 December. So this block is 91% of what the rule
  takes, not all of it, and the number a reader should carry for "what will be deleted" is 7,476. The predicate is
  `NOT EXISTS (SELECT 1 FROM players p WHERE p.id = positions.player_id)`, the same test as the `LEFT JOIN ... IS NULL` above,
  written the way the delete needs it.
- `positions:player` takes rows for unmarked players older than **14 days**. **On 22 December it takes none of this block, and that
  stops being true on 2026-12-28.** Measured that day, the cutoff was 2026-12-08 18:39Z and the 64 rows in question were written on
  14 December, six days inside the window. Those rows cross the 14-day line at **2026-12-28T18:39Z**, and from that moment this
  rule takes them: the 64 are deleted by the player rule, not the orphan rule, and a reader after that date should expect them
  gone. Also measured that day: `SELECT min(ts) FROM positions` returned 2026-12-13, so no row anywhere was older than 14 days and
  the rule took nothing at all.
- `positions:rig` does not apply: none of these ids has a `players` row, marked or otherwise.

**Why the rows are being deleted anyway.** They are 6,794 rows that no route reads, for accounts that cannot come back.
Keeping them forever is not the way to remember the incident; this file is.

**The measurement queries above are not the sweep's predicates.** They reproduce the numbers a reader can check; the sweep
uses the same conditions in the form a `DELETE` needs (`NOT EXISTS` rather than a join, and with its own 24-hour window). Where
the two disagree the code is right and this file is wrong, and the disagreement is a bug in one of them.

**What stops a repeat.** `suiteDbRefusal` refuses to boot against a database that is not on the local machine unless the
process is on Heroku (`DYNO` is set), so a test or a local run cannot reach production by inheriting an environment
variable. It is the default rather than a flag somebody has to remember to set, because the flag version protected the path
that never needed it.
