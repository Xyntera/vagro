# The two real sessions, 2026-12-13

> **KNOWN WRONG AS A MEASURE OF A FIRST ARRIVAL (27 Dec, #1462ae).** Every load figure below was recorded on a session whose
> load sample carried a tap source. On a **cold first arrival the load sample was never stored at all** - the city load starts
> before the player taps, the sample was built with no source, the server rejected it, acked it, and the client stopped sending -
> so a first arrival has `load_ms`, `load_tap_ms` and `load_tap_source` all null. Measured on production on 27 Dec: a marked rig
> joined, moved at 9.2 s, collected and stamped, and its row came back with all three load columns null and `card_tap_ms` 53.
> Of 309 sessions, `load_tap_source` is null on 261, `synthetic` on 40, `input` on 8, and `input-late` never once.
>
> **What that means for the bands below: they describe travel and return loads, not arrivals.** The numbers stay as history. The
> cold-arrival reading is `input-late` with `tapMs` null - the load is known, tap-to-playable is not - and it only starts
> arriving after #1462ae shipped. **Do not rebuild a judgement on these bands as though they were arrival data.**

The first two sessions that pass the human filter in `ops/FUNNEL.md` (unmarked, no ` QA` name, no `curl/`, no
`HeadlessChrome` UA). Both arrived from `loxleyswap.com` and both ran Android Chrome 158 with tz_offset 330 (IST).
Everything below is what the database holds. Where a sentence goes beyond a stored row it says so.

The query behind every row: `SELECT` over `players`, `arrivals`, `stamps`, `traveler_meets`, `funnel_sessions`,
`drop_claims`, `postcard_reads`, filtered to `p.name IN ('Dinkan','Explorer8092')`, ordered by time. Times are UTC.

## Dinkan - p_7b9326aefa7c7afeae

Note on the first two rows: the arrival row lands 0.1 s after the join, so it is the join's own record rather than a
flight. Why it names delhi with `from_city` elysiumhub is not established by any row here - the stamp and the
traveler are both in elysiumhub, and the player's final city is delhi.

| time (UTC) | +s | what happened | source |
|---|---|---|---|
| 04:27:45.231 | 0 | joined, guest, district `none` | `players.joined_at` |
| 04:27:45.330 | 0.1 | arrival row written: city **delhi**, `from_city` = elysiumhub | `arrivals` |
| 04:27:45.333 | 0.1 | funnel session opens | `funnel_sessions.started_at` |
| 04:27:52.785 | 7.0 | first move | `progress.moved` |
| 04:28:13.207 | 27.9 | first pickup, as the server received it (0.3 s before the client's own 28.2 s) | `progress.pickup` |
| 04:28:13.5 | 28.2 | first collect, client clock from the tap | `funnel_sessions.first_collect_ms` |
| 04:30:46.423 | 181.2 | stamp in **elysiumhub** | `stamps.at` |
| 04:30:47.760 | 182.5 | met the little traveler in elysiumhub | `traveler_meets.at` |
| 04:32:00.804 | 255.6 | last ping (session ends) | `players.last_seen` |

Final state: 300 points, streak 1, city `delhi`, position (-24.1, -36.1) moving, `facts.visits.elysiumhub = 2`.
300 points = 15 welcome + 120 first stamp + **165 from pickups**.

## Explorer8092 - p_ed3335e67a8861e4ad

| time (UTC) | +s | what happened | source |
|---|---|---|---|
| 04:33:08.965 | 0 | joined, guest, district `india` | `players.joined_at` |
| 04:33:08.997 | 0.03 | arrival recorded in elysiumhub, no `from_city` | `arrivals` |
| 04:33:09.000 | 0.04 | funnel session 1 opens | `funnel_sessions` |
| 04:33:17.9 | 8.9 | first move | `funnel_sessions.first_move_ms` / `progress.moved` |
| 04:33:18.0 | 9.0 | first pickup | `progress.pickup` |
| 04:33:18.7 | 9.8 | stamp in elysiumhub | `stamps.at` |
| 04:33:48.3 | 39.4 | met the little traveler | `traveler_meets.at` |
| 04:35:06.307 | 117.3 | funnel session 2 opens (a return visit) | `funnel_sessions` |
| 04:35:11.3 | 122.4 | session 2 first move (5.0 s into it) | `funnel_sessions.first_move_ms` |
| 04:35:12.0 | 123.1 | session 2 "first stamp" marker (5.7 s in, no new stamp row) | `funnel_sessions.first_stamp_ms` |
| 04:36:14.977 | 186.0 | last ping (session ends) | `players.last_seen` |

Final state: 190 points, streak 1, city elysiumhub, position (-14, -39.4) still, `facts.visits.elysiumhub = 2`.
190 points = 15 welcome + 120 first stamp + **55 from pickups**.

## The gap that matters

Between the first pickup and the first stamp:

- Explorer8092: **0.8 s** (pickup 9.0 s, stamp 9.8 s).
- Dinkan: **153 s** (pickup 28.2 s by the funnel row, stamp 181.2 s).

What the game was telling them during that gap, read from the client as it stands today: after the first move the
phone chip reads `Stamp · Elysium Spire · <N> m` and the city goal bar is up, and the chip keeps naming the spire
until it is stamped. So both players had the same instruction on screen for the whole gap. One followed it in under
a second; the other spent two and a half minutes collecting, worth 165 points, with the instruction still up.

What that means for the third player, stated as a question rather than a conclusion: the chip is a direction, not a
command, and at least one of two real players treated the items as the content and the stamp as something to get to
later. If the third player also collects before stamping, the collect step is not a step at all - it is the game.

## What each of them had on screen at the divergence

Read from the client as it stood when they played (before today's #340 and #341), not from memory:

- Until their first pickup, the screen held the walk card and nothing else. The mission chip, the streak pill and the
  city goal bar were all gated on the first COLLECT (#302/#297), so before that pickup there was one card and no
  direction.
- The first pickup is the moment the chip appeared, reading `Stamp · Elysium Spire · <N> m`, with the city goal bar
  underneath it and the walk card retiring in the same handler.
- From there the chip named the spire and did not change until the spire was stamped. Nothing else on either screen
  was an instruction.

So at the moment they diverged, both players were looking at the same three things: the avatar, the spire with its
distance in the chip, and the city goal bar. Explorer8092 walked to it in 0.8 s. Dinkan kept the same chip up for
153 s while collecting 165 points of items. The screens did not differ; the behaviour did.

Caveat for the third player: today's build shows that chip from the first MOVE instead of the first collect, and the
walk card now names the pad. A player who arrives after #340 sees a strictly more instructed screen at this moment
than these two did, so the comparison for player 3 is against today's build, not against this table.

## What this data cannot say

- **No position trail.** `players.pos` keeps only the last coordinate; there is no ping log and no `positions`
  table, so nobody can reconstruct where either player walked, whether they were stuck, or how long they spent
  within sight of the spire. The 153 s gap is a hole with a start and an end and nothing inside it.
- **No per-pickup log.** Points are a total, so "165 from pickups" bounds the number of items (at 5-25 points each)
  without saying which ones or in what order.
- **Two clocks, one of them late.** `progress.<step>` is when the server first received the news and
  `funnel_sessions.first_*_ms` is milliseconds from the tap. On these rows the receipt lags the event by 0.2-0.4 s -
  one ping - for the move, the collect and the stamp on both players. Use the client clock for every "when"
  (`ops/FUNNEL.md`). An earlier version of this file claimed a 20.3 s disagreement for Dinkan's first pickup; that was
  an arithmetic error on my side, corrected 2026-12-13.
- **No intent.** Nothing here says what either player was reading, thinking or trying to do.

## The trail, now that it is kept (#344)

`positions(player_id, ts, city, x, z)` is live: one row per player per five seconds, written from the ping, pruned to
the funnel retention in the same sweep. Verified on the live domain the day it shipped - a rig walking spawn to the
spire to the east left four rows over 24 s: `(0, -16.6) -> (0, -20.1) -> (0, -20.1) -> (8.9, -20.9)`.

Three questions it answers, as one query each, so player 3 costs a paste rather than an afternoon:

```sql
-- how far did they walk, and how long did they stand still
WITH t AS (SELECT ts, x, z, lag(ts) OVER (ORDER BY ts) pt, lag(x) OVER (ORDER BY ts) px, lag(z) OVER (ORDER BY ts) pz
           FROM positions WHERE player_id = $1 AND ts::date = current_date)
SELECT round(sum(sqrt((x-px)^2 + (z-pz)^2))::numeric, 1) AS metres_walked,
       count(*) FILTER (WHERE sqrt((x-px)^2 + (z-pz)^2) < 0.5) * 5 AS seconds_still,
       round(max(extract(epoch FROM ts - pt))::numeric, 0) AS longest_gap_s
FROM t WHERE pt IS NOT NULL;

-- did they ever get near the spire
SELECT min(round(sqrt(x*x + (z+26)^2)::numeric, 1)) AS closest_to_spire_m FROM positions
WHERE player_id = $1 AND ts::date = current_date;

-- where were they in the gap between the first pickup and the first stamp
SELECT to_char(ts, 'HH24:MI:SS') AS at, round(x::numeric,1) AS x, round(z::numeric,1) AS z
FROM positions WHERE player_id = $1 ORDER BY ts;
```

The rig trail above is the only one in the table so far and it is a rig, not a player: it proves the mechanism, not a
behaviour. The first real trail is the one worth reading.

## What it would take to keep it next time

One table, written from the ping the client already sends every few seconds: `positions(player_id, ts, city, x, z)`,
inserted at most once every 5 s per player and pruned to 14 days. That single table would answer every question
above - where a player went, how long they stood still, whether they ever got near the spire, and whether a long
first-stamp is exploration or a stuck player. It is the cheapest retention evidence the game could keep, and without
it every future session is a start, an end and a guess about the middle.

## What a returning session should look like (#368)

Fixed before the session arrives, so the reading is not invented afterwards. The number is `tapMs` from
`window.__cityLoadSamples`: the tap to the first frame the player can move.

| | tap -> playable | city build (`ms`) | the tap itself |
| --- | --- | --- | --- |
| good | under 1,000 ms | under 2,400 ms | paints an acknowledgement before the build starts |
| between | 1,000-2,000 ms | 2,400-3,000 ms | the band the prebuild was built to remove, and the band that decides whether the chunked build is ever worth three to five days |
| bad | over 2,000 ms | over 3,000 ms | a tap with no visible response |

For reference on the throttled profile (CPU 4x, 1.6 Mbps, cold): city build 2,380-2,470 ms, first visit to playable
8,100-8,600 ms. A real phone on a good connection should come in under both.

## A known limit of the tap source (#373)

`load_tap_source = 'input'` means the tap carried a trusted event timestamp and landed before the card had revealed the world.
There are two trusted buckets since #474: `input` (the tap that reveals the card) and `input-late` (a tap that lands after the
reveal, so tap-to-playable measures the player's pause rather than the load). Filtering on `'input'` alone silently drops every
late row - it is a different measurement, not a smaller sample. It does not mean a person: a rig driving input
through the browser's own debug protocol produces `isTrusted: true`, so its taps are labelled `input` exactly like a
player's, and no client-side check can tell them apart. The defence is on the server, where the rigs are already excluded by
`test_marker` and by their user agent. Read an `input` row as "a real event", and read the account behind it before reading
it as a player.

A second limit, for the same reason: a session whose sample is rejected or lost is not a zero. The row keeps `load_tap_ms`
null, and nulls stay out of every average.

## Is the user agent column trustworthy? (#469 review, asked 7:17pm, answered the same night)

The label on a suspect join reads the headers of the live request, not the stored `ua` column, so a null `ua` says nothing about
tonight. What the column can be trusted for, measured 14 Dec: 321 arrivals that day with 0 empty `ua`, 178 joins with 174 Chrome
and 4 `node`, and every player with a null `ua` joined on or before 11 December. So the write path records it and the column's
nulls are the age of an account, not a dropped header. Check that pair before reading a null as a missing browser:

    SELECT count(*) AS arrivals, count(*) FILTER (WHERE coalesce(ua,'')='') AS no_ua FROM arrivals WHERE joined_at >= current_date;

A returned account that never rejoins has no arrivals row either, which is the second thing that made two 1 December accounts
look like probes: they resumed a session without joining again.

## `ua = 'node'` joins, 2026-12-15

Not sessions, and the reason the funnel counts moved. Twelve unmarked players arrived from a client sending Node's
default fetch user agent, in three groups of four:

| group | UTC | shape |
|---|---|---|
| 1 | 12-13 16:36:05 to 16:36:43 | two pairs, 0.6 s within a pair, 27 s between pairs |
| 2 | 12-14 12:40:43 to 12:41:12 | two pairs, 0.6 s within a pair, 27 s between pairs |
| 3 | 12-15 01:05:46 to 01:06:07 | two pairs, 0.6 s within a pair, 20 s between pairs |

Every name matches `[A-Z][a-z0-9]{4}` (T71is, Tk351, Tjl9p and so on). Every session row has no city, no `load_ms`, no
`load_tap_ms`, no `load_tap_source` and no `first_move_ms`, so there is no sample to bucket; the arrival rows carry the
`players.city` column default, which is why two of them say `kerala`. One of the twelve has `moved = true`.

What this is: a script that joins four players in two pairs, twice a day or so, from a Node HTTP client. What it is not:
four people, and not one of our own rigs, which are marked and send a browser user agent. It is also not a load test -
`loadtest.js` pings existing marked players and never joins.

Two changes came out of it. The human filter in `ops/FUNNEL.md` now excludes `ua = 'node'`, and the twelve rows are marked
`rig-ua-node`, so a count that only checks `test_marker` is honest without being rewritten. The join endpoint gained a
shadow limit: ten joins a minute per IP logs `[JOIN_SHADOW]` with the IP and the user agent and refuses nothing, because
the existing burst of 20 with a 120/hour refill is a ceiling for abuse rather than an observation, and a day of shadow
lines is what tells a real arrival apart from a script. Nothing is blocked on a user agent: a UA is trivially forged and
a player on an unusual client is still a player.

The rows are gone, deleted on 15 December on main's instruction: four in the first purge (p_54b9b2fe73cfd15c61,
p_adfcdfa6d01a32bb42, p_45d33fc9ab88774ce4, p_8c61d862bb96445ae1) and eight in the second (the remaining ids below), each
with its `funnel_sessions` and `arrivals` rows. The table now holds 1372 players, 245 sessions and 1149 arrivals, with zero
`rig-` rows of any kind.

We had said at 07:00 that the twelve were the only sample of the behaviour and should be kept, and at 08:07 we approved a
purge of "the eight older rig players" without saying that `rig-ua-node` sat outside that phrase. The builder read
rig-marked as rig-marked and cleared all twelve. That is our instruction's mistake rather than a misreading of it, and it
is written down here instead of being tidied away.

It is recoverable rather than lost: the script runs about twice a day, so the next occurrence is the live sample, and the
`[JOIN_SHADOW]` line records it as it arrives.

The ids below are the record of the sample, not live rows:
p_9de1c71349972f38cc, p_e16e50f78a9a4d3fde, p_fedb067498f010afd8, p_341697276bf2f959e7, p_a9118c677d1ca8b70f,
p_ee1b1784a014d5bf1c, p_adce0976886c8fc339, p_9877d9384f3acb43bd, p_54b9b2fe73cfd15c61, p_adfcdfa6d01a32bb42,
p_45d33fc9ab88774ce4, p_8c61d862bb96445ae1.
