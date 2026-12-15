/* #348 a returning player's second session opened with the same sentence a new player gets - one chip naming the spire - because
   the streak pill, the only thing on that screen saying they were here before, was gated on the first COLLECT. Measured on the
   live domain with a persisted profile: session 1 joined and stamped, session 2 resumed the same account and showed the chip
   alone. The pill now shows from the first frame for a player who has stamped before this session.
   This test fails on the shipped build: the gate is firstCollected() only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes("if (n >= 1 && (firstCollected() || state._fgStamp)) { pill.textContent = n + ' day streak';"),
  'the streak pill shows for a returning player without waiting for a pickup');
/* it still refuses to show a streak of zero, and the words are unchanged */
assert.ok(!/if \(n >= 0/.test(app), 'a zero streak is still not a badge');
assert.ok(app.includes("pill.textContent = n + ' day streak'"), 'the sentence is the one that already existed');
/* the flag it reads is the same one the phone chip uses for the same case, and it is set from the server count */
/* #511 the chip keys on the return line and no longer on a collect; the streak pill above still reads both */
assert.ok(app.includes("if (phoneHud && !state._remember) {"),
  'the chip already reads this flag for the same reason');
assert.ok(app.includes("if (state._fgStamp == null) { try { state._fgStamp = (Number(state._stampsEver) || 0) >= 1; }"),
  'and the flag is the server lifetime count, not a local guess');
console.log('streak pill for a returning player: ok');
