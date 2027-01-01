/* #1433 WHAT THE SESSION WAS GIVEN, ON THE SESSION'S OWN ROW.

   The report that produced this file: a real returning player (22 days old, back after a 9-day gap, load 488 ms, moving at
   1,578 ms, three and a half minutes walking across Dubai) left nothing to read about which goal they were offered or whether the
   greeting drew. "Reached" could only be answered negatively, from the absence of a stamp. Every future session was going to be the
   same half-blind read.

   WHAT A RED MEANS: the columns are gone from the migration, the route lost its token check, the client stopped logging an event,
   or the log lost its once-per-session guard. The last one matters as much as the others: a write per frame is a write storm.

   INSTRUMENTATION ONLY. Nothing here changes which goal is offered, how it is counted, or what the player sees. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, bodyAt } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the columns exist, on the session row */
for (const col of ['goal_offered text', 'goal_offered_at timestamptz', 'goal_changed_at timestamptz', 'goal_reached text', 'greeted_at timestamptz'])
  assert.ok(server.includes(col), 'funnel_sessions carries ' + col);

/* the write is token-authed, like every other write on this route */
/* the route is read as the block it is, not as a window of guessed length (#1400) */
const at = server.indexOf("if (action === 'session-goal')");
assert.ok(at > 0, 'the session-goal action exists');
const route = bodyAt(server, at);
assert.match(route, /checkToken\(player\.token, req\.headers\.authorization\)/, 'the write needs the player token');
assert.match(route, /if \(!\[[^\]]*'offered'[^\]]*\]\.includes\(field\)\) return send\(res, 400/, 'only known fields are written');
assert.match(route, /store\.markSessionGoal\(player\.id, SID_OF\(req\), field, goal\)/, 'and it lands on this session');

/* #1434 THE VALUE IS AN ENUM, NOT A STRING. Slicing to 24 characters stored whatever a request claimed - `<svg onload=alert(1)>`
   fits in 22 - so the column could record a goal the game never offers. */
assert.match(server, /const SESSION_GOALS = \['collect', 'stamp', 'chat', 'city', 'route'\]/, 'the five goal keys are one list');
assert.match(route, /!SESSION_GOALS\.includes\(goal\)\) return send\(res, 400/, 'and anything outside it is refused');
assert.ok(!/String\(body\.goal \|\| ''\)\.slice\(0, 24\)/.test(route), 'the raw slice is gone');

/* #1434 bounded: "once per event per page load" is the client's promise, and the server cannot see it */
assert.match(route, /hit\(sessionGoalRate, player\.id, Date\.now\(\), 60000, 30\)/, 'the write is rate limited per player');

/* #1434 zero is not success: a write that matched no row answered ok:true and looked identical to one that landed */
assert.match(route, /matched: wrote/, 'the answer carries how many rows matched');
assert.match(route, /wrote \? 200 : 202/, 'and a no-op is not a 200');
/* #1434 a thrown write is not a missing row: the catch left wrote at 0 and answered 202, so a database error and a row that was
   never there were indistinguishable - the ambiguity the 200/202 split exists to remove */
assert.match(route, /catch \{ failed = true;/, 'a thrown write is recorded as a failure');
assert.match(route, /if \(failed\) return send\(res, 500/, 'and answers 500, not 202');

/* the store writes a fixed column per field, and cannot create a row */
const store = bodyOf(server, 'async markSessionGoal(');
assert.ok(!/INSERT INTO/i.test(store), 'a measurement never opens a session row');
assert.match(store, /offered: 'goal_offered'/, 'the field map is explicit');
assert.match(store, /greeted: 'greeted_at'/, 'including the greeting');

/* the client logs all three moments, and only once per session per event */
/* #1628 the helper took an optional third argument, so the signature assertion reads the two parameters the rule is about
   (the field and the goal) and allows a trailing optional one. The rule is still one helper, and the call-site pins below still
   read what it is given; a probe sample riding the same route is the reason the extra exists. */
assert.match(app, /function logSessionGoal\(field, goal(, extra)?\)/, 'the client has one logging helper');
assert.match(app, /_sessGoalSent\.has\(k\)/, 'and it refuses a repeat of the same event in the same page load');
assert.match(app, /logSessionGoal\(state\._sessGoal \? 'changed' : 'offered', pick\[0\]\)/, 'the offered goal is logged where the line is drawn');
assert.match(app, /logSessionGoal\('reached', key\)/, 'a goal that moved is logged');
assert.match(app, /logSessionGoal\('greeted', null\)/, 'and the greeting drawing is logged as an event');

/* it is a measurement: nothing in it may block or retry */
assert.match(app, /\.catch\(\(\) => \{\}\)/, 'a failed write is dropped, not retried');

console.log('session goal logged: ok');
