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

- **`join_views`** - one row per card view, i.e. per page load. Columns: `at`, `ua`, `referrer`, `rig`, `ip_hash`,
  `visit_id` (from #773). No cookie, no device id. Two loads from one browser are two rows and cannot be told from two
  people. De-duplication is by address and user agent, and **neither is a person**: one address can be a household, a
  school, or a carrier NAT covering thousands of phones.
- **`funnel_sessions`** - one row per page load that became a join, keyed to a player. `visit_id` ties it to the view
  that produced it, so "views that produced no session" is a query from #773 onward and is unrecoverable before it.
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
