# Onboarding funnel: what a row means and how to report it

## The table
`funnel_sessions`, one row per page load:

| column | meaning |
| --- | --- |
| `session_id` | `<player_id>:<sid>`, the sid minted in memory when the page loads |
| `player_id` | the account |
| `city` | the city the load started in |
| `started_at` | when the row was written (the login or resume call) |
| `first_move_ms` | milliseconds from the tap to the first movement, null if never |
| `first_collect_ms` | milliseconds from the tap to the first pickup, null if never |
| `first_stamp_ms` | milliseconds from the tap to the first stamp, null if never |
| `load_ms` | the city build the client measured for the load this session started in, null if never reported |
| `load_tap_ms` | the player's own wait, tap to the first frame they could move, null if there was no trustworthy tap |
| `load_tap_source` | who tapped: `input`, `input-late`, `boot-replay` or `synthetic`. `input-late` means the tap came after the card had already revealed, so the load is known and tap-to-playable is not (`load_tap_ms` null) |
| `load_split` | jsonb: where that load's time went - `marks` (name, ms from the load's start) for `data`, the six loader stages and `built`, plus `frames`/`frameMs` and `tasks`/`taskMs` for the yields the build handed back. Null when the client sent none |
| `hint_at_3s` | boolean: whether the game was showing the player **any guidance** three seconds into the session - the walk card on a phone, or the mission line, which every player gets on every device. `false` means nothing guidance-shaped was on screen at three seconds, which includes a player still on the join card; `null` means the client never reported it (an old bundle, or a session that ended before the three-second sample could be sent). **Its meaning changed on 2 Jan 2027**: see "`hint_at_3s` changed what it asks" below - before that date it sampled `#move-hint`, which is touch-gated, so on a desktop it read `false` for every session whatever the player saw |
| `hint_at_10s` | boolean: the same question asked ten seconds into the session. `false` is a session on screen at ten seconds with no guidance; `null` is never reported, which is every session shorter than ten seconds |
| `pointer_downs` | count of `pointerdown` events the page saw during the first ten seconds, capped at 100,000. `null` means never reported; `0` means reported and the pointer never went down, which is what a machine that only scrolls or only runs a script looks like |
| `pointer_moves` | count of `pointermove` events over the same ten seconds, capped at 100,000, `null`/`0` as above. Read with `pointer_downs`: a view with neither is not a person looking at the card |
| `pad_touches` | count of the times the player took the on-screen stick - the `pointerdown` on the canvas that opens it, counted where the stick is actually taken. `null` is never reported; `0` is a reported zero. A phone player who moved without ever touching the pad is normal (the stick opens where the thumb lands), so a `0` here is not evidence of no input; `pointer_downs` is the input count |
| `tap_source` | text: who tapped Play - `input`, `input-late`, `boot-replay` or `synthetic`, the same four values as `load_tap_source` and read the same way. `null` means the probe ran before the tap source was known, not that there was no tap |
| `first_collect_m` | whole metres from the session's **spawn point** to where the player stood when they picked up their first item, capped at 100,000. It is a distance from the spawn, not from the item, so a player who wandered and came back reads a small number. `null` means the session never collected anything or the spawn was not recorded - a `0` would claim they collected on the spot, which is a real reading and must not be confused with never collecting |
| `hidden_count` | count of times the page went hidden (`visibilitychange` to hidden) during the session, cumulative, capped at 1,000. Written with `GREATEST`, so out-of-order pings never walk it back. `0` is a session that stayed in front; `null` is never reported. Read beside `hidden_ms` (time hidden, milliseconds, capped at 86,400,000) and `hidden_back_at` (when it last came back, `null` if it never did) |
| `hidden_ms` | milliseconds the page spent hidden during the session, cumulative and `GREATEST`-written like `hidden_count`, capped at 86,400,000 (24 h). `0`/`null` as above. A session with a large `hidden_ms` is not a short session: its timing columns are wall-clock and include the time it was away |
| `hidden_back_at` | timestamptz: when the page last came back from hidden. `null` means it never came back, which is the ordinary case for a session that ended in the background |
| `last_screen` | text, cut to 40 characters: the last screen the client reported - the open panel's name, or `world` when no panel is open. It is a label the client sends, so an unknown label is a client's word, not a schema error. `null` means no ping carried one |
| `frame_p50` | whole milliseconds: the median interval the browser actually delivered during the first ten seconds of play, capped at 2,000 (the same bound the loop drops at). `null` is a session that never drew a frame - never a `0`, which would read as a perfect one. Read it with `frame_n` |
| `frame_p95` | whole milliseconds: the 95th-percentile interval over the same ten seconds, same cap and same `null` meaning |
| `frame_n` | count of intervals in the frame sample, capped at 100,000. It is part of the reading, not a footnote: a p50 from four frames is not a claim about a session. `null` means no sample |
| `frame_split` | jsonb: the share each stage of a frame took, in per-mille of the interval - `start`, `update`, `camera`, `hud`, `render`. The five must sum to 1,000 or it is not stored. `null` means no sample; a stage the game does not have is absent rather than `0` |

Index: `(player_id, started_at)`. Retention: rows older than **30 days** are deleted, swept at most once an hour on insert.
The funnel only needs recent sessions, so it does not keep history.

`arrivals` is a different table with a different meaning, and **the column name and the contents disagree**: the table is
keyed on `session_id`, and the join path fills that column with the **player id** (`recordArrival`, `server.js:693`:
`VALUES ($1,$1,$2,$3,$4)` with `ON CONFLICT (session_id) DO NOTHING`). **So the schema is per-session-shaped and what it
holds is one row per player, written at the join.**

**Measured 28 Dec 2026: 983 rows, 979 distinct players, 966 rows where `session_id = player_id`.** It is the social record
behind the welcome line ("N people walked into your city") and the traveler card (which reads the newest row's `from_city`).
Nothing in the funnel writes to it.

**When the number is read: `arrivals` counts players who joined, never visits.** A per-player rate over it is fine; a
per-session or per-visit rate over it is not, and **a returning player who resumes from a stored account adds nothing** - on
28 Dec the only returning session in eleven days (three sessions, two of them before the recorder) had **zero** rows here.
A second row for one person would be a second account, not a second visit.

The 20 Dec 2026 measurement recorded here earlier (665 rows across 128 accounts) does not match this one; the insert has
used the player id since at least the current call site, so **read the table by what the code writes rather than by the
older number.**

## The load sample, and which taps count

`load_ms` and `load_tap_ms` are measured in the browser and ride the next ping; the first sample of a session wins, because
that is the load the player actually waited for.

**`load_ms` MEANS TWO DIFFERENT THINGS AND THE COLUMN DOES NOT SAY WHICH.** On a cold arrival the landing city is built
*silently, behind the card* (`startPrebuild`). A player who taps Play before that build finishes waits for the build itself,
and `load_ms` is the whole thing; a player who taps after it finishes waits only for the reveal, and `load_ms` is the reveal.
Measured 2 Jan 2027, both in the same column: **22,870 ms** (a first arrival on a realme RMX5120 who tapped at 488 ms, so the
build was still running) and **559 ms** (a returning player whose prebuild had finished before the tap). Neither number is
wrong and they are not comparable. Read `load_split`'s `built` mark for the build itself, and treat a small `load_ms` as "the
world was already there", not as a fast boot. Until the split is populated for a session, a `load_ms` under about 1,500 ms is
a reveal and not a build. They are different numbers from `first_move_ms`: `load_tap_ms` is the tap to
the first frame the player *could* move, `first_move_ms` is the tap to the first movement, so it includes however long the
player took to press a direction. Read `load_tap_ms` against the bands measured on the two real sessions of 13 December; read `first_move_ms` as an
upper bound.

### Frame time: how the game feels on the device that played it

`frame_p50`, `frame_p95` and `frame_n` are the intervals the browser actually delivered during the first ten seconds of play,
in whole milliseconds, sampled while the first-touch probe is armed and sent once with it. They are the interval the player
waited for, not the work the loop did, because the frame a player did not get is what they feel. A gap over two seconds is
dropped: that is a backgrounded tab or a stall, and letting it define the p95 of a session that was otherwise fine is how a
number stops meaning anything. **`frame_n` is part of the reading** - a p50 from four frames is not a claim about a session.
A session with no frames has nulls, not zeros: a device that never drew a frame has no frame time, and a zero would read as a
perfect one. First sample wins, like the rest of the probe.

**The bound is one number in three places and it is 2000 ms.** The loop records an interval only if it is under 2000 ms; the
server's cap for `frame_p50` and `frame_p95` is the same 2000 (`FRAME_MS_CAP`), so a stutter at 1,400 ms is stored as 1,400
rather than flattened to a second; and a value the loop can send always fits. Before #1674 the server capped at 1,000 while the
loop dropped only at 2,000, so the sessions this measures - the ones that stutter - were the ones the column could not express.
A test reads both constants and fails if they ever disagree.

**`frame_split` is the share each stage of a frame took, in per-mille, over the same ten seconds.** The five stages are `start`
(the wait for the browser's next frame slot), `update` (the player step), `camera`, `hud` (the rest of the world and the HUD),
and `render` (the draw submission). Shares rather than milliseconds, because absolute frame times are a property of the machine
and the share is a property of the game: the only device that answers the question is the one that plays, so the sampler runs
for every player during the probe window. The five must sum to 1000 or the split is not stored, and a phase the game does not
have is dropped. Read `start` first - on a fast machine it is most of the interval, and it is the part the game is not
responsible for; the shares of the remaining four are the game's own work.

**`frame_n` is the size of the sample, and it belongs beside the percentiles**: a p50 from four frames is a device that had just
started drawing, and a p50 from 900 is a device that ran the whole ten seconds. Read them together or the percentile is a claim
about nothing. It is capped at 100,000 frames, which no ten-second window can reach.

### Reading the split

`load_split.marks` are offsets from the moment the load started, so the first mark (`data`) is how long the city's own data
took to arrive and the gap between two stage marks is that stage's build. `frames`/`frameMs` are the frame yields the builder
took - on a phone a frame is expensive, so a build that hands one back every 120 ms can spend most of its time waiting for
itself to be allowed to continue, and that shows up here as a large `frameMs` against a small number of frames. `tasks` are
the cheap task yields. A mark of `built` means the world was complete; `reveal` means the player could see it. The split is
written with the first sample of a session and never rewritten.

`assets` is how many prop files (.glb/.png) the browser requested since the load began, and `assetBytes` their size. It is
counted from the browser's own resource timing, not from the code that fetches them, so it is the number a duplicate-fetch fix
has to move: on 2 Jan 2027 a cold hub build requested the same road colormap five times and the same city texture four times.

**The split is untrusted input.** It is rebuilt field by field on the server (`sanitiseLoadSplit`): a label must be one of
the stages listed in `public/boot-stages.json` (the same list this page names) and is cut to 24 characters; a time must be a
number between 0 and the same 10-minute ceiling as the load, and a mark that fails either test is **dropped, not repaired** -
a junk time stored as 0 would read as "this stage happened at the start", which no device measured. At most 24 marks, and only
the known fields. A counter that is not a number is stored as null, so the row says "not reported" rather than claiming zero.
The split is dropped whole only when it is not an object or carries no valid mark, and the load number is stored anyway - the
extra can never cost the measurement.

**Read `load_tap_source = 'input'` by default.** `synthetic` is a script's `.click()` and `boot-replay` is the early join the
inline script replays after the bundle arrives, which carries the player's real tap but not a real first paint of the world.
Filtering on `input` drops every machine by construction, and it sits on top of the `test_marker` exclusion that already
keeps rigs out. A row with `load_tap_ms` null is not a zero: it means the tap could not be trusted, and it stays out of any
average.

## What t0 is
The tap. `first_*_ms` are measured from the moment the player taps Join or Continue adventure, not from the moment the
world finishes loading, so the intro and the world load are inside the number. The load time itself is measured separately.

## Reporting rules
- **Medians and p90. Never means.** A single 40-second load drags a mean and tells you nothing about the other nine.
- **Every step shows its own denominator.** A step's count is the number of sessions that reached it, and a null is not a
  zero: a session that never moved has `first_move_ms` null and must not be averaged in as 0.
- **New versus returning comes from the player's whole history**, not from the rows in the window. New means the session
  started within an hour of `players.joined_at`. Otherwise every existing player reads as new on the first day of any window.
- **Reloads are their own cohort.** A session that starts within 60 seconds of the same player's previous session is flagged
  and reported separately: reloads are exactly what a slow first load produces, and they land in "returning" with a tiny
  first move time, which would flatter the numbers if folded in.
- **A row is a page load, not a person.** Any per-player figure is a `GROUP BY player_id` over the window, and any per-person
  rate states which denominator it used.

## Two clocks, and which one is honest

`players.progress.<step>` is when the **server first received** the news, written by `markProgress` at the moment a ping
carried that step. It lags the player's own action by up to one ping interval.

`funnel_sessions.first_move_ms`, `first_collect_ms`, `first_stamp_ms` (and the same three columns on `arrivals`) are
the client's **milliseconds from the tap**, measured where the thing happened. That is the clock a player
experiences.

Measured on the two real sessions of 2026-12-13, the receipt clock lags the client clock by 0.2-0.4 s on all three
events for both players - the first move, the first collect and the first stamp - which is exactly one ping. There is
no larger disagreement anywhere in those rows. (An earlier version of this section claimed a 20.3 s gap for Dinkan's
first pickup. That was my arithmetic error on an epoch-millisecond value, not a property of the data: the two clocks
agree there too, within 0.28 s. Corrected 2026-12-13.)

**Use the client clock for every "when".** Since #343 the server also copies the client's three numbers into
`progress.firstMoveMs`, `progress.firstCollectMs` and `progress.firstStampMs`, first touch only, so a query that only
has `players` can read the honest clock too. Never mix `progress.moved/pickup/stamp` (receipt times) with
`funnel_sessions.first_*_ms` (event times) in one median.

## One ruler for durations

Every duration this funnel stores is on the browser's **monotonic** clock: `performance.now()` and the event's
`timeStamp`, which share the page's time origin. That covers `first_move_ms`, `first_collect_ms`, `first_stamp_ms`,
`first_play_ms`, `load_ms` and `load_tap_ms`, and the same three first-touch columns on `arrivals`.

The wall clock is for dates, not durations: `started_at` (the row's insert time), `arrivals.started_at`,
`players.joined_at`, and `players.progress.moved`, `.pickup`, `.stamp` and the other step keys (receipt times, epoch
milliseconds).

The three copied keys are the exception, and getting them wrong is easy: `players.progress.firstMoveMs`,
`firstCollectMs` and `firstStampMs` hold the **same monotonic durations** as the funnel columns - `markProgressClock`
copies the client's number under its own key (#343) - so they are durations, not dates, and they are refused if negative
(#486). `progress.moved` is a date; `progress.firstMoveMs` is a duration.

**A wall-clock difference is not a duration.** Subtract two wall-clock timestamps and the answer moves if the device's
clock is adjusted, resynced or set by the player - it can be negative, or hours long, with nothing in the row to say so.
Two readings on the monotonic clock cannot: it only goes forward, at one rate, for the life of the page.

Until 15 Dec 2026 the first-touch marks were wall-clock deltas (`Date.now()` minus `Date.now()`) while the load sample
and the tap mark were already monotonic, so two rulers lived in one row and nothing recorded which family a number came
from. Since #485 the tap clock is `performance.now()` too, so every stored duration is on one ruler and a device clock
change cannot move any of them. The zero points did not change: t0 is still the tap, `started_at` is still the insert.

**A negative duration is a clock jump, not a player.** The server refuses a negative `first_*_ms` and clamps a load
sample into range, so one should never land. The check that it stays that way, worth running whenever a duration looks
wrong:

```sql
SELECT 'funnel' AS tbl, session_id, first_move_ms, first_collect_ms, first_stamp_ms, first_play_ms, load_ms, load_tap_ms
FROM funnel_sessions
WHERE first_move_ms < 0 OR first_collect_ms < 0 OR first_stamp_ms < 0 OR first_play_ms < 0 OR load_ms < 0 OR load_tap_ms < 0
UNION ALL
SELECT 'arrivals', session_id, first_move_ms, first_collect_ms, first_stamp_ms, NULL, NULL, NULL
FROM arrivals
WHERE first_move_ms < 0 OR first_collect_ms < 0 OR first_stamp_ms < 0;
```

A row here means the write path stopped being one ruler, not that a player did something strange.

Both writers refuse a negative, so this returns 0 rows by design, and 0 rows from a query that has never returned anything
is indistinguishable from a broken query. So the same predicates run over a CTE of literal rows first - one negative, one
clean - and the answer must be exactly the negative one:

```sql
WITH sample(tbl, session_id, first_move_ms, first_collect_ms, first_stamp_ms, first_play_ms, load_ms, load_tap_ms) AS (
  VALUES ('literal', 'jumped', -5::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int),
         ('literal', 'clean',  1200::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int)
)
SELECT tbl, session_id FROM sample
WHERE first_move_ms < 0 OR first_collect_ms < 0 OR first_stamp_ms < 0
   OR first_play_ms < 0 OR load_ms < 0 OR load_tap_ms < 0;
-- expected: exactly one row, session_id = 'jumped'
```

## Human filter (read this before any number)

`test_marker IS NULL` is not the same as "a person". Four things slip through it: QA accounts named
`Explorer####<Name> QA`, browser probes whose user agent is a headless Chrome, scripted probes whose user agent is
`curl`, and scripted probes whose user agent is `node`. On 2026-12-13 every one of the three "unmarked" arrivals in 24
hours was one of the first three. Use this CTE for any sentence that says "players":

```sql
-- humans only: unmarked by the rig marker, and not one of our own probes
WITH human AS (
  SELECT p.id FROM players p
  WHERE p.test_marker IS NULL
    AND p.name NOT ILIKE '% QA'
    AND coalesce(p.ua,'') NOT ILIKE '%curl/%'
    AND coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%'
    AND coalesce(p.ua,'') <> 'node'
)
```

### The marker is only as good as the client that sends it, 2026-12-23

`test_marker IS NULL` is a filter over a marker that something has to SET. On 23 Dec seven players joined production from this
sandbox between 12:44 and 13:01 UTC — a voice test, two in-world render runs and a probe, all driven over the devtools protocol —
and every one arrived unmarked, because a CDP-driven page sends no headers unless it is told to. The `human` CTE below dropped
them anyway (`%HeadlessChrome%`), which is why the numbers stayed readable, **but the cohort query in `/home/sandbox/cohort.js`
does not apply that CTE and would have counted them as people.** They were marked afterwards by user agent
(`UPDATE players SET test_marker='rig' WHERE ua LIKE '%HeadlessChrome%' AND test_marker IS NULL`, 7 rows, reversible because the
UA stays). `ops/rig/lib/cdp.mjs` exists so a CDP driver can send the same marking headers before its first navigation, **but it
has no callers in this repository**: the in-tree rigs call `markHeaders` directly, and the drivers that joined unmarked were ad-hoc
scripts outside the tree. **The marker therefore still depends on each driver remembering**, and the check that catches a forgetful
one is after the fact and runnable: `DATABASE_URL=... node ops/rig/unmarked-check.mjs` exits non-zero when an unmarked headless
account exists, and `node ops/rig/run.mjs <driver.mjs>` runs a driver and then that check, **so a driver that forgot the marker fails
the same run that created the row** rather than being cleaned up by hand an hour later.

The lesson is the one this file keeps relearning: **the cohort filter is only as good as the marker, and a filter that names
"not a person" by absence is measuring the marker's coverage, not the player's existence.**

### `ua = 'node'`, added 2026-12-15

A client that sends Node's default fetch user agent joins as an unmarked player and reads as one in every query that
only checks `test_marker`. Twelve such players existed by 2026-12-15, in three groups of four: 12-13 16:36, 12-14 12:40
and 12-15 01:05 UTC. Each group is two pairs about 0.6 s apart with 20 to 27 s between the pairs, every name matches
`[A-Z][a-z0-9]{4}`, and every session has no city, no `load_ms`, no `load_tap_ms`, no `load_tap_source` and no
`first_move_ms`. One of the twelve moved. That is a script, not four people, and it inflates any count that does not
exclude it: on 2026-12-15 the "unmarked session in the last 120 minutes" set was four of these and nothing else.

The twelve are now marked `rig-ua-node` so every tool that only checks `test_marker` is honest without changing, and the
exclusion stays in the CTE and in the cohort query as well, because the marker is a label a future row could arrive
without. The exclusion is by UA and not by account, because the accounts are indistinguishable from a player's row apart
from the UA. Nothing is blocked on a UA either: the join endpoint logs a `[JOIN_SHADOW]` line when one IP passes ten joins a
minute and refuses nothing, so a real arrival on an unusual client is seen rather than turned away. If this UA pattern
turns out to be one of ours, the twelve rows are still the only sample of it and should be read, not deleted.

The exclusion is inline in the report query, the cohort cross-check and the lost-t0 weekly check, not only in the CTE
above, because a CTE nobody selects from is a habit written down rather than a filter applied. With it inline, 2026-12-15
07:10 UTC, seven-day window: **3 new sessions, 2 returning, 5 moved**, and the cross-check reads 5 sessions of which 4 are
first-ever. The lost-t0 check returns 0 rows.

The one-row gap between those two splits is NOT the hour rule working as described, and it is worth writing down properly
because the first explanation of it was wrong. Row level, same window, five sessions from four players:

| player | session start (UTC) | joined (UTC) | gap | `is_new` | first session? |
|---|---|---|---|---|---|
| p_7b93... | 12-13 04:27:45 | 12-13 04:27:45 | 0.1 s | true | yes |
| p_ed33... | 12-13 04:33:09 | 12-13 04:33:08 | 0.04 s | true | yes |
| p_ed33... | 12-13 04:35:06 | 12-13 04:33:08 | 117 s | **true** | **no** |
| p_81da... | 12-14 13:11:56 | 12-01 19:06:06 | 12 days | **false** | **yes** |
| p_52c7... | 12-14 13:31:07 | 12-01 20:18:02 | 12 days | **false** | **yes** |

So there are two effects of opposite sign, not one: a second session 117 s after joining is filed `new`, and two players
whose account existed 12 days before their first funnel session are filed `returning`. They cancel to a gap of one. No
`joined_at` is null anywhere in this window, so a NULL comparison is not the mechanism here, though it would be one: the
`CASE` falls to `ELSE returning` on a null gap, and the doc's advice is to write the test as
`coalesce((started_at - joined_at) < interval '1 hour', false)` and to report the count of null join times next to it rather
than let a default decide silently.

`is_new` answers "was this session close to the account's creation", and the cross-check answers "was this the player's
first session". They are different questions and they agree only by coincidence at small n. Two structural differences
will produce their own one-row gaps later and look like the hour rule: the cross-check has no seven-day window and no
`%:anon` exclusion, while the Report has both. When the two disagree by more than one or two rows, read the rows before
believing either explanation.

Baseline, 2026-12-13 09:00 IST, with this filter applied: **0 sessions, 0 arrivals, in the two hours and in the 24 hours
to that minute.** Unfiltered, the same windows hold 1 session and 1 arrival in two hours, 80 and 86 in two hours when the
rig marker is the only exclusion, and 3 unmarked arrivals in 24 hours - and every one of those three is ours (two
`Explorer####<name> QA` accounts, one `curl/7.81.0` probe). So the honest headline for that period is that
**no human arrived**. Say it plainly when it is true: at n=0 the next fix cannot be chosen from this table, and a rig
guest is not a player.

## Report query

Sessions in a window, newest first, with the cohorts separated. `started_at` is the **insert time** (when the login or
resume call wrote the row), not t0. Never subtract it from `first_*_ms`; t0 is the player's tap and it is not stored.

```sql
WITH s AS (
  SELECT f.*, p.joined_at,
         LAG(f.started_at) OVER (PARTITION BY f.player_id ORDER BY f.started_at) AS prev_start
  FROM funnel_sessions f JOIN players p ON p.id = f.player_id
  WHERE p.test_marker IS NULL
    AND coalesce(p.ua,'') NOT ILIKE '%curl/%'      -- #503 the four probe shapes, inline, because this query is the one
    AND coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%'  -- people run: a CTE defined above and never selected from is a
    AND coalesce(p.ua,'') <> 'node'                -- habit written down, not a filter applied
    AND p.name NOT ILIKE '% QA'
), w AS (
  SELECT *, (started_at - joined_at) < interval '1 hour' AS is_new,
            (prev_start IS NOT NULL AND started_at - prev_start < interval '60 seconds') AS is_reload
  FROM s
  WHERE started_at >= now() - interval '7 days'   -- filter AFTER the LAG, so a reload whose previous session sits just
                                                  -- outside the window is still flagged
    AND player_id NOT IN (SELECT player_id FROM funnel_sessions WHERE session_id LIKE '%:anon')
)
SELECT CASE WHEN is_new THEN 'new' ELSE 'returning' END AS cohort,
       is_reload,
       count(*) AS sessions,
       count(first_move_ms) AS moved_n,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY first_move_ms) AS move_p50,
       percentile_cont(0.9) WITHIN GROUP (ORDER BY first_move_ms) AS move_p90,
       count(first_collect_ms) AS collected_n,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY first_collect_ms) AS collect_p50,
       count(first_stamp_ms) AS stamped_n,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY first_stamp_ms) AS stamp_p50
FROM w GROUP BY 1, 2 ORDER BY 1, 2;
```

**Cross-check for the cohort split:** `nth = 1` over the player's full history, independent of `joined_at`:

```sql
SELECT count(*) FILTER (WHERE rn = 1) AS first_ever_sessions, count(*) AS all_sessions
FROM (SELECT f.session_id, row_number() OVER (PARTITION BY f.player_id ORDER BY f.started_at) AS rn
      FROM funnel_sessions f JOIN players p ON p.id = f.player_id
      WHERE p.test_marker IS NULL
        AND coalesce(p.ua,'') NOT ILIKE '%curl/%'
        AND coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%'
        AND coalesce(p.ua,'') <> 'node'
        AND p.name NOT ILIKE '% QA') t;
```

If the two splits disagree by more than a few percent, say so in the report rather than picking one.

## Why `%:anon` is excluded
`SID_OF` returns `anon` when a request carries no well-formed session id. Those rows can only come from a request that did
not name a session, so their first-touch columns are meaningless and they would read as sessions that never moved, diluting
every denominator. The filter stays in the report query even though the ping normalises the sid, because a future caller can
always send a bad one.

## Weekly check: a play path that lost its t0
The removed fallback means a load that reaches play without a tap records nothing rather than a wrong number. That is
visible only if something looks for it: a player who moved but has no funnel row is the signature.

```sql
SELECT a.player_id, a.moved, a.joined_at
FROM arrivals a JOIN players p ON p.id = a.player_id
WHERE a.moved
  AND p.test_marker IS NULL
  AND coalesce(p.ua,'') NOT ILIKE '%curl/%'
  AND coalesce(p.ua,'') NOT ILIKE '%HeadlessChrome%'
  AND coalesce(p.ua,'') <> 'node'
  AND p.name NOT ILIKE '% QA'
  AND NOT EXISTS (SELECT 1 FROM funnel_sessions f WHERE f.player_id = a.player_id)
ORDER BY a.joined_at DESC LIMIT 50;

-- and the orphan count on its own, because the JOIN above silently drops an arrival with no players row, which is one of
-- the anomaly shapes this check exists to find. 656 such rows existed on 2026-12-15, all older than the players table.
SELECT count(*) AS arrivals_without_player FROM arrivals a WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.id = a.player_id);
```

Run it weekly. Any row is a play path with no tap clock, and it gets investigated rather than explained away.

## Cold arrivals: why the load sample is empty, and what to read instead (#385)

Read this before treating an empty `load_ms` / `load_tap_ms` / `load_tap_source` as missing data.

**Fixed on 27 Dec (#1462ae, #903 and #904): a cold arrival now records its load.** Everything below about the prebuild still
holds and the prebuild still starts at page load - what changed is that the tap which lands while that load is still running is
adopted by the mark instead of being dropped, so the sample is built with `tapSource = input` and a real tap-to-playable, and a
tap that lands after the reveal labels it `input-late` with `load_tap_ms` null. Measured on the rig, before and after on the
same driver: before, `load_ms`/`load_tap_ms`/`load_tap_source` all null; after, `load_ms 8155, load_tap_ms 849,
load_tap_source input`. The nulls that remain in the table are history from builds before that, and `input-late` only starts
appearing from that build on. Read the rest of this section as the account of the defect, not as the current behaviour.

The sequence. `startPrebuild()` calls `loadCity(id, {silent:true})` while the page is still loading, so the load's mark is
created and the tap fields are cleared **before any tap can exist**. The player then taps the card; `enterWorld()` calls
`revealPrebuild()`, which reveals the city that is already built and stamps `tPlay` on that same pre-tap mark. Its
`tTap` and `tapSource` are therefore null, and the server's `loadMark` rejects any source that is not `input`, `synthetic`
or `boot-replay` by design, so the sample is dropped and never retried. A load the player triggers by tapping (travel, a
second city) is marked after the tap and records normally - that is where the `input` rows come from.

The prebuild starting at page load is deliberate and is not a bug to fix. It is what lets the card appear over a world
instead of a spinner, and the world behind the card is doing real work on a phone. Do not move it to the tap to make the
attribution neater; that trade was made with the numbers in hand.

So for a cold arrival read `first_play_ms`: the milliseconds from the session's tap (`state._sessionT0`, which is the tap
and only the tap, with no fallback) to the first frame the player can move, stored once per session like the other
first-touch times. It is not a load time and must not be reported as one - on a cold arrival the world was already
loading behind the card, so part of that wait is the join round trip. It is the wait the player actually had after
committing, which is the number the onboarding funnel exists to answer.

## `goal_offered` is the daily line's column, not the session's goal (#1462ae follow-up)

`goal_offered` is written by the client from one place only: the point where the HUD's **daily line** draws a goal
(`state._sessGoal !== pick[0]`). That line is not the only goal surface - the **mission pill** owns the same slot while it has
something to say, and the render function returns before the write when it does (`ms !== 'collect'`). A first session therefore
leaves `goal_offered` null **by construction** whenever the pill is up, which on a fresh arrival is the whole session.

`goal_reached` is a different call site: `bumpGoal` writes it when a goal's counter moves, and it only requires the goal to be in
the offered *set*, not that the session was ever given it. It also keeps the **latest** goal, so two moves leave one value.

Measured on the rig, 27 Dec: the client sent `{"field":"reached","goal":"collect"}` then `{"field":"reached","goal":"stamp"}`,
both 200, and never sent `offered`; `#daily-label` did not exist in the DOM at all, because the pill was showing "Stamp". The row
read `goal_reached = 'stamp'`, `goal_offered` null. That is the goal surface working as written, not a lost write.

**So do not read `goal_offered` as "was this session given a goal".** Read it as "did the daily line draw one". On a first
arrival the answer is null and the goal that was actually on screen is the pill's.

## 'input' is not a person (#385 follow-up)

`load_tap_source = 'input'` means the browser reported a trusted event. It does not mean a person was there.

A browser driven by automation - a capture rig, an ad shoot, a debugging protocol - produces `isTrusted: true` and lands
in the `input` bucket exactly like a thumb on a phone. Measured Dec 14: two unmarked accounts (Explorer2508, ChatDesk)
wrote 15 sessions in 36 minutes against production, every one reading `input`, with repeated cities and a burst pattern;
nothing in the source label distinguished them from players. They were only visible by looking at the accounts. Both are
now marked `test_marker = 'rig'`, and with them marked there were zero unmarked funnel sessions in that two-hour window -
all of the traffic was automation.

So `input` filters out synthetic clicks and boot replays. It does not filter out machines. Before treating an `input` row
as a human: check the account's `test_marker`, the session burst and the name pattern, and put the `x-vagro-test` header
on any browser we drive ourselves so the row is marked at the source instead of being swept up afterwards.

Corollary for numbers: a `first_play_ms` from a rig is a rig's number. The first three production values (735, 760, 761 ms)
came from Explorer2508 and are not a baseline for anything human.

## The chat column, and where it changed (#1377)

`arrivals.chat` and `funnel_sessions.chat` mean "this player talked in the world chat". **Rows written before 3cee3bd
(PR #658, 20 Dec 2026, 2:14am IST) do not mean that.** Until that commit the chat route marked the arrival as its first
statement - before the rate limit and before any validation - so a message refused with 429, an empty body, an unknown
room or a safety rejection all set `chat = true`. From 3cee3bd the mark is written only in the accepted branch.

So: a series that steps down across that date is the fix landing, not the players going quiet. Say which side of the line
a chat figure sits on whenever one is quoted, the same way #1338 requires for goal completions. Do not clean the old rows -
the column cannot tell a refused message from an accepted one after the fact, and a player who later chatted legitimately
has the same row, so any cleanup would delete real ones.

The client's own daily goal was never affected: `bumpGoal('chat')` runs only after the POST resolves, and `api()` throws on
any non-ok response, so a refused message never advanced it.

**One writer, from #1380.** `chat` is written only by the chat route, and only in its accepted branch, on both tables. Before
that it had a second writer: the client's ping mapped its `chat` step onto these columns, so `arrivals.chat` was
server-authoritative through one door and client-asserted through the other, and `funnel_sessions.chat` had only ever had the
client's claim. The client's claim was correct at the time - it marks the step after the POST resolves - but the guarantee
was "the client does not lie today", not "the client cannot lie". The ping no longer maps that step; if a future client marks
it optimistically, the column cannot record it.

## Invite attribution, and the two things called "invite" (#516)

`players.referrer` holds one of four things, in this order of precedence: `ref:<code>` when the join carried an invite
code, the Referer header when the browser sent one, the client's own `document.referrer`, and the literal `none` when
nothing said anything. The invite code wins over the header on purpose: a `?ref=` is a deliberate act by the person who
sent the link, a Referer is an accident of how the browser got there, and an invite silently overwritten by whichever
site the player clicked through measures the wrong thing.

Reading it afterwards is one hop: `SELECT referrer, count(*) FROM players WHERE referrer LIKE 'ref:%' GROUP BY 1` gives
which code produced how many players, and those players join to `funnel_sessions`, `arrivals` and `stamps` like any
other. What it does not give is a graph. Nothing records "A invited B" as a relationship, so the funnel can say which
code brought a player and cannot say how many friends a player brought without reading the code as the inviter's id.
One hop is enough for what we want to know now; do not read this as a referral tree.

Two mechanisms are called invite and only one of them can attribute anything. The **Friend invite** in the game makes a
code on the server that lives ten minutes in memory for live co-presence: it stores nothing, so a join through it is
recorded as `none`. The **invite link** is `?ref=<code>` on `/play`, captured when the page loads and kept in
`sessionStorage` until the join, and it is the one that ends up in `players.referrer`. If a report says an invite brought
someone, it is talking about the link, never the ten-minute code.

## Which column a first-move number came from (#1424j, 20 Dec)

**Read this before quoting any first-move figure, because for the ten sessions on record the answer depends on the column.**

The timing columns (`first_move_ms`, `first_collect_ms`, `first_stamp_ms`, `first_play_ms`) and the boolean columns
(`moved`, `stamped`, `collected`, `travelled`) were written by different client paths at different times:

| window | what is written | what is empty |
| --- | --- | --- |
| to 2026-12-15 | the timing columns | the booleans (the columns did not exist on this table yet) |
| four rows on 2026-12-16 | the booleans | the timing columns |
| from 2026-12-20 | both, in the same ping | nothing |

- The timing columns were introduced on 2026-12-13 (#298, #303). The boolean set was added to `funnel_sessions` on 2026-12-16
  10:37 IST (#598).
- The four Dec-16 rows with booleans and no timing are **automation**, not players: `arrivals.ua` is `node` for all four. They are
  the rows the Human filter section already says to strip.
- No build id was recorded for those sessions, so why their client sent no timing is a hypothesis (a cached pre-#598 bundle) and
  not a finding. Do not promote it.
- On 2026-12-20 the write path was verified working end to end on a fresh session: `first_move_ms` 4809 and `first_play_ms` 971
  written in the same ping as `moved = true`, with `players.progress` carrying `firstMoveMs` 4809 and `firstCollectMs` 5919.

So: a number built on `first_move_ms` is honest for sessions up to Dec 15 and for sessions from Dec 20, and empty for anything in
between. **Every report names its column and the window it covers**, and nobody derives a "players stopped moving" conclusion from
a column that was simply not being written.

## The cold-load figure, and how to repeat it (#1424j, 20 Dec)

Warm headless numbers are not the number a player meets. Measured with `rig/coldload.js`: a fresh Chrome profile (no cache, no
service worker), `Network.setCacheDisabled`, `Emulation.setCPUThrottlingRate 4`, one navigation to `/play`:

- DOMContentLoaded **539 ms**, `window.__lk` **3784 ms**, first frame after it **5286 ms**, join to playable **5991 ms**
- **460 KB** over **16 requests**; largest a 126 KB chunk, then `app.js` at 155 KB

**5991 ms is the number to beat.** Anything about chunking, code splitting or bundle size is judged against it, and any new figure
is only comparable if it is taken the same way - empty profile, 4x throttle, same navigation.

## Two counts, never one claim (main, 21 Dec 12:10am)

`join_views` proves a pre-Play view can be counted. It does not prove that views minus joins in `players` equals pre-Play
abandonment, and those are different claims. The two sides are different units: one person who loads the card three times and
joins once is three views and one join, and someone who joined yesterday and reloads today is a view and no join.

So report **views** and **joins** beside each other, each with its own window and its filter named, and do not print a ratio or
call the difference a drop until a view can be matched to its own Play or continue result inside the same visit. When that
matching is built, keep it minimal and aggregate: one visit id on the view row and the same id on the join, no per-person
history, nothing that turns a funnel into a trail.

This rides with #1424l rather than standing alone, on main's instruction, so the release manifest says why the doc moved.

## `hint_at_3s` changed what it asks, 2 Jan 2027

The column was added to answer one question - did the player see the prompt at three seconds - and it sampled `#move-hint`.
That element is gated on touch, so on a desktop it was hidden by design and the column could only ever read `false`,
whatever the player saw; ten of eleven real sessions had no reading at all and the only one that did was a desktop `false`.
It was measuring a card that browser was never going to draw, which is the same defect as a counter that can only say zero.

**From 2 Jan 2027 (`#1230`) it asks whether the game was showing the player any guidance**: the walk card on a phone, or the
mission line, which every player gets on every device. Proven both ways on the same desktop twenty minutes apart - a session
at 11:57:29Z read `false` with the mission line visibly on screen, and one at 12:07:50Z read `true` after the change.

**What a reader must know before comparing dates.** Rows written before 2 Jan 2027 answer "was the touch-gated card on
screen", and on any non-touch device that answer is `false` by construction. Rows from that date answer "was any guidance on
screen", which is `true` for almost anyone at three seconds and `false` for anyone still on the join card. The two
populations are not comparable, and neither is a claim about whether a player read anything: the mission line is on screen
whether or not anyone looked at it.

**The same rule, stated once**: a boolean on this table that can only ever take one value on a whole class of device is not a
measurement. `pad_touches` was the other one - it counted pointerdowns on an element that is `pointer-events: none`, so it
read `0` on every session until it was moved to where the stick is actually taken (`#1645`).

## What a session row is evidence of (1 Jan 2027)

Two sessions were called real arrivals on 1 Jan. superwince reads like a person in every column. Huu's start came through
the boot replay, `moved` is false, all six position rows are the spawn point to two decimals, and nothing was collected,
stamped or said in 45 seconds. The count that reached the owner said two people arrived, so a session now carries one of
three states and each one means exactly one thing when it is quoted:

- **played** - the row carries something a person did: movement, a collect, a stamp, or a chat.
- **booted-and-still** - none of those, and the start came through the replay path (`load_tap_source` is `boot-replay` or
  `synthetic`). This is a boot that stood still. It is not "a person who bounced": a bounce leaves a person's own tap and,
  in practice, some movement.
- **unknown** - none of those, and the start was not the replay path: a trusted tap with no play, or no tap recorded at
  all. Nothing in the row says whether a person or a script produced it, and nothing here guesses.

The rule lives in `arrival-state.js` and the same three facts are computed in SQL in `store.arrivalStates`, served as
`sessionsByArrival` on `GET /api/people` (counts only; `null` when the database did not answer, never zeros). The states
are exclusive and are never summed into each other or into `peopleSince`.
