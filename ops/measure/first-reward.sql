/* #1551 THE FIRST REWARD, MEASURED RATHER THAN FELT.

   Run against the live database:  psql "$DBURL" -f ops/measure/first-reward.sql

   The question it answers: from the moment a real player's page starts, how long until the first thing they collect, and
   which beat owns that time. Every column is a mark the client already writes on its own session row (server.js
   funnel_sessions), so this reads the game rather than instrumenting it.

   POPULATION, AND THE TWO RULES THAT MAKE IT ONE (corrected 30 Dec, second read):
     1. A SESSION IS REAL WHEN ITS PLAYER IS NOT MARKED. `players.test_marker` is the flag the rigs write on their own
        accounts, and it is the only thing that separates a machine from a person. The first version of this file excluded
        `city = 'elysiumhub'` instead, which is a CITY and not a rig: elysiumhub is the spawn point, it has its own stamp flow
        (server.js:156, SPAWN_AT at 1667, and "Stamp the spire" instead of "Stamp the landmark" in app.js), so that clause
        removed every first-timer who spawned there - the exact session this file exists to measure - while leaving every rig
        that ran in mumbai. Measured after the fix: of 502 sessions, 9 belong to unmarked players. The 28 the city clause
        reported were rigs.
     2. A TAP SOURCE IS REAL WHEN IT SAYS SO. `load_tap_source = 'input'` with the NULLs dropped, not coalesced to 'input':
        a row that never recorded its source has not recorded a real tap either, which is the same rule the marks below use.
   The Explorer scripts are still excluded by name because they are unmarked by accident rather than by the marker.

   THE BEATS. `first_move_ms` is session start -> first input. `first_collect_ms - first_move_ms` is first input -> first
   collect, which is the part the game controls. `first_collect_ms` is the whole felt wait.

   AN EMPTY RESULT IS THE TRUTH ABOUT THE SAMPLE, NOT A ZERO. The third query reads a beat that only exists since #1549;
   it returns nothing until a real session runs on the new build, and that is the answer rather than a prompt for a proxy. */

/* #1583 THE POPULATION COMES FROM THE VIEW, THE MEASUREMENT STAYS HERE. `real_funnel_sessions` is the table filtered to unmarked
   players, so this query asks for the real rows by name and applies only the filters that select within that population - a tap
   source and the Explorer scripts. Before the views existed every block in this file repeated the player join, and a block that
   forgot it counted rigs as players. */
WITH real AS (
  SELECT * FROM real_funnel_sessions
  WHERE first_collect_ms IS NOT NULL AND first_move_ms IS NOT NULL
    AND load_tap_source = 'input'
    AND player_id NOT ILIKE 'p_explorer%'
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
FROM real_funnel_sessions
WHERE first_collect_ms IS NOT NULL AND first_move_ms IS NOT NULL
  AND load_tap_source = 'input'
  AND player_id NOT ILIKE 'p_explorer%'
ORDER BY first_collect_ms DESC LIMIT 15;

/* THE BEAT THAT ONLY EXISTS SINCE #1549: session start -> the goal line drawn. It was unreadable before, because the offer
   was dropped whenever the account token arrived after the first draw. Empty until a real session runs on the new build;
   an empty result here is the truth about the sample, not a zero. */
SELECT count(*) AS sessions_with_an_offer,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (goal_offered_at - started_at)))) AS med_start_to_goal_s
FROM real_funnel_sessions
WHERE goal_offered_at IS NOT NULL AND load_tap_source = 'input'
  AND player_id NOT ILIKE 'p_explorer%';

/* THE QUESTION #1561 EXISTS TO ANSWER: of the unmarked players, how many ever had a position refused, and did any of them
   collect nothing at all. A session whose position is refused never acks its city generation, and the collect gate skips every
   pickup until it does - so a refusal is a first-session drop with no message to the player. Empty until a real session runs on
   the build that records it; that is the truth about the sample, not a zero. */
/* READ THROUGH to_jsonb SO THIS RUNS BEFORE AND AFTER THE MIGRATION: a column that does not exist yet is simply absent from the
   row's JSON, which reads as "no session has ever recorded a refusal" rather than as a psql error. A query that only works after
   the next deploy is a query nobody runs. */
SELECT count(*) AS unmarked_sessions,
  count(*) FILTER (WHERE coalesce((to_jsonb(f) ->> 'ping_refused')::int, 0) > 0) AS with_a_refusal,
  count(*) FILTER (WHERE coalesce((to_jsonb(f) ->> 'ping_refused')::int, 0) > 0 AND coalesce(f.collected, 0) = 0) AS refused_and_collected_nothing,
  count(*) FILTER (WHERE (to_jsonb(f) ->> 'ping_acked_at') IS NOT NULL) AS ever_acked_its_city
FROM real_funnel_sessions f;
