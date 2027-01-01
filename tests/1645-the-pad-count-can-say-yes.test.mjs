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

/* no guessed-length windows: #1400 ratchets them, and the line is the property here, not a block */
const lines = app.split('\n');

test('the count happens at the pointerdown that opens the stick', () => {
  const at = lines.findIndex((l) => l.includes('joy = { id: e.pointerId'));
  assert.ok(at > -1, 'the stick is still created in the canvas pointerdown handler');
  assert.ok(/state\._ftp\.pad\+\+/.test(lines[at + 1] || ''), 'the stick opening is what a pad touch means now: ' + (lines[at + 1] || ''));
});

test('the old, dead path cannot be the only one', () => {
  assert.ok(lines.some((l) => /getComputedStyle\(joy\)\.pointerEvents !== 'none'/.test(l)),
    'the element listener is kept only for a build that makes the pad hittable');
});

test('there is exactly one counter, and it is the touch branch', () => {
  /* the reviewer's mutation: add a mouse-counting increment alongside the right one and the old pin stayed green, so a later change
     that counted a canvas click on desktop would make the pad column say yes for a mouse and nothing would notice. */
  const hits = app.match(/state\._ftp\.pad\+\+/g) || [];
  assert.equal(hits.length, 1, 'one increment in the whole file, got ' + hits.length);
  const at = lines.findIndex((l) => l.includes('joy = { id: e.pointerId'));
  assert.ok(/state\._ftp\.pad\+\+/.test(lines[at + 1] || ''), 'and it is the line after the touch that opens the stick');
  const touchBranch = lines.findIndex((l) => l.includes("e.pointerType === 'touch'"));
  assert.ok(touchBranch > -1 && touchBranch < at, 'which sits inside the touch branch, not a pointer-agnostic one');
});

test('the count stops with the send', () => {
  assert.ok(lines.some((l) => l.includes('state._ftp = null;')),
    'a probe that keeps counting is a cost on every frame for the life of the page');
});
console.log('the pad count can say yes: ok');
