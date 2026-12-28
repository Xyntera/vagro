/* #1472b A COMMENT THAT NAMES AN ELEMENT BY A NICKNAME IS HOW IT GOT WRONG.

   The first-session probe (#1472) captured a fresh session and reported that a landmark chip reading "Stamp · 2 m" was on screen from
   the first frame. The comment written from those frames then called that element "the landmark pill" and concluded that "the pill"
   stays up while the next-thing card is up. It does not: the pill is #first-goal, it is off by default (#1465) and it is hidden while
   the card is up (#1462m). The element the probe saw is the CHIP, #landmark-hint. The correction was written from a screenshot and a
   memory of an id, which is the same defect as the sentence it was replacing - one layer out.

   So this file pins three things, in the order that would have caught it:
     1. the two elements are DIFFERENT elements in the page, with the ids the comment uses;
     2. the behaviour the comment cites is still there - syncFirstGoal hides #first-goal while the card is up;
     3. the comment names both ids, so the next editor cannot go back to a nickname without going red.

   It is a weaker guard than #949's (which pinned the direction of a fact), and it says so: a comment can still be wrong about a
   behaviour it names correctly. What it cannot do any more is be wrong about WHICH element it is talking about. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const nextThing = readFileSync(new URL('../public/next-thing.js', import.meta.url), 'utf8');

test('the pill and the chip are two different elements', () => {
  assert.match(html, /id="first-goal"/, 'the pill is #first-goal');
  assert.match(html, /id="landmark-hint"[^>]*><span id="landmark-hint-text"><\/span>/, 'the chip is #landmark-hint, and its text is #landmark-hint-text');
  const pillAt = html.indexOf('id="first-goal"');
  const chipAt = html.indexOf('id="landmark-hint"');
  assert.ok(pillAt > 0 && chipAt > 0 && pillAt !== chipAt, 'and they are not the same element: pill at ' + pillAt + ', chip at ' + chipAt);
});

test('the behaviour the comment cites is still in the code', () => {
  const sync = bodyOf(app, 'function syncFirstGoal(');
  canary(sync.length, 400, 'syncFirstGoal');
  assert.match(sync, /if \(state\._nextThingUp\) \{ el\.hidden = true; return; \}/, 'the card still hides the pill');
  assert.match(sync, /prefGet\('goalpill', 'off'\) !== 'on'/, 'and the pill is still off by default (#1465)');
  assert.match(sync, /const el = \$\('first-goal'\)/, 'and the element it hides is the pill, not something else');
});

test('the comment names both ids instead of a nickname', () => {
  assert.match(nextThing, /#landmark-hint/, 'the comment names the chip by id');
  assert.match(nextThing, /#first-goal/, 'and the pill by id');
  assert.match(nextThing, /state\._nextThingUp\) \{ el\.hidden = true; return; \}/, 'and quotes the line that enforces the hiding, so a reader can check it');
  assert.ok(!/landmark pill/i.test(nextThing), 'no comment calls the chip a pill: that was the error');
});
