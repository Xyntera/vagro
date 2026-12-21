# What is not tested because it lives in a query

Written 2026-12-21 by the second reader, against `server.js` at `a8ec10cc509cf86d02ca35d0c50701aacb122515` (PR #780 head).
Every line number below is that tree. Nothing here is a fix plan and nothing is ranked: it is the checklist for the day the
suite has a database.

## Why none of this runs in the suite

1. **`server.js` exports nothing.** No `module.exports`, no `export`. `store` is a module-local variable assigned at boot,
   so `acceptPosition` and every method below are reachable only by starting the server.
2. **The store is chosen at boot** (server.js:3041): `store = process.env.DATABASE_URL ? await initPostgres(...) : initJson(DATA_FILE)`.
   No `DATABASE_URL`, no SQL.
3. **The suite refuses a real database on purpose.** `suiteDbRefusal()` (server.js:3020-3040, #601) exits 2 unless the URL is
   localhost or the production dyno, so a test run cannot point at a database it does not own.
4. **CI has no database.** `.github/workflows/suite.yml` runs `node --test` on `ubuntu-latest` with no `services:` block and
   no `env:` block. There is nothing to connect to, so `initPostgres` never runs there.
5. **The JSON store stubs the whole database surface** (server.js:919). `acceptPosition` returns `{ ok: true, reason: 'dev' }`;
   `recordPosition`, `claimStamp`, `claimStampPaid`, `claimTravelerPaid`, `addPoints`, `awardDrop` and the rest are no-ops.
   A server booted without a database accepts every step and pays nothing, so a manual check on the dev store is not evidence
   about the SQL either.

Consequence: `node --test` is a strong check on pure functions and on message strings, and a blank on every decision below.
A typo in any of these statements turns the suite green.

`server.js` holds 189 `pool.query` calls; the first ~55 (lines 169-310) are schema creation. The list below is 32 decisions
drawn from the rest. It is long, and the length is the point.

## Pays or refuses a payout

| decides | where | if it is wrong | the assertion that catches it |
|---|---|---|---|
| whether a claimed step is accepted at all - the movement gate | `acceptPosition` server.js:411-425 | the gate opens (every step accepted) or closes (real players refused, collects lost) | a walk accepted; a 200-unit step in 1s refused; a city change accepted as it is today; a 61s gap accepted; two concurrent pings both resolve and the second sees the first's `last_ts`; a missing player row refuses |
| whether this is the first stamp of that city, and pays in the same transaction | `claimStampPaid` server.js:483-501 | pays twice, or records a stamp that paid nothing - there is no DELETE for a stamp, so that loss is permanent | first call pays `STAMP_POINTS` once; second pays 0 and returns the stored total; a forced failure after the insert leaves neither the row nor the points |
| whether this is the first meet of that traveller on that day | `claimTravelerPaid` server.js:433-455 | pays twice a day, or once forever | same key twice pays once; a new day pays; two concurrent calls pay once |
| one drop per player per day, as a CTE (`INSERT ... ON CONFLICT DO NOTHING RETURNING` then `UPDATE ... FROM claim`) | `awardDrop` server.js:745-752 | every ping pays the drop, or nobody ever does | first call true and points move; second false and points unchanged; the `LEAST` cap holds |
| the points cap, the authoritative new total, and the `city_points` accumulator gated on `!row.test_marker` | `addPoints` server.js:769-775 | cap breached, a test account moves a city board, or the returned total disagrees with the row | cap at `POINT_CAP`; a marked account adds nothing to `city_points`; the returned number equals a following read |
| whether a finished Ludo game has already paid, via `SELECT ... FOR UPDATE` and a `rewarded` flag | `payLudo` server.js:823-836 | a game pays twice, or never | two concurrent payouts for one game id pay once; the district and `city_stats` rows move by the same amount once |
| district points with the cap applied on both the insert and the conflict | `bumpDistrict` server.js:776-780 | a district total exceeds the cap or double-counts | repeated bumps equal the sum; the cap holds |
| the weekly city board accumulator | `bumpCityWeek` server.js:818 | a week's board double-counts on retry | two identical bumps move the board by two, a retry of one moves it by one |
| the all-time city accumulator, a second copy of the same shape as the `city_points` write | `bumpCity` server.js:820 | the two accumulators disagree | both counters agree after the same sequence |
| the row and the payout for a stamp, without the transaction | `claimStamp` server.js:475 | a failed payout leaves a stamped city with no points | if a route ever calls it: a forced failure leaves no row |
| the row and the payout for a traveller, without the transaction | `claimTraveler` server.js:430 | same | same |

Note: `claimStamp` and `claimTraveler` have no caller in `server.js` today (grep). They are dead but exported, and they are
the non-atomic versions of the two above.

## Decides who may see or do something

| decides | where | if it is wrong | the assertion that catches it |
|---|---|---|---|
| token rotation, `WHERE token=$3` | `setToken` server.js:363 | two concurrent rotations both succeed, or a rotation silently no-ops | correct old token succeeds and replaces; wrong old token changes nothing |
| whether an automation account is addressable by name or handle | `findByName` / `findByHandle` server.js:366-367 | automation is findable, or a real player becomes unfindable | a marked row is invisible by default and visible with the flag |
| clearing `founder_no` when a row is marked as test | `setTestMarker` server.js:381 | a test account keeps a founder number | marking a founder leaves `founder_no` null |
| who is founder #N | `issueFounderNo` server.js:679 plus the backfill at :271-273 and the partial unique index | two founders with one number, or numbering restarts | concurrent claims produce distinct numbers; the index refuses a duplicate |
| who can read or delete a direct message | `isBlockedEither` :842, `dmInbox` :845, `dmsBetween` :844, `deleteDm` :860, `markDmRead` :861 | a blocked pair still exchanges, or a non-sender deletes a message | a blocked pair sees nothing; a non-sender delete returns false |
| how many reports hide a postcard | `reportPostcard` server.js:546-558 | one report hides a card, or none ever does | one report leaves it visible, two hide it, the same reporter twice hides nothing |
| the "your line was read" claim | `recordReads` :511-513, `takeReadReceipts` :532-536 | a read receipt for a card nobody opened | a second read of the same card does not double-count |
| the wallet and its verified flag, in one write | `setWallet` server.js:676 | a verified wallet with no address, or the reverse | address and flag move together |

## Decides whether a record exists, or what the funnel records

| decides | where | if it is wrong | the assertion that catches it |
|---|---|---|---|
| first touch only, via `NOT (progress ? $2)` | `markProgress` :385, `markProgressFirst` :397, `markProgressClock` :401 | a funnel step counted twice, or never | the second call returns false and does not overwrite the first timestamp |
| the five-second sampling rule, via `WHERE NOT EXISTS (... ts > now() - 5s)` | `recordPosition` :425-427 | 15 rows a minute per player, or none | two writes one second apart leave one row |
| closing the previous session and computing `previous_session_exists` | `markSession` :630-651 | sessions never close, or every session is a first session | a second session closes the first and reports a previous one |
| the UPDATE-then-INSERT-if-no-row pattern | `funnelInsert` :566, `loadMark` :588, `cardTapMark` :610, `funnelMark` :617 | a mark lands on the wrong session or vanishes | a mark before the session row exists still lands once |
| the stamp's 30-minute window, `updated_at > to_timestamp($3/1000)` | `citySeenSince` :657-659 | a stamp refused for a player who is in the city, or accepted from a city they left yesterday | a row 29 minutes old passes, 31 minutes old fails |
| the column allowlist and `COALESCE(key,$2)` first-write-wins | `markArrival` :661-673 | a funnel timestamp is overwritten | a second write of a different column keeps the first |
| one arrival row per session | `recordArrival` :563 | two rows per session, or a silent overwrite | the second insert changes nothing |
| whether a session is a return | `sessionReturned` :579-586 | the return rate is wrong | a first session returns null, a second returns the first |
| the upsert that decides whether a returning player keeps their row | `putPlayer` :357-361 | a returning player is duplicated or reset | a second put updates in place and keeps `points` |

## Reads whose result is itself a decision

| decides | where | if it is wrong | the assertion that catches it |
|---|---|---|---|
| the presence list every other player's screen shows, nearest first, `LIMIT 60` | `activePlayersInCity` :800-811 | players vanish from a full city, or the nearest are cut | 61 players in a city returns the 60 nearest to the caller |
| the season board and one player's rank | `seasonTop` :754, `seasonRank` :759 | automation ranked, or a rank that disagrees with the board | a marked row never appears; rank matches the board position |
| the leaderboards | `allPlayers` :781, `districtRows` :788, `cityRows` :868 | a board that disagrees with the totals | sums match `addPoints` over the same players |
| the people-versus-rows split | `peopleCounts` :698-720 | the funnel's headline number is wrong - this number has already been wrong twice | a known fixture of rows produces the expected split |
| the audit that would catch everything above | `integrityReport` :721-737 | nothing, because it is the check - and it is itself untested | a fixture with one negative balance, one missing token and one unmarked QA name reports 1 in each |

## Same shape, a different mechanism: state that is only in memory

Not SQL, but untested for the same reason - no test can construct them, and they are the other half of the same decisions:

- `pickupSlots` / `slotsFor` / `newSlot` - the collect's slot advance and cooldown. **This is in memory, not in a query**; if
  you go looking for it in SQL you will not find it. It is per-process, so a second dyno would issue a second set of slots.
- `tracks` - the presence cache, now filled from the accepted point.
- `pvClaims` - the parked-vehicle claim, one holder per vehicle per city, single dyno.
- `cityBalls` - the beach-ball relay, with its own speed check.
- `arrivalCity`, `lmInside`, `rejects` - per-process memory that the stamp, traveler, landmark-visit and counter decisions read.

## What a database test path would have to be able to do

Not a plan, just the properties the list above assumes: a real Postgres reachable from the suite, the boot migrations applied
to it, `DATABASE_URL` pointed at it, and the ability to run two connections concurrently so the transaction and `FOR UPDATE`
rows can be exercised. Until that exists, every row in the tables above is executed for the first time in production.
