/* THE PAD TOUCH COLUMN MUST BE ABLE TO SAY YES.
   Measured on the first qualifying arrival (Explorer2965, 1 Jan 17:05Z): ten pointerdowns, 360 pointermoves, pad_touches 0,
   moved at 1.07 s. The counter was attached to #joy, and #joy is pointer-events: none in style.css because the stick is
   created by a pointerdown on the canvas and drawn at the thumb - so no pointerdown can ever land on it and the column was
   dead by construction. Same class as the offsetParent card probe: a measurement that cannot say yes, which teaches the next
   person to ignore the column.

   WHAT THIS PINS: the count happens where the pad is actually taken - the canvas pointerdown that opens the stick - the
   old listener cannot be the only path while #joy is unhittable, and the count stops with the send. The proof that it reads
   non-zero and reads zero is two rig runs against the deployed build, not this file; a suite with no browser cannot make a
   pointerdown happen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');

test('the fact that killed the old counter is still the fact', () => {
  assert.match(css, /#joy \{[^}]*pointer-events: none/, '#joy is unhittable - if that ever changes, this test should be revisited');
});

test('the count happens at the pointerdown that opens the stick', () => {
  const i = app.indexOf("joy = { id: e.pointerId, x0: e.clientX");
  assert.ok(i > -1, 'the stick is still created in the canvas pointerdown handler');
  const block = app.slice(i, i + 400);
  assert.match(block, /state\._ftp\.pad\+\+/, 'the stick opening is what a pad touch means now');
});

test('the old, dead path cannot be the only one', () => {
  const i = app.indexOf("document.getElementById('joy')");
  const block = app.slice(i - 200, i + 600);
  assert.match(block, /getComputedStyle\(joy\)\.pointerEvents !== 'none'/, 'the element listener is kept only for a build that makes the pad hittable');
});

test('the count stops with the send', () => {
  const i = app.indexOf("logSessionGoal('first_touch'");
  const after = app.slice(i, i + 400);
  assert.match(after, /state\._ftp = null;/, 'a probe that keeps counting is a cost on every frame for the life of the page');
});
console.log('the pad count can say yes: ok');
