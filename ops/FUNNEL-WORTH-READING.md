# What would have to be true for the funnel to be worth reading

Written 2026-12-21, the morning after the visit id shipped (#773). The reason it exists: eight hours of this morning went
on the shape of the join card and the speed of the game, and at the end of it the table said **four real card views in
24 hours and zero real joins**. The measurements were fine. There was nothing under them. This page is the check that
comes before the next measurement, so the next person does not repeat it.

## The rule

**Before reading a rate, count the rows it would be a rate over.** A percentage computed from twelve rows is not a
small fact, it is a different kind of object from a percentage computed from a thousand, and the difference is bigger
than any difference between two designs anyone is likely to ship.

## How many rows make a proportion worth quoting

For a proportion near 50%, the 95% interval is roughly ±98/sqrt(n) percentage points:

| rows | half-width | what it can support |
|---|---|---|
| 10 | ±31 points | nothing. "Some people joined, some did not." |
| 30 | ±18 points | a direction, at best |
| 100 | ±10 points | a decision between designs that differ by more than 20 points |
| 384 | ±5 points | a decision between designs that differ by about 10 points |
| 1,000 | ±3 points | small differences, if the collection is unbiased |

At a join rate far from 50% the interval is narrower, but the conclusion is the same: **quote a proportion when there
are at least 100 rows and the interval is narrower than the gap the decision turns on. Below that, report counts.**

## What the tables can and cannot say

- **`join_views`** - one row per card view, i.e. per page load. No cookie, no device id. Two loads from one browser are
  two rows and cannot be told from two people. De-duplication is by address and user agent, and **neither is a person**:
  one address can be a household, a school, or a carrier NAT covering thousands of phones.

  Every column, what it measures and what its absence means (#1706: this list is the dictionary, and a column the table
  writes that is missing from it is a column nobody can read later):

  | column | meaning, and null versus false |
  | --- | --- |
  | `id`, `at` | the row and when the card appeared. `at` is the view's time, not the join's, and neither is ever `null`: the id is generated and the time defaults to now |
  | `ua` | the user agent, cut to 200 characters. `null` means the client sent none |
  | `referrer` | the page that sent them, cut to 200 characters. `null` is a direct open, not a missing reading |
  | `ip_hash` | the address, hashed with the same function as `players.ip_hash`. `null` only when the address could not be read; a missing hash cannot be de-duplicated or rate-counted, so it is worth knowing |
  | `visit_id` | one id per page load, minted in the card and carried to the join. `null` means the row was written by a client too old to send one, so it cannot be tied to a session |
  | `rig` | `true` when the row is excluded from the people count, and only ever on a behaviour signal: a client that said so (`marked`), or a view that stayed twenty seconds of visible time with no input of any kind, repeated from the same address inside an hour (`no-interaction`). An address past its hourly rate does **not** set it: an address can be a household, a school or a carrier NAT, and on 82 accounts throwing away a real person to catch a script is the worse error. `false` is not a promise that it is a person - it means no behaviour signal fired - and it is never `null`: the column defaults to `false` at insert |
  | `flag_reason` | which rule fired, one of `marked`, `address-rate`, `no-interaction`, or `null` when none did. **`address-rate` is a label, not a verdict**: it says this address is busy, and the row still counts as a person unless a behaviour signal also fired. `no-interaction` is the only reason that means "machine" on its own, and when it fires it replaces `address-rate` so the row says what excluded it; a row still reading `address-rate` was labelled and counted |
  | `dwell_ms` | milliseconds the page stayed after the card appeared, measured by a beacon sent 20 s after the card is drawn. `null` means the beacon never arrived (the tab closed, the bundle failed, an old client), which is not a zero and must never be read as "left immediately" |
  | `pointer_downs` | how many hands the page saw in that window - pointerdown, pointermove, mousemove, touchstart, touchmove and keydown all count. `null` means not reported; `0` means reported and nothing touched it, which is a reading, not an absence |
  | `scrolled` | `true` if anything scrolled or the wheel turned in that window. `null` means not reported, and `false` with a `null` `dwell_ms` is not evidence of a still page |

  **Read the flags, not the absence of them.** Rows are flagged and never deleted, so a threshold that turns out wrong
  can be re-read against the same rows - and a rule that is later removed leaves its reason in the data, which is the
  point.
- **`funnel_sessions`** - one row per page load that became a join, keyed to a player. `visit_id` ties it to the view
  that produced it, so "views that produced no session" is a query from #773 onward and is unrecoverable before it.
- **`boot_beacons`** - one row per failure the page reported about itself before the app existed, plus one for a boot that
  happened (#1707). Kinds: `script-error` (the message, file, line and the first stack frame), `bundle-error` and
  `resource-error` (a tag that failed to load, named), `promise-rejection`, `no-webgl`, `no-boot` (nothing had started twelve
  seconds in) and `booted` (the module ran, with how long after navigation). **Read them in pairs, never alone**: `no-boot`
  with a later `booted` from the same visit is a slow page, `no-boot` with no `booted` is a bundle that never executed, and
  `booted` with no `funnel_sessions` row is a bundle that ran and a world that never got going - which is the shape an iPhone
  failure would take. A `null` session or visit id means the page had not minted one yet, not that none exists.
- **`players.joined_at` with `test_marker is null`** - the only real-account count. Every other number in these tables
  includes rigs unless it filters on that column or on `join_views.rig`.
- **Return** - `funnel_sessions.previous_session_exists` answers "had this account been here before this load". It is a
  fact about the account, not a retention model, and it cannot say whether the return was because of anything shipped.

## Which number to instrument first

**Join rate, not return rate.** Not because it matters more - it may not - but because it is one step, it is answered
by the next arrival, and it needs no cohort. Return needs a population that joined after a change, then a week of
waiting, then a comparison against a cohort that joined before it, and at current traffic that is months.

Both instruments now exist (#773 for join rate; the tap latency column for the card's own cost). **Neither should be
read until the table has rows.**

## The thresholds, in numbers

- **Under 30 real views in a week:** report counts only. No rates, no "conversion", no percentages in a summary.
- **30-100 views:** a rate may be quoted with its interval and the row count beside it, and only to choose what to look
  at next, never to declare a design better or worse.
- **100+ views and 30+ joins in a week:** the join rate is worth quoting as a number, and a change that moves it by more
  than 20 points is worth believing.
- **Return rate:** needs 100+ joins in a cohort before the comparison means anything. At 6 joins a week that is about
  four months of collecting, which is itself the finding.

## What was true on 2026-12-21, as the worked example

- real joins: 0 in 24 hours, 6 in the previous seven days, last one Dec 16 11:32 IST
- real card views: 4 in 24 hours, all from one address and two user agents; 0 in the seven days before, because the
  table only began recording on Dec 20 22:24 UTC
- the 43 views and 160 joins that a naive query returns are 39 rig views and 160 rig-marked joins

At that size the honest sentence is "four page loads, at most two browsers, none of which joined", and the useful
question is not what is wrong with the card. It is how anyone arrives at all.
