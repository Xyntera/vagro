/* #1656 THE WORLD NAMES ITSELF, AND THE COLUMN CAN NOW ANSWER ITS QUESTION.

   last_screen recorded `state.panel || 'none'`. 'none' is what state.panel holds while a player is in the world with no panel open,
   so the state a first session is spent in was recorded as the same value a row that recorded nothing carries: 540 of 735 session
   rows said "none" and a real screen name appeared 71 times, and in the 17 unmarked sessions it never appeared at all.

   This runs the real function out of public/app.js rather than matching its text: if someone makes it return 'none' again, the
   first assertion goes red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const start = app.indexOf('function screenName()');
const end = app.indexOf('\n}', start);
assert.ok(start > -1 && end > start, 'screenName() is in the client');
const source = app.slice(start, end + 2);
const withPanel = (panel) => new Function('state', source + '\nreturn screenName();')({ panel });

test('a player in the world is recorded as world, not as none', () => {
  assert.equal(withPanel('none'), 'world');
  assert.equal(withPanel(undefined), 'world');
  assert.equal(withPanel(''), 'world');
});

test('a panel keeps its own name', () => {
  assert.equal(withPanel('passport'), 'passport');
  assert.equal(withPanel('ludo'), 'ludo');
});

test('both ping bodies ask the function, and the old expression survives only in prose', () => {
  assert.equal(app.split('screen: screenName()').length - 1, 2, 'transit body and walking body');
  /* the comment above the function quotes the expression it replaced, so the assertion is about CODE: a line that carries it
     must be a comment line. That is the property worth pinning - the expression may be described, never executed. */
  const codeLines = app.split('\n').filter((l) => l.includes("state.panel || 'none'") && !/^\s*(\*|\/\*)/.test(l));
  assert.deepEqual(codeLines, [], 'no code line keeps the old expression');
});
