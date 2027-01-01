/* #1631 A PROBE THAT CANNOT SAY YES IS NOT A MEASUREMENT.

   The first version of the first-touch probe asked whether the walk card was on screen with `el.offsetParent !== null`. The card
   is `position: fixed` (public/style.css:1519), and a fixed element's offsetParent is null whether it is visible or not - so the
   column answered false for every player on every path, and I read that as "the replay path leaves the player with no card".
   The reading was mine, not the game's.

   The rule: the probe decides visibility with tests that are true of a fixed element that is really on screen - hidden off,
   computed visibility not hidden, and a box with real width. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the card probe does not use offsetParent', () => {
  /* the comment above the code names offsetParent on purpose, because the reason it is wrong is the whole point of the fix:
     a comment that DESCRIBES the old test is not the old test (#1424g), so the check reads the code with comments stripped */
  const body = bodyOf(app, 'function armFirstTouchProbe()').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(body, /offsetParent/, 'offsetParent is null for the fixed-position card, visible or not');
  assert.match(body, /el\.hidden\) return false/, 'a card with the hidden attribute is not on screen');
  assert.match(body, /getComputedStyle\(el\)\.visibility/, 'computed visibility is consulted');
  assert.match(body, /getBoundingClientRect\(\)/, 'and the box has to have real size');
});

test('the card really is fixed, which is why the old test was wrong', () => {
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const rule = css.match(/#move-hint \{[^}]*\}/);
  assert.ok(rule, '#move-hint still has a rule');
  assert.match(rule[0], /position:\s*fixed/, 'the card is fixed, so offsetParent is always null for it');
});
