/* #1405 two halves of one rule on the Goals panel: it lists only what a player can act on today, and its own header counts that
   same set. Before this, a solo player read "Five small things to do today" over four rows, one of which was "Say hello in chat
   - Needs company" at 0/1 and could never move. #1338 closed the disagreement between the slot, goalsLeft() and the all-done
   check; the panel's header still carried a number of its own.

   Fails on the tree before it: the header was static copy with "Five" in index.html, and the row was drawn with the company
   label instead of being skipped. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const panel = bodyOf(app, 'function renderGoals(');

test('the panel function was actually read', () => {
  canary(panel.length, 600, 'renderGoals body');
});

test('a goal that cannot be done here is not drawn, and a done one still is', () => {
  assert.match(panel, /if \(!on && !done\) continue;/, 'the row is no longer skipped, so an unoffered goal is back on the list');
});

test('the header counts the offered set, from the same set the rows come from', () => {
  assert.match(panel, /const offered = goalsOffered\(\)/, 'the panel no longer reads the offered set');
  assert.match(panel, /\$\('goals-sub'\)/, 'nothing writes the header line');
  assert.match(panel, /offered\.length/, 'the header number is not the offered count');
  assert.ok(!/Five small things/.test(html), 'index.html still carries a fixed five in the header');
});

test('the words table covers every count the set can have', () => {
  const words = bodyOf(app, 'const GOAL_COUNT_WORDS =');
  for (const n of [1, 2, 3, 4, 5]) assert.match(words, new RegExp(n + ": '[A-Z]"), 'no word for ' + n);
});
