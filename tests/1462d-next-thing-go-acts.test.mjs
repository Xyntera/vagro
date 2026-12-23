/* #1462d Go did nothing, and the metric said it worked.

   The card exists for one moment - the fourth minute, when the goals are done - and its single button was wired to:

       $('next-thing-go').onclick = () => { close(true); try { openPanel && t.key !== 'streak' ? null : null; } catch (e) {} };

   Both branches null. A player tapped Go, the card closed, and `next_thing_tapped` was logged: a press recorded as intent
   satisfied. That number is the only evidence this feature has, and it would have read "solved" for a button that went nowhere.

   The rule this file holds: Go runs a surface the game already has for the goal the card named, a key with no destination gets no
   button at all, and the tap mark is written only when the action ran.

   WHAT THIS TEST CANNOT SEE: it reads the client source. It cannot prove `setPanel('localmap')` puts the named landmark on screen,
   it cannot prove the ride list opens on a tap in a real session, and it does not click anything. Those are frames in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const thing = readFileSync(fileURLToPath(new URL('../public/next-thing.js', import.meta.url)), 'utf8');

const goFn = bodyOf(app, 'function nextThingGo(key)');
const showFn = bodyOf(app, 'function showNextThing()');

test('the button is not wired to a body that does nothing', () => {
  assert.equal(app.includes('? null : null'), false, 'the dead handler is gone');
  assert.match(showFn, /const go = nextThingGo\(t\.key\)/, 'the card asks for the goal\'s destination');
});

test('a key with no destination gets no button', () => {
  assert.match(showFn, /\$\('next-thing-go'\)\.hidden = !go;/, 'the button is hidden when there is nowhere to go');
});

test('the tap mark means the action ran', () => {
  const onclick = showFn.slice(showFn.indexOf('next-thing-go\').onclick'));
  const acted = onclick.indexOf('acted = true');
  const tap = onclick.indexOf("logSessionGoal('next_thing_tapped'");
  const fail = onclick.indexOf("logSessionGoal('next_thing_go_failed'");
  assert.ok(acted > 0, 'the handler records whether the action ran');
  assert.ok(tap > acted, 'the tap mark is written after the action, not before it');
  assert.ok(fail > 0, 'a press that reached no panel is counted as a failure, not as a tap');
});

test('every goal the card can name has a destination, so a new goal cannot ship with a dead Go', () => {
  const goals = [...thing.matchAll(/\['([a-z]+)'/g)].map((m) => m[1]);
  assert.ok(goals.length >= 5, 'the goal list is readable');
  for (const key of goals) {
    assert.ok(goFn.includes(key + ":"), 'goal "' + key + '" has no destination in nextThingGo');
  }
});

test('the streak has no destination, because there is nothing to go to tomorrow', () => {
  assert.equal(goFn.includes('streak:'), false, 'the streak must not be given a panel');
});
