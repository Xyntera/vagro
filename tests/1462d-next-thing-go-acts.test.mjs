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

test('exactly one mark is written per press, and it says whether the action ran', () => {
  /* #1462e counting, not looking: a handler that writes the tap mark twice passes any "was it written" assertion. The close
     helper wrote `next_thing_tapped` for every press while the handler wrote it again on success, so a successful Go logged it
     twice and a failed one logged it once plus a failure - and the comment above said the opposite of the line below. */
  const body = showFn;
  const closeBody = body.slice(body.indexOf('const close = () =>'), body.indexOf("$('next-thing-close')"));
  assert.equal((closeBody.match(/logSessionGoal/g) || []).length, 0, 'closing the card writes no mark of its own');
  const handler = body.slice(body.indexOf("$('next-thing-go').onclick"));
  assert.equal((handler.match(/logSessionGoal\(/g) || []).length, 1, 'the Go handler writes exactly one mark');
  assert.match(handler, /logSessionGoal\(acted \? 'next_thing_tapped' : 'next_thing_go_failed'/, 'and the mark is the one the outcome decides');
  assert.equal((body.match(/'next_thing_tapped'/g) || []).length, 1, 'next_thing_tapped is written in one place only');
  assert.equal((body.match(/'next_thing_go_failed'/g) || []).length, 1, 'next_thing_go_failed is written in one place only');
  assert.match(handler, /acted = go\(\) !== false/, 'acted means something changed, not that nothing threw');
  assert.equal(handler.includes('acted = true'), false, 'a call that did not throw is not the same as an action that happened');
});

test('a destination reports whether it changed anything', () => {
  assert.match(goFn, /if \(!\$\('panel-' \+ name\)\) return false/, 'a missing panel is a false, not a throw');
  assert.match(goFn, /if \(!b \|\| b\.disabled\) return false/, 'a missing or disabled button is a false');
  assert.equal(goFn.includes('chat: () => setPanel('), false, 'no destination opens a panel without checking it exists');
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

test('the shipped handler would have failed that count', () => {
  /* the exact shape that was live: close(tapped) writes the mark for every press, and the handler writes it again on success */
  const shipped = `
    const close = (tapped) => { el.hidden = true; if (tapped) logSessionGoal('next_thing_tapped', t.key); };
    $('next-thing-close').onclick = () => close(false);
    $('next-thing-go').onclick = () => { let acted = false; try { go(); acted = true; } catch (e) {}
      close(true); if (acted) logSessionGoal('next_thing_tapped', t.key); else logSessionGoal('next_thing_go_failed', t.key); };`;
  const handler = shipped.slice(shipped.indexOf("$('next-thing-go').onclick"));
  const marksInClose = (shipped.slice(shipped.indexOf('const close ='), shipped.indexOf("$('next-thing-close')")).match(/logSessionGoal/g) || []).length;
  const marksInHandler = (handler.match(/logSessionGoal\(/g) || []).length;
  assert.ok(marksInClose > 0 || marksInHandler > 1, 'the regression case must break the rule: close wrote ' + marksInClose + ', handler wrote ' + marksInHandler);
  assert.ok(marksInHandler === 2, 'the shipped handler wrote the mark on both paths');
});
