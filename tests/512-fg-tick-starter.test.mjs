/* #512 the first-goal fallback's 1 s clock has one starter, and the movement edge uses it.

   #511 armed state._fgT0 on the movement edge and that arm worked: measured live in the hub, the timestamp was set on the edge
   and climbed for nineteen seconds. Nothing read it, because the only setInterval that drives the fallback lived inside
   syncFirstGoal, and the hub never re-enters that function: the distance call site is dead once the rounded metre stops moving
   and the 700 ms repaint is gated on the pill being visible, which it is not at spawn in the hub. These pins fail on the #511
   source (no starter exists, so the arm site cannot call one) and pass once the edge starts the clock it armed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* one starter, named */
const defs = [...src.matchAll(/function _fgTickStart\s*\(/g)];
assert.equal(defs.length, 1, 'there is exactly one _fgTickStart definition, found ' + defs.length);

const start = src.indexOf('function _fgTickStart');
const body = src.slice(start, start + 700);
assert.match(body, /if \(state\._fgTick\) return;/, 'the starter is idempotent: a second call must not create a second interval');
assert.match(body, /setInterval\(/, 'the starter is what creates the interval');

/* one interval creator for the tick, and it is the starter. #515 took the #509 counters out; this pin used to ride on
   them, so it now matches the timer itself, which is the thing that must not be copied. */
const TIMER = 'setInterval(() => { try { syncFirstGoal(); } catch (e) {} }, 1000)';
const timers = [...src.matchAll(/setInterval\(\(\) => \{ try \{ syncFirstGoal\(\); \} catch \(e\) \{\} \}, 1000\)/g)];
assert.equal(timers.length, 1, 'the 1 s clock is created once, found ' + timers.length);
assert.ok(src.indexOf(TIMER) > start && src.indexOf(TIMER) < start + 900,
  'and it lives inside the starter, not in a second copy somewhere else');

/* the arm site starts what it armed */
const armLine = src.split('\n').find(l => l.includes('state._fgT0 = Date.now();') && l.includes('_fgTickStart()'));
assert.ok(armLine, 'the movement-edge arm site is still there');
assert.match(armLine, /_fgTickStart\(\)/, 'the arm site starts the clock it just armed: ' + armLine.trim().slice(0, 120));

/* and syncFirstGoal goes through the same starter rather than its own setInterval */
const sf = src.indexOf('function syncFirstGoal');
const sfBody = src.slice(sf, sf + 6000);
assert.match(sfBody, /_fgTickStart\(\)/, 'syncFirstGoal starts the clock through the starter');
assert.ok(!/setInterval\(\(\) => \{ try \{ syncFirstGoal\(\); \} catch \(e\) \{\} \}, 1000\)/.test(sfBody), 'syncFirstGoal no longer creates the interval itself');
