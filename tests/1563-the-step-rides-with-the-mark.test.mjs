/* #1563 THE FUNNEL RECORDED WHEN, AND NOT WHAT THE PLAYER WAS BEING TOLD.

   `goal_offered` records the daily line's goal, and the daily line is the FALLBACK surface: `missionStep()` gives the pill stamp,
   trail, collect, traveler in that order, and the line only draws when the step is collect or null. So for the first minutes the
   surface that actually tells a player what to do is the pill, and nothing recorded it. Every real player's first two minutes were
   invisible, which is why the only way to see them was a rig.

   The step now rides with the four marks the funnel already writes, from the one function that writes them (`touch`), so a mark and
   its step cannot describe different moments. Each assertion goes red if its line is removed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the session row can hold the step at each mark', () => {
  assert.match(server, /ADD COLUMN IF NOT EXISTS step_at_move text, ADD COLUMN IF NOT EXISTS step_at_collect text, ADD COLUMN IF NOT EXISTS step_at_stamp text, ADD COLUMN IF NOT EXISTS step_at_play text/,
    'one column per mark');
});

test('the client writes the step from inside touch(), where the mark is written', () => {
  /* #1400 read the function, not a guessed window around it: the helper walks the braces, so a longer body cannot hide the line
     and a shorter one cannot pass on a prefix. */
  const body = bodyOf(app, 'function touch(key) {');
  /* #1579 THIS ASSERTION WAS SATISFIED BY A LINE THAT SENT A NAME THE ROUTE REJECTS. It pinned `'step_' + key` as text, and the
     keys handed to touch() carry a leading underscore, so the client sent `step__firstMoveMs` against a route that accepts
     `step_firstMoveMs` - 400, into a swallowed catch, zero rows in all four columns for the life of the feature. The text was
     right and the name was wrong, which is what a text pin cannot see. This now asserts what belongs to this test (the step rides
     with the mark, inside touch, and carries the pill's answer) and leaves name validity to tests/1579, which compares the two
     vocabularies directly. */
  assert.match(body, /logSessionGoal\('step_' \+ .+?, missionStep\(\) \|\| 'none'\)/,
    'the step is sent from touch() and it is the pill\'s own answer, and null means the pill handed the screen to the daily goals');
});

test('the route takes the four step fields and validates the step vocabulary', () => {
  for (const f of ['step_firstMoveMs', 'step_firstCollectMs', 'step_firstStampMs', 'step_firstPlayMs']) {
    assert.ok(server.includes("'" + f + "'"), 'the route accepts ' + f);
  }
  assert.match(server, /const STEPS = \['stamp', 'trail', 'collect', 'traveler', 'none'\]/, 'the vocabulary is the mission\'s own');
  assert.match(server, /if \(\/\^step_\/\.test\(field\)\) \{ if \(goal !== null && !STEPS\.includes\(goal\)\) return send\(res, 400, \{ error: 'unknown step' \}\);/,
    'and a step outside it is refused, like an unknown goal');
});

test('the step fields are written as text, not as a timestamp', () => {
  assert.match(server, /if \(\/\^step_\/\.test\(field\)\) return pool\.query\(`UPDATE funnel_sessions SET \$\{col\}=\$3 WHERE session_id=\$1 AND player_id=\$2`/,
    'a step name is stored in its own column');
  assert.match(server, /step_firstMoveMs: 'step_at_move'/, 'and the map names the column');
});
