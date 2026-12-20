/* #1393 an optimistic credit comes off the display when the server answers again.

   The rig measured this on the live build: onLine true, every /api/ request refused, two gems stepped on before the pause took
   hold. Both were restored, both had their optimistic points added, resyncPoints ran in the failure branch and failed with
   everything else, and nothing ever ran it again - so when the network returned and a real collect landed, the counter still
   read 30 while the server had 15, until a reload. Wrong-until-a-reload is the version of the trap a player meets.

   The reversal is a re-read, not a subtraction: resyncPoints sets the number from the server's own total, so it does not matter
   how many credits went on while the network was down. The trigger is the ping ack clearing apiDown - the moment the server is
   answering - guarded by the transition so a healthy session never resyncs there, and bounded by resyncPointsRetry's own
   attempts so a recovery that fails cannot loop.

   Fails on eabc803, where the ack clears apiDown and nothing else. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

/* the ack branch: clear, then resync once on the transition */
const ack = code.indexOf('state._pingAckGen = g;');
assert.ok(ack > 0, 'the ping ack branch exists');
const branch = code.slice(ack - 200, ack + 400);
assert.match(branch, /const wasDown = state\.apiDown;/, 'the ack remembers whether the session was down');
assert.ok(branch.indexOf('const wasDown') < branch.indexOf('state.apiDown = false'), 'before it clears the flag');
assert.match(branch, /if \(wasDown\) \{ try \{ resyncPointsRetry\(\); \}/, 'and resyncs only on the transition, not on every ack');

/* the reversal is the server's number, not arithmetic on a local award */
const resync = (() => {
  const at = code.indexOf('async function resyncPoints(');
  assert.ok(at > 0, 'resyncPoints exists');
  const open = code.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return code.slice(open, i + 1);
})();
assert.match(resync, /setPoints\(me\.player\.points\)/, 'the number comes from the server');
assert.ok(!/setPoints\([^)]*[-+]/.test(resync), 'and is never adjusted by arithmetic, so it is indifferent to how many credits were added');

/* bounded: it gives up rather than retrying forever */
const retry = code.slice(code.indexOf('async function resyncPointsRetry('), code.indexOf('async function onCollect('));
assert.match(retry, /for \(let i = 0; i < attempts; i\+\+\)/, 'the retry loop is bounded by its attempts');
assert.match(retry, /return false;/, 'and reports that it gave up');

console.log('1393 the credit: reversed by the server total on the ack that ends the outage, once per recovery, bounded');
