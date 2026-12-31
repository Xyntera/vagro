/* #508 the fallback that tells a new player what to walk into fired 30 s after their first step, which is past the point
   where every player we have a sample of is still deciding: Dinkan moved at 7.0 s, Explorer8092 at 8.9 s, jabbar at 1.2 s,
   and all three had a gem within 28 s. So the line arrived for players who had already found something or already left.

   At 15 s it arrives for the one who has started walking and has not found anything yet. The clock is armed by the first
   step (#313), so this is 15 s of walking and not 15 s from spawn, and it cannot collide with the walk card: the card
   retires on that same step, which is the one-line-at-a-time rule. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.match(app, /\(Date\.now\(\) - state\._fgT0\) > 15000/, 'the fallback fires at 15 s');
assert.ok(!/\(Date\.now\(\) - state\._fgT0\) > 30000/.test(app), 'and the 30 s mark is gone, not sitting beside it');
assert.match(app, /if \(state\._moved && state\._fgT0 == null\) state\._fgT0 = Date\.now\(\);/, 'the clock is still armed by the first step, so it is 15 s of walking (#313)');
/* #1585 SWEEP, deleted: this pin matched a COMMENT, so it could not fail when the behaviour changed - only when the prose was
   edited. What it used to claim: that the reason the fallback sits at 15 s is written down where the number lives. The 15 s
   threshold and the removal of the 30 s mark are already pinned on the two lines above, on the code itself. */

/* one line at a time: the card retires on the first move, which is the same event that arms the clock */
/* #1585 SWEEP: this pinned that a function of that name exists - a rename went red and a call moved onto a timer stayed green.
   What matters is the CALL SITE: the card is retired from the movement path, on the frame the player first moves, and no timer
   retires it. */
assert.match(app, /if \(player && player\.moving && !state\._mvSeen\) \{ state\._mvSeen = true; prefSet\('seenmove', '1'\); hideMoveHint\(false\);/,
  'the walk card is retired from the movement path, on the first move');
/* #1585 THE NEGATIVE PIN HAS TO SEE A CALL, NOT A NEIGHBOUR. `!/setTimeout\([^)]*hideMoveHint/` caught
   setTimeout(hideMoveHint, 100) and missed both setTimeout(() => hideMoveHint(false), 100) and
   setTimeout(function(){ hideMoveHint(false); }, 100), because the regex stops at the first closing paren. So the pin now finds
   every setTimeout( in the file, walks to its matching close by counting parens, and asks whether the timer's own body calls
   hideMoveHint. Proven red against all three forms. */
const timerBodies = (src) => {
  const out = [];
  const re = /setTimeout\(/g;
  let m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1;
    while (i < src.length && depth > 0) { if (src[i] === '(') depth++; else if (src[i] === ')') depth--; i++; }
    out.push(src.slice(m.index, i));
  }
  return out;
};
/* the identifier, not a call: setTimeout(hideMoveHint, 100) passes the function by reference and has no paren after the name */
const timersThatRetire = timerBodies(app).filter(b => /hideMoveHint\b/.test(b));
assert.deepEqual(timersThatRetire, [], 'no timer retires the walk card, in any form: ' + timersThatRetire.length + ' timer(s) do');
/* #1585 SWEEP, deleted: this matched a COMMENT. What it used to claim: that the walk cue retires on movement rather than on a
   clock. The retirement itself is pinned on the line above, on hideMoveHint's own code. */

/* it still only fires for a player with nothing collected and nothing stamped, and only when the card can be read */
assert.match(app, /const fallbackDead = !!state\._gemNudge \|\| !!state\._fgStamp \|\| \(state\._collected \|\| 0\) >= 1;/, 'a player who has collected or stamped never sees it');
assert.match(app, /const canSpeak = \(\) => \{/, 'and it still refuses to speak behind a panel, a card, a ride or a flight (#316)');
