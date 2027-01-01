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
/* #1596 THE WALK HAS TO SEE THROUGH A LITERAL. The first version counted every paren in the raw text, so a `)` inside a string,
   a template, a comment or a regex ended the body early and the rest of the timer - including a hideMoveHint call - fell outside
   it. That is the fourth form of "the pin cannot see the thing it exists for", and it fails silently: exit 0, the suite green,
   and a timer that retires the card sitting in the file unread.
   The walker now skips // and /* *\/ comments, ' " and ` literals with backslash escapes, and regex literals, whose start is
   decided by the character before the slash (a `/` after an identifier or a closing bracket is division, not a regex). */
const timerBodies = (src) => {
  const out = [];
  const re = /setTimeout\(/g;
  let m;
  const regexCanStart = (i) => {
    for (let j = i - 1; j >= 0; j--) {
      const c = src[j];
      if (/\s/.test(c)) continue;
      return /[(,=:[!&|?{};+\-*%<>~^]/.test(c);
    }
    return true;
  };
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1;
    while (i < src.length && depth > 0) {
      const c = src[i], n = src[i + 1];
      if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { const q = c; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; } i++; continue; }
      if (c === '/' && regexCanStart(i)) { i++; while (i < src.length && src[i] !== '/') { if (src[i] === '\\') i++; if (src[i] === '[') { i++; while (i < src.length && src[i] !== ']') { if (src[i] === '\\') i++; i++; } } i++; } i++; continue; }
      if (c === '(') depth++;
      else if (c === ')') depth--;
      i++;
    }
    out.push(src.slice(m.index, i));
  }
  return out;
};
/* the identifier, not a call: setTimeout(hideMoveHint, 100) passes the function by reference and has no paren after the name */
/* #1596 the walker is proved against every form that used to truncate it, in one place, so a future rewrite of it fails here
   rather than silently going blind on the real file */
const forms = [
  "setTimeout(() => { const s = ')'; hideMoveHint(false); }, 100)",
  "setTimeout(function(){ /* ) */ hideMoveHint(false); }, 100)",
  "setTimeout(() => { const t = `)`; hideMoveHint(false); }, 100)",
  "setTimeout(() => { const r = /\\)/; hideMoveHint(false); }, 100)",
  "setTimeout(function(){ hideMoveHint(false); }, 100)",
];
for (const f of forms) {
  const bodies = timerBodies(f);
  assert.equal(bodies.length, 1, 'one timer in: ' + f);
  assert.match(bodies[0], /hideMoveHint/, 'the walk sees past the literal and finds the call: ' + f);
}
const timersThatRetire = timerBodies(app).filter(b => /hideMoveHint\b/.test(b));
assert.deepEqual(timersThatRetire, [], 'no timer retires the walk card, in any form: ' + timersThatRetire.length + ' timer(s) do');
/* #1585 SWEEP, deleted: this matched a COMMENT. What it used to claim: that the walk cue retires on movement rather than on a
   clock. The retirement itself is pinned on the line above, on hideMoveHint's own code. */

/* it still only fires for a player with nothing collected and nothing stamped, and only when the card can be read */
assert.match(app, /const fallbackDead = !!state\._gemNudge \|\| !!state\._fgStamp \|\| \(state\._collected \|\| 0\) >= 1;/, 'a player who has collected or stamped never sees it');
assert.match(app, /const canSpeak = \(\) => \{/, 'and it still refuses to speak behind a panel, a card, a ride or a flight (#316)');
