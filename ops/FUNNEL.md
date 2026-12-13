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

## Report query

Sessions in a window, newest first, with the cohorts separated. `started_at` is the **insert time** (when the login or
resume call wrote the row), not t0. Never subtract it from `first_*_ms`; t0 is the player's tap and it is not stored.

```sql
WITH s AS (
  SELECT f.*, p.joined_at,
         LAG(f.started_at) OVER (PARTITION BY f.player_id ORDER BY f.started_at) AS prev_start
  FROM funnel_sessions f JOIN players p ON p.id = f.player_id
  WHERE p.test_marker IS NULL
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
FROM (SELECT session_id, row_number() OVER (PARTITION BY player_id ORDER BY started_at) AS rn FROM funnel_sessions) t;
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
FROM arrivals a
WHERE a.moved
  AND NOT EXISTS (SELECT 1 FROM funnel_sessions f WHERE f.player_id = a.player_id)
ORDER BY a.joined_at DESC LIMIT 50;
```

Run it weekly. Any row is a play path with no tap clock, and it gets investigated rather than explained away.
