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

Index: `(player_id, started_at)`. Retention: rows older than **30 days** are deleted, swept at most once an hour on insert.
The funnel only needs recent sessions, so it does not keep history.

`arrivals` is a different table with a different meaning: **one row per player**, the social record behind the welcome line
("N people walked into your city") and the traveler card (which reads the newest row's `from_city`). It must never be keyed
per session, and nothing in the funnel writes to it.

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
