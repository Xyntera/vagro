/* #330 the reconnect banner named what was stale about OTHER players and said nothing about the player's own move, so a
   player whose connection died read four sentences about nearby avatars and beach balls and was never told that what they
   do now may not be saved. Measured on a real offline switch: the banner appears at 4 s, which is fine; the words were the
   gap. This test fails on the build that shipped: the string stops at "paused" and goes straight to the reassurance. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes("text.textContent='Nearby players are not updating. Their positions may be old. Shared beach balls are paused. What you do now may not be saved. You can keep exploring.';"),
  'the offline banner says that what the player does now may not be saved');
assert.ok(app.includes("const retry=document.createElement('button');retry.type='button';retry.textContent='Retry connection';"),
  'and keeps the one action it offers');
assert.ok(app.includes("worldConnection.hidden=!stale||state.stage!=='play'||!!state.transit||!!state._protoPrague;"),
  'the banner is still driven by the failed world poll, not by a new flag');
console.log('offline banner says it may not be saved: ok');
