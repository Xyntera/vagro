/* #1477 A DAY IS KEPT BY A GOAL, NOT BY A VISIT.

   `visitStreak` counts days opened, and the join handler advances it on any authenticated session, so the only number in the game
   that can go down is free to keep. Measured in the first-session probe: the pill reads "1 day streak" at the end of a session with
   one collect, and nothing on the screen says it can be lost.

   `keptDay` is the rule that makes it cost something: a day counts when at least one goal was finished in the player's own day.
   These tests pin the four cases the server will rely on, and the one behaviour change - opening the game without finishing a goal
   no longer advances the number. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { keptDay, dayBefore } from '../streak.js';

const T = '2026-12-29';

test('a day with no goal finished does not count, and does not take anything away', () => {
  assert.deepEqual(keptDay(0, null, T, false), { streak: 0, changed: false }, 'a first visit with nothing done is not day one');
  assert.deepEqual(keptDay(3, dayBefore(T), T, false), { streak: 3, changed: false }, 'yesterday counted and today is still open: the number waits, it does not fall');
  assert.deepEqual(keptDay(3, '2026-12-20', T, false), { streak: 3, changed: false }, 'and a gap is not applied until something is finished, so a stale number is never rewritten by a visit');
});

test('a finished goal keeps the day, and the streak grows from yesterday', () => {
  assert.deepEqual(keptDay(0, null, T, true), { streak: 1, changed: true }, 'first ever day, with a goal');
  assert.deepEqual(keptDay(3, dayBefore(T), T, true), { streak: 4, changed: true }, 'yesterday kept and today kept: it grows');
  assert.deepEqual(keptDay(1, dayBefore(T), T, true), { streak: 2, changed: true }, 'day one to day two');
});

test('a kept day counted twice does not grow twice', () => {
  assert.deepEqual(keptDay(4, T, T, true), { streak: 4, changed: false }, 'the same day again is the same day');
  assert.deepEqual(keptDay(0, T, T, true), { streak: 1, changed: true }, 'and a row with no number yet is set to one, not to zero');
});

test('a stored day ahead of today is not a gap: travelling west does not cost a streak', () => {
  /* #1477a the edge the rule had to adopt: `last_day` later than the player's current day, which is what a westward flight or a date
     line does. The gap branch would reset it to one, and the person it punishes is the one we are trying to win back. */
  assert.deepEqual(keptDay(6, '2026-12-30', T, true), { streak: 6, changed: false }, 'a day ahead of today leaves the number alone');
  assert.deepEqual(keptDay(6, '2026-12-30', T, false), { streak: 6, changed: false }, 'and so does a visit, so nothing is written either way');
  assert.deepEqual(keptDay(1, '2027-01-02', T, true), { streak: 1, changed: false }, 'the boundary case is the same rule, not a special one');
});

test('a gap starts again at one, not at zero', () => {
  assert.deepEqual(keptDay(9, '2026-12-20', T, true), { streak: 1, changed: true }, 'nine days broken is one day kept');
  assert.deepEqual(keptDay(9, null, T, true), { streak: 1, changed: true }, 'and a row with no day at all is day one');
});
