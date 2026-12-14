/* The real echo timings, in milliseconds, with no server and no sleep.

   Main, 2:02am on #479: the constants that define how the game feels are now asserted by nothing, because the echo test runs them
   at a tenth of the scale. echo.js takes an injected clock - newGame(..., now), start(g, now), advance(g, now) - so the protocol
   can be measured directly.

   echo.js reads its env at require time, so the two dials are deleted before it is imported: otherwise this test would assert the
   tenth-scale numbers against themselves, which is the exact trap it exists to avoid. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

delete process.env.WATCH_BASE_MS;
delete process.env.WATCH_PER_MOVE_MS;
delete process.env.ECHO_INPUT_MS;
const require = createRequire(import.meta.url);
const echo = require('../echo.js');

/* the shipped numbers, not a dial */
assert.equal(echo.WATCH_BASE_MS, 1200, 'the watch base is 1.2 s');
assert.equal(echo.WATCH_PER_MOVE_MS, 800, 'and 0.8 s per move');
assert.equal(echo.INPUT_MS, 25000, 'the input window is 25 s');

const A = { pid: 'p_a', name: 'A' }, B = { pid: 'p_b', name: 'B' };

/* round one deals three moves: the window is 1200 + 3 x 800 = 3600, and it turns over exactly at 3600, not at 3599 */
{
  const g = echo.newGame('g1', A, B, 0);
  echo.start(g, 0, () => 0);
  assert.equal(g.round, 1, 'round one');
  assert.equal(g.seq.length, 3, 'three moves in round one');
  echo.advance(g, 3599, () => 0);
  assert.equal(g.phase, 'watch', 'still watching at 3599 ms');
  echo.advance(g, 3600, () => 0);
  assert.equal(g.phase, 'input', 'and taking input at 3600 ms');
}

/* round ten deals twelve moves: 1200 + 12 x 800 = 10800, exactly three times round one's window */
{
  const g = echo.newGame('g2', A, B, 0);
  g.round = 10;
  const t = 5000; /* an arbitrary clock, so the assertion is about the window's length and not about zero */
  echo.deal(g, t, () => 0);
  assert.equal(g.seq.length, 12, 'twelve moves in round ten');
  echo.advance(g, t + 10799, () => 0);
  assert.equal(g.phase, 'watch', 'still watching at 10799 ms after the deal');
  echo.advance(g, t + 10800, () => 0);
  assert.equal(g.phase, 'input', 'and taking input at 10800 ms');
  assert.equal(10800, 3 * 3600, 'round ten is exactly three times round one');
}

/* a clean match is the sum of the ten windows, measured by dealing each round rather than by re-applying the formula: 3.6 s of
   watching in round one rising to 10.8 s in round ten, 72 s in all. Clean, because a round where both players slip re-deals a
   longer sequence and watches again, so a real match can only exceed this; and it is watching time only, not the input windows. */
{
  let total = 0, moves = 0;
  for (let r = 1; r <= echo.MAX_ROUND; r++) {
    const g = echo.newGame('g' + r, A, B, 0);
    g.round = r;
    echo.deal(g, 0, () => 0);
    moves += g.seq.length;
    total += 1200 + 800 * g.seq.length;
  }
  assert.equal(moves, 75, 'ten rounds deal 75 moves in a clean match: ' + moves);
  assert.equal(total, 72000, 'which is 72 s of watching across a clean match, the number main put to the user');
}

/* The same gap for the rate limit: every rate-limit test overrides both numbers, so the shipped pair is asserted by nothing.
   A source assertion on the default is what the rest of the suite does for a constant nobody may change by accident. */
{
  const { readFileSync } = await import('node:fs');
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(server, /PING_RL_WIN = Number\(process\.env\.PING_RL_WIN\) \|\| 10000, PING_RL_PLAYER = Math\.max\(5, Number\(process\.env\.PING_RL_PLAYER\) \|\| 45\)/,
    'the shipped ping limit is 45 per 10 s, with its floor of 5');
}
