# The funnel's vocabularies, in one place

Five lists in `server.js` name the same handful of player actions, and three of the actions are spelled differently in different
lists. Nothing is wrong with that on its own - each list answers a different question - but a query that joins two of them on a
name that differs returns **zero rows and looks like no data rather than a bug**. That has already cost a day once, when
`elysiumhub` turned out to mean both a city and a rig.

This file is the map. `tests/1577-funnel-vocabularies-do-not-drift.test.mjs` reads the JSON block below and compares it with the
lists in `server.js`, so changing a list without changing the map is red.

## What each list is for

| list | where | what it governs | written by |
|---|---|---|---|
| `FUNNEL_STEPS` | server.js:1666 | `players.progress` - a boolean "this player has ever done X" | the ping's `body.steps` (client), plus `markProgress` for `moved` and `pickup`, which the server owns |
| `STEPS` | server.js:2675 (inside the session route) | the mission step a player can be on, as the client names it | the client, in the goal it offers |
| `step_at_*` columns | server.js:415, mapped at :915 | `funnel_sessions` - the first time a session reached each step | the server, first-touch-wins |
| `SESSION_GOALS` | server.js:4023 | the goals a client may offer for a session | validated on the way in |
| `DAILY_GOALS` | server.js:2516 | the day's goals, with their copy and their counts | the server's own table |

## Where the names differ, and why

- `trail` (STEPS) and `trav` (FUNNEL_STEPS) are the same action. `trav` is the column-era abbreviation; `trail` is what the
  mission calls it on screen.
- `collect` (STEPS, SESSION_GOALS, DAILY_GOALS) and `pickup` (FUNNEL_STEPS, step columns) are the same action. `pickup` names the
  event; `collect` names the goal.
- `city` (SESSION_GOALS) and `city2` (FUNNEL_STEPS) are the same action: arriving in a second city.
- `chat` is in FUNNEL_STEPS and in both goal lists but not in STEPS: a chat is not a mission step.
- `route` is in both goal lists and in neither step list: it is a goal, not a step.

## Two columns that look alike and are not

`funnel_sessions` and `arrivals` both carry `collected` and `collected_seq`, and they are different things with almost the same
name. This cost an hour on 1 Jan: `collected_seq` was read as a pickup count in a report to the parent, who then reasoned about
a player "collecting eleven pickups in forty-five seconds" that never happened. The player had collected nothing; eleven was his
ping count.

| column | what it is | written from |
|---|---|---|
| `collected` | how many pickups the player had taken **in that session** | the client's own `state._collected` |
| `collected_seq` | the client's **report sequence number**, incremented on every ping, used only to order last-write-wins updates | `state._colSeq`, `+1` per report |

So `collected_seq` is a clock, not a tally. A player who never collects anything still runs it up by standing there, and the
number says nothing about pickups. Read `collected` for pickups, `first_collect_ms` for when the first one happened, and
`collected_seq` only when the question is which of two reports is newer.

## Counting people, not machines: the rig rule

Every number read off this funnel is a number about people only if `players.test_marker IS NULL` **and** the rig egress is
excluded. On 1 Jan the two rules gave different answers and the second one was the one that mattered:

- the **name rule** (mark anything called `BR*`, `Probe*`, `rig*`) missed every rig that joined under a name the game
  generated for it. Four of them sat unmarked for most of a day: three boot-replay runs and one passport check, all on
  `ip_hash ed072f4b42b7842f`, the sandbox's own egress.
- the **egress rule** is the one that holds: every player on the rig egress is a rig, whatever they are called. Twelve
  players shared that hash; eight were marked by name and four were not.

The numbers that moved, both populations named: clean DAU on 1 Jan was **7 players** before the egress rule was applied and
**3** after. Clean joins were **6** and are **2** (superwince and Huu). Any DAU or join count read from this table without
the egress exclusion is **wrong by roughly a factor of two** for that day, and should be treated as wrong for any day the
rigs ran.

**The rig that leaked was the browser-driven one**, because its join is the page's own request rather than a fetch the script
writes. A header added to a script's own `fetch` does nothing for it: the headers have to go on the browser's network stack
(CDP `Network.setExtraHTTPHeaders` in `boot-replay-test.mjs`) or the page joins as a person. That is the class that will leak
again the next time someone writes a browser rig, so it is written here and not only in a report.

The rigs now mark themselves at join, so this stops being a cleanup someone has to remember: `/home/sandbox/rig/run.sh`
exports `VAGRO_RIG_KEY`, every rig's join carries `x-vagro-test: rig-<name>` and `x-vagro-rig-key`, and a browser-driven rig
puts the same two headers on the page's own network stack through CDP. A marked join is also refused a founder number
(`issueFounderNo` is skipped for it), so a rig can never take a number a person could have had.

## Founders: the cap is 1000, and the count is not the cap

`FOUNDER_CAP` is **1000** (`server.js`), and numbers are issued as the lowest free number in 1..1000. On 1 Jan, 142 rows hold
a number, 125 of them clean, and the highest number issued is 424. So `left = 1000 - held = 858`, and the hero's "125
FOUNDERS SO FAR" is a **count of people who hold a number**, not a door closing. The one place the two are easy to confuse:
`founderIssued` (what the board shows) excludes marked rows, while `founderHeld` (what `left` subtracts from) counts every
row that holds a number, marked or not, because a marked row holding 430 consumed that number whether or not it is a person.

## In this schema, a column drop is a view change

`funnel_sessions` and the other funnels tables are read through `real_<table>` views (`CREATE OR REPLACE VIEW real_funnel_sessions
AS SELECT * FROM funnel_sessions ...`), and those views are rebuilt on every boot. Postgres refuses to drop a column that a view
reads, so a migration that drops a funnel column must drop the view first, in the same boot, before the drop. On 1 Jan a
`DROP COLUMN IF EXISTS hint_at_play` without that step threw at boot, the server never listened, and every request answered 503
for four minutes.

Two rules follow, and they are both tested now:
- a migration is exercised against a database the previous release built, not only against an empty one
  (`tests/db/upgrade-boot.test.mjs` puts the old column back and boots again);
- boot is part of the test: a migration that stops the server listening is a failed deploy no matter what the SQL returns.

## Which engine a reading came from

A Chromium browser with an iPhone user agent is not WebKit, and for a while every iPhone user agent in `players` belonged to one
of ours, so "does the funnel record an iOS player" could not be answered from rows. It can now: a real WebKit runs in the rig
directory (`/home/sandbox/rig/WEBKIT.md` has the build and the seven packages it needs), and the first session it drove wrote a
row, pings, `positions` entries and all six first-touch columns. Two differences from a handset are measured there and matter when
reading a number: `navigator.maxTouchPoints` reports 0, and `navigator.vibrate` is undefined.

## The machine-readable copy

```json
{
  "FUNNEL_STEPS": ["stamp", "trav", "city2", "chat"],
  "STEPS": ["stamp", "trail", "collect", "traveler", "none"],
  "SESSION_GOALS": ["collect", "stamp", "chat", "city", "route"],
  "DAILY_GOALS": ["collect", "stamp", "chat", "route"],
  "STEP_COLUMNS": ["step_at_move", "step_at_collect", "step_at_stamp", "step_at_play"],
  "equivalents": { "trail": "trav", "collect": "pickup", "city": "city2" }
}
```
