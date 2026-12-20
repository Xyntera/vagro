/* #1421 The line built for a returning player never fired on the path a returning player takes.

   Measured on the live build at 390 px, marked account: joined, walked for a second, reloaded, tapped Continue. The card was
   the returning card - "The world is where you left it.", "Continue adventure" - and the points came back as 15. But in the
   world, state._returning read false at 1 s, 5 s and 12 s, so fgWelcome() returned null and the goal slot never showed the
   one line that exists for a second session: "welcome back, and how many of today's goals are left" (#217).

   The cause: state._returning is read from the seenplay pref on the FIRST-JOIN path only (app.js, the block that ends with
   pushToast('Welcome! +15 points')). A player who reloads takes the resume branch of the join tap instead, which sets the
   stage, spawns, syncs and enters the world without ever reading the pref. So on the only path a returning player takes, the
   marker that means "returning" was never set, and the greeting that depends on it could not appear.

   The fix reads the same pref by the same rule in the resume branch, before enterWorld so the goal slot's first render sees
   it. The first-join path is unchanged.

   WHAT THIS TEST CANNOT SEE: it reads the two branches. It cannot prove the greeting renders - that needs a reload with a
   saved account, which is the rig (rig/probegoal.js, which is how this was found) - and it cannot prove the count in the line
   is right, which is goalsLeft()'s own property. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

test('both paths that open the world set the returning marker', () => {
  /* #1424h the marker is no longer read from this device's pref, but both paths still have to set it before the world opens:
     the first-join path to false (a join is a new account), the resume path to null so it waits for the server's answer. */
  assert.equal([...app.matchAll(/state\._returning = false; prefSet\('seenplay', '1'\)/g)].length, 1, 'the join path sets it false');
  assert.equal([...app.matchAll(/state\._returning = null; prefSet\('seenplay', '1'\)/g)].length, 1, 'the resume path leaves it unanswered');
});

test('the resume path sets it before it enters the world', () => {
  /* the resume branch is the one whose block ends with enterWorld(); find it and check the order inside it */
  const at = app.indexOf("if (acc && acc.playerId) {\n        state.account = acc;");
  assert.ok(at > 0, 'the resume branch of the join tap exists');
  const end = app.indexOf('enterWorld();', at);
  assert.ok(end > at, 'and it calls enterWorld');
  const branch = app.slice(at, end);
  assert.match(branch, /state\._returning = null;/, 'the marker is cleared in the branch, so nothing stale greets them');
  assert.ok(branch.indexOf('state._returning') < end, 'and before enterWorld, so the goal slot sees it on its first render');
  assert.match(branch, /prefSet\('seenplay', '1'\)/, 'and the pref is written again, so the next visit is also a return');
});

test('the greeting still depends on the marker it now receives', () => {
  const fg = app.indexOf('function fgWelcome()');
  assert.ok(fg > 0, 'fgWelcome exists');
  const body = app.slice(fg, app.indexOf('\n}', fg));
  assert.match(body, /if \(!state\._returning\) return null/, 'the greeting is still gated on the marker');
});
