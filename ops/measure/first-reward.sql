/* #1551 THE FIRST REWARD, MEASURED RATHER THAN FELT.

   Run against the live database:  psql "$DBURL" -f ops/measure/first-reward.sql

   The question it answers: from the moment a real player's page starts, how long until the first thing they collect, and
   which beat owns that time. Every column is a mark the client already writes on its own session row (server.js
   funnel_sessions), so this reads the game rather than instrumenting it.

   POPULATION. `load_tap_source` separates a real tap from a synthetic one, and the rig city and the Explorer scripts are
   excluded by name: a rig that plays the game is not a player, and a median over rigs measures the rig. Rows without both
   marks are left out, because a beat that was never recorded is not a zero.

   THE BEATS. `first_move_ms` is session start -> first input. `first_collect_ms - first_move_ms` is first input -> first
   collect, which is the part the game controls. `first_collect_ms` is the whole felt wait.

   Measured 30 Dec 2026, 28 real sessions: median first move 6 s (p90 21 s), median first collect 13 s (p90 30 s), 25 of 28
   inside 30 s. The one 793 s session that started this question was a player who did not move for 505 s - the time was not
   in the game. Read the distribution, not a single row. */

WITH real AS (
  SELECT * FROM funnel_sessions
  WHERE first_collect_ms IS NOT NULL AND first_move_ms IS NOT NULL
    AND coalesce(load_tap_source, 'input') = 'input'
    AND player_id NOT ILIKE 'p_explorer%'
    AND city IS DISTINCT FROM 'elysiumhub'
)
SELECT count(*) AS sessions,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY first_move_ms) / 1000.0) AS med_move_s,
  round(percentile_cont(0.9) WITHIN GROUP (ORDER BY first_move_ms) / 1000.0) AS p90_move_s,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY first_collect_ms - first_move_ms) / 1000.0) AS med_move_to_collect_s,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY first_collect_ms) / 1000.0) AS med_first_collect_s,
  round(percentile_cont(0.9) WITHIN GROUP (ORDER BY first_collect_ms) / 1000.0) AS p90_first_collect_s,
  count(*) FILTER (WHERE first_collect_ms <= 30000) AS under_30s,
  count(*) FILTER (WHERE first_move_ms > 120000) AS sat_still_over_2min
FROM real;

/* THE TAIL, one row each, because an average hides the session that made someone ask. */
SELECT started_at::date AS day, player_id,
  round(first_move_ms / 1000.0) AS move_s,
  round((first_collect_ms - first_move_ms) / 1000.0) AS move_to_collect_s,
  round(first_collect_ms / 1000.0) AS first_collect_s,
  collected
FROM funnel_sessions
WHERE first_collect_ms IS NOT NULL AND first_move_ms IS NOT NULL
  AND coalesce(load_tap_source, 'input') = 'input'
  AND player_id NOT ILIKE 'p_explorer%' AND city IS DISTINCT FROM 'elysiumhub'
ORDER BY first_collect_ms DESC LIMIT 15;

/* THE BEAT THAT ONLY EXISTS SINCE #1549: session start -> the goal line drawn. It was unreadable before, because the offer
   was dropped whenever the account token arrived after the first draw. Empty until a real session runs on the new build;
   an empty result here is the truth about the sample, not a zero. */
SELECT count(*) AS sessions_with_an_offer,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (goal_offered_at - started_at)))) AS med_start_to_goal_s
FROM funnel_sessions
WHERE goal_offered_at IS NOT NULL AND coalesce(load_tap_source, 'input') = 'input'
  AND player_id NOT ILIKE 'p_explorer%' AND city IS DISTINCT FROM 'elysiumhub';
