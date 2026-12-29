/* #1524 THE CLIENT'S GOAL SET MUST BE THE SERVER'S SET.

   #1521 moved the goal definition to the server: `DAILY_GOALS` in server.js, five goals, counted from `kept_days`, the same
   for every player, and `goal_done` computed from it. #1522 made the panel draw those rows. But `goalOffered` still filtered the
   client's set - chat needs company (#1324), the stamp needs a landmark in the city (#1426) - and the all-done check and
   goalsLeft() read that filtered set. So a solo player who finished the four they were shown was told "All of today's goals done.
   See you tomorrow." while the server still had the day open: the day was never kept, and the panel and the funnel row were
   written from different sets.

   THE PROPERTY: one set, the server's, and the client cannot subtract from it. What the client says instead of hiding a row is
   the truth about the city, once, in goalAloneNote(). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const next = readFileSync(new URL('../public/next-thing.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const clientGoals = JSON.parse(next.match(/export const GOALS = (\[\[.*?\]\]);/s)[1].replace(/'/g, '"'));
const serverGoals = JSON.parse(server.match(/const DAILY_GOALS = (\[\[.*?\]\]);/s)[1].replace(/'/g, '"'));

/* the two surfaces are the same list, key for key and need for need */
assert.deepEqual(clientGoals.map(g => g[0]), serverGoals.map(g => g[0]), 'the client and the server ask the same goals in the same order');
assert.deepEqual(clientGoals.map(g => g[2]), serverGoals.map(g => g[2]), 'and the same needs');

/* the server counts all five, from its own counters, with no company filter */
const rows = server.slice(server.indexOf('function goalRows('), server.indexOf('const streakReply'));
assert.ok(/DAILY_GOALS\.map/.test(rows), 'the server rows are built from the fixed set');
assert.ok(!/_online|online|company/i.test(rows), 'and nothing about who else is online narrows them');

/* the client filter answers yes for every goal, with or without company */
const at = app.indexOf('function goalOffered(');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const offered = (g) => new Function('state', body + '\nreturn goalOffered;')({ _online: 1 })(g);
for (const g of clientGoals) assert.equal(offered(g), true, g[0] + ' is in the set alone');

/* so the client's "the day is done" and the server's goal_done are computed over the same five */
const bump = app.slice(app.indexOf('function bumpGoal('), app.indexOf('function goalsLeft('));
assert.ok(/if \(goalsOffered\(\)\.every\(x => \(s\.n\[x\[0\]\] \|\| 0\) >= x\[2\]\)\)/.test(bump), 'the all-done check counts the server\'s five');
const left = app.slice(app.indexOf('function goalsLeft('), app.indexOf('function fgWelcome('));
assert.ok(/for \(const g of goalsOffered\(\)\)/.test(left), 'and so does the count of what is left');

/* what the panel says instead of hiding the social row */
const note = app.slice(app.indexOf('function goalAloneNote('), app.indexOf('\n}', app.indexOf('function goalAloneNote(')) + 2);
assert.ok(/\(state\._online \|\| 1\) >= 2 \? '' :/.test(note), 'the note is silent when somebody else is here');
assert.ok(/a chat you send is still kept for the next player/.test(note), 'and says what happens to the line when nobody is');
assert.ok(/for fun\.' \+ goalAloneNote\(\);/.test(app), 'the panel puts it on the line under the rows, in both branches');
assert.equal((app.match(/\+ goalAloneNote\(\)/g) || []).length, 2, 'both the server branch and the fallback carry it');
