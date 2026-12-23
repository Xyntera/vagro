# The only real first session this game has had (13 December 2026)

Written 23 December 2026 from the rows, not from memory. Every number below is a column; every sentence that is an inference says so.
**n = 1.** One session is not a cohort and nothing here is a rate.

## The rows

```sql
SELECT id, name, city, joined_at, last_seen, points, streak, tz_offset, look, handle
  FROM players WHERE id = 'p_7b9326aefa7c7afeae';
```
```
Dinkan | delhi | joined 2026-12-13 04:27:45.231Z | last_seen 2026-12-13 04:32:00.804Z
points 300 | streak 1 | tz_offset 330 | handle explorer7f16c863 | auth guest | test_marker NULL
```

```sql
SELECT session_id, started_at, first_move_ms, first_collect_ms, first_stamp_ms
  FROM funnel_sessions WHERE player_id = 'p_7b9326aefa7c7afeae';
```
```
p_7b9326aefa7c7afeae:lcdwjwc7iw | 2026-12-13 04:27:45.333Z | move 7,073 | collect 28,150 | stamp 181,386
```

```sql
SELECT city, ua, referrer, moved, stamped, collected, chat, travelled, last_screen, goal_done, from_city
  FROM arrivals WHERE player_id = 'p_7b9326aefa7c7afeae';
```
```
delhi | Android 10, Chrome 158, Mobile Safari | https://www.loxleyswap.com/play
moved t | stamped t | collected 285 | chat t | travelled t | last_screen none | goal_done t | from_city elysiumhub
```

`positions` for this player: **0 rows.**

## The shape of four minutes

| what | when, from the join | how we know |
| --- | --- | --- |
| the page ran | 0 s | `funnel_sessions.started_at` is 99 ms after `joined_at` |
| **first movement** | **7.1 s** | `first_move_ms = 7,073` |
| **first item collected** | **28.2 s** | `first_collect_ms = 28,150` |
| **first stamp** | **3 min 1 s** | `first_stamp_ms = 181,386` |
| the tab was still there | 4 min 16 s | `last_seen` is 74 s after the stamp |
| never returned | - | one session, and nothing from this account after 04:32 |

**A first-time player on an Android phone arrived, moved within seven seconds, picked something up within twenty-eight, and had
finished the goal three minutes later.** That is the whole finding, and it is a good one: whatever the first thirty seconds are, they
are not the problem.

## What the numbers do not say

- **`first_move_ms` is an upper bound, not tap-to-playable.** It includes the player's own reaction to the page appearing, and this
  session has **no load samples at all** - `load_ms`, `load_tap_ms` and `load_tap_source` are all NULL, because those columns were
  added after 13 December. So the bands in `ops/REAL-SESSIONS.md` cannot be applied to it: there is no build time to divide by.
- **`chat = t` cannot be read as a conversation.** The chat arrival mark changed on 20 December (#1377, `3cee3bd`): before it, the
  mark was the route's first statement, so a rate limit, an empty body, an unknown room or a safety rejection all counted as a
  conversation. **This session is on the pre-fix side of that line.** Chat text is not stored anywhere, so there is nothing else to
  check it against.
- **`from_city = elysiumhub` with `travelled = t`** says the player travelled into delhi, so elysiumhub was where they began. There is
  no arrival row for elysiumhub for this player, which is what the table looked like before the pre-Play event existed - so we know
  where they came from and not what they did there.
- **`last_screen = none`** means no panel was open at the last ping - it is a value the client sends, not a missing measurement.
  What it cannot tell you is *when* in the last 74 seconds he decided to leave; only that at the end of them he was in the world with
  nothing open.

## Zero `positions` rows, and why that is not a bug

`store.recordPosition` is only reached **after an accepted step** (`acceptPosition`). This player moved - the arrival row says
`moved = t`, and the first movement is recorded - but a movement that is not an accepted step writes no row.

**Movement is not a step.** The game records state on an accepted step, and this player never made one they were credited for, or the
steps they made were not the kind that store a position. Either way, **"the game did not save his position" and "the game never saw a
step to save" are different sentences, and the rows support the second one.** The orphan rows that exist in `positions` come from a
one-week burst before `players` rows existed (13-23 December, 7,476 orphans in total) and the sweep's `positions:orphan` rule already
covers them; nothing here needs repairing.

## What this session argues for, and what it does not

**It argues that the first minute works.** Seven seconds to move and twenty-eight to a first pickup is a page that loads, a world
that is legible and a goal that is obvious. Any plan to rebuild the arrival experience is arguing with the only data there is.

**It argues that the fourth minute is where the gap is - and the argument rests on the code, not on the 74 seconds.**

**CORRECTION, 23 Dec: the paragraph below claims more than the row supports.** `last_screen = none` is not an absence of
measurement - that part stands - but the ping loop does not stop when the tab is hidden, so the row cannot tell "in the world,
watching" from "backgrounded, a throttled ping landed". The corrected reading is four lines down; read it before quoting this.

`last_screen = none` is **not** an absence of measurement. The client sends `screen: state.panel || 'none'` on every ping
(`public/app.js`), so `none` is the value that means **no panel open - the player is in the world, looking at it**. The ping that
wrote it is the same ping that set `last_seen`, at 04:32:00.804Z.

**What the row supports, exactly:** he was connected, and no panel was open at the last ping. **What it does not support: that he was
watching.** `loop(ping, 4000, 1000)` at `public/app.js:7228` does not pass the skip flag, so a backgrounded tab keeps pinging on a
throttled timer and still reports `screen: 'none'`. The 74 seconds cannot tell *stood in the world with nothing* from *the tab was
hidden and a throttled ping landed in the window*. An earlier draft of this file said the stronger thing; it was wrong and it was
corrected on the same day.

**The finding does not need the 74 seconds, because it is a fact about the code:** at the moment the day's goals complete, the game
fires a toast, plays a sound, repaints the pill to "Done" - **and does nothing else.** That is true of every session, not of this one.
**The game gave him nothing to do at the moment he had finished**, and no session row is required to say so.

That is one player and one exit, and it cannot tell you whether a next-thing-to-do would have kept him. **It can tell you the game
offered nothing at 3:01, and that is cheaper to fix than anything else on this page:** the stamp should hand him the next thing -
the streak, the season, the next landmark, a reason to come back tomorrow - rather than returning him to a world with no panel open.

**It does not argue anything about retention.** One session, no return, and an account that has not been seen since. A game with one
real player cannot tell you why a second one would stay.
