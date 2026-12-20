/* #1424j the board's keyboard focus indication, and the guard that keeps it from going quiet.

   The board is a [tabindex] element, so #90's catch-all (style.css:2181, html body [tabindex]:focus-visible) painted it with a
   3px #ff8a2a rectangle and a 5px dark halo. The board's box is a square larger than the play circle, so that read as a frame
   around the play area rather than as the board being live, and the same rule drew a rectangle around every movable piece - a
   23px disc with a box round it, on the element a keyboard player reaches next.

   THE CHANGE: the board stands the catch-all down and lights up the disc it already draws, whose edge is at the play area's own
   radius. A movable piece stands the catch-all down too and keeps the glow and the stroke it already had, and the focused piece
   takes a ring of its own. The board's three ring states are dim white (cannot move), yellow (can move) and solid white (focused).

   WHAT THIS TEST ASSERTS, and why it is shaped this way: the property is not "the focused piece differs from a movable piece" and
   it is not "the numbers are white and 4.5". It is that the focused ring is distinguishable from every ring the board can show, in
   every state. The expected values are read out of the render and the stylesheet rather than repeated here, so a width or colour
   changed for a good reason moves both sides together instead of raising a false red - and a change that erases the distinction
   goes red, which is the failure that matters: an earlier version focused the piece to solid white, which is the colour an inert
   piece wore, so focusing swapped "you can move this" for the signal that says you cannot.

   WHAT THIS TEST CANNOT SEE: it reads the source. Whether the ring is legible is a picture question, taken with a real key. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const pieceLine = () => { const at = app.indexOf("el('circle', { cx: x, cy: y, r: movable ? 10 : 8,"); assert.ok(at > 0, 'the piece circle is still drawn where this test reads it'); return app.slice(at, app.indexOf('\n', at)); };
const ruleBlock = (selector) => { const at = css.indexOf(selector); assert.ok(at > 0, 'the rule exists: ' + selector); return css.slice(at, css.indexOf('}', at)); };
const decl = (block, name) => { const m = block.match(new RegExp(name + ":\\s*([^;]+)!")); return m ? m[1].trim() : null; };

test('the three ring states are three different things, and focus is one of them', () => {
  const line = pieceLine();
  const movableStroke = line.match(/stroke: movable \? '([^']+)' : '([^']+)'/);
  assert.ok(movableStroke, 'the render picks a stroke by whether the piece can move');
  const [movable, inert] = [movableStroke[1], movableStroke[2]];
  const widths = line.match(/'stroke-width': movable \? ([\d.]+) : ([\d.]+)/);
  assert.ok(widths, 'and a width');
  const [movableW, inertW] = [Number(widths[1]), Number(widths[2])];
  const focus = ruleBlock('html body #ludo-board circle[tabindex]:focus-visible {');
  const focusStroke = decl(focus, 'stroke');
  const focusW = Number(decl(focus, 'stroke-width'));
  assert.ok(focusStroke && focusW, 'the focused piece has a stroke and a width of its own');
  /* colours are compared as colours, not as strings: #fff and #ffffff are the same ring, and an earlier version of this change
     focused the piece to #ffffff while an inert piece wore #fff - a collision a string comparison would have waved through. */
  const norm = (c) => { const t = String(c).trim().toLowerCase(); const m = t.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/); return m ? '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : t; };
  const differs = (a, aw, b, bw) => (norm(a) !== norm(b)) || (aw !== bw);
  assert.ok(differs(focusStroke, focusW, movable, movableW), 'focused is distinguishable from movable - by colour or by width');
  assert.ok(differs(focusStroke, focusW, inert, inertW), 'and from inert');
  assert.notEqual(norm(focusStroke), norm(inert), 'the focused colour is not the inert colour: weight alone was the collision that made focusing read as "you cannot move this"');
  assert.notEqual(norm(focusStroke), norm(movable), 'and it is not the movable colour either');
  assert.ok(focusW > movableW, 'the focused ring is also heavier than a movable one');
  assert.ok(differs(movable, movableW, inert, inertW), 'and a movable piece is distinguishable from an inert one, which is the whole point of the yellow ring');
});

test('the class the render puts on the disc is the class the focus rule targets', () => {
  const at = app.indexOf("el('circle', { cx: 150, cy: 150, r: 128,");
  assert.ok(at > 0, 'the play disc is still drawn where this test reads it');
  const cls = (app.slice(at, app.indexOf('\n', at)).match(/class: '([\w-]+)'/) || [])[1];
  assert.ok(cls, 'the disc carries a class the stylesheet can target');
  const rule = css.match(/#ludo-board:focus-visible \.([\w-]+) \{/);
  assert.ok(rule, 'and a focus rule targets a class on the board');
  assert.equal(rule[1], cls, 'the two strings are the same string, so a rename on one side cannot silence the ring');
  assert.match(ruleBlock('html body #ludo-board:focus-visible .' + cls), /stroke: rgba\(255, ?138, ?42/, 'and that rule is what brightens the disc');
});

test('both stand-downs are present, so the global rectangle cannot come back', () => {
  for (const sel of ['html body #ludo-board:focus-visible {', 'html body #ludo-board circle[tabindex]:focus-visible {']) {
    const block = ruleBlock(sel);
    assert.match(block, /outline: none !important;/, 'no rectangle: ' + sel);
    assert.match(block, /box-shadow: none !important;/, 'and no halo: ' + sel);
  }
  assert.match(css, /\.ludo-movable[^{]*\{[^}]*filter: ?drop-shadow/, 'the glow that marks a movable piece is still in the stylesheet');
});
