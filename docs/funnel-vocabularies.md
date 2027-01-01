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
