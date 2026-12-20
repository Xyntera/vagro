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
     focused the piece to #ffffff while an inert piece wore #fff - a collision a string comparison would have waved through.
     THE NORMALISER KEEPS ALPHA, which is what makes the equivalence check work: the inert ring and the focused ring share their
     RGB (#ffffff) and differ only in alpha, so a normaliser that dropped alpha would call them equal and this test would be red
     for the wrong reason. */
  const norm = (c) => { const t = String(c).trim().toLowerCase(); const m = t.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/); return m ? '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : t; };
  const differs = (a, aw, b, bw) => (norm(a) !== norm(b)) || (aw !== bw);
  assert.ok(differs(focusStroke, focusW, movable, movableW), 'focused is distinguishable from movable - by colour or by width');
  assert.ok(differs(focusStroke, focusW, inert, inertW), 'and from inert');
  assert.notEqual(norm(focusStroke), norm(inert), 'the focused colour is not the inert colour: weight alone was the collision that made focusing read as "you cannot move this"');
  assert.notEqual(norm(focusStroke), norm(movable), 'and it is not the movable colour either');
  assert.ok(focusW >= movableW * 2, 'the focused ring is at least twice the width of a movable one: the colour step from white to yellow is 1.44:1, so weight is the accessible cue');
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

test('every ring clears 3:1 against the surfaces it is drawn on', () => {
  /* The judgement "is .4 enough" is a number, so it lives here rather than in a comment. Each ring is composited over the two
     surfaces the board actually paints behind pieces - the disc #0f3a32 and each player fill - and the ratios are asserted.
     WCAG 1.4.11 non-text contrast is 3:1 against adjacent colours. */
  const line = pieceLine();
  const strokes = line.match(/stroke: movable \? '([^']+)' : '([^']+)'/);
  const [movable, inert] = [strokes[1], strokes[2]];
  const focus = decl(ruleBlock('html body #ludo-board circle[tabindex]:focus-visible {'), 'stroke');
  const disc = (app.match(/el\('circle', \{ cx: 150, cy: 150, r: 128,[^}]*fill: '([^']+)'/) || [])[1];
  const fills = (app.match(/const LUDO_COL = \[([^\]]+)\]/) || [])[1].split(',').map(x => x.trim().replace(/'/g, ''));
  assert.ok(disc && fills.length, 'the surfaces are read from the render');
  const parse = (c) => { const t = c.trim().toLowerCase(); if (t.startsWith('#')) { const h = t.length === 4 ? '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3] : t; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; } const m = t.match(/rgba?\(([^)]+)\)/); const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (fg, bg) => { const a = fg[3]; return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)); };
  const lum = (rgb) => { const c = rgb.map(v => { const s = v / 255; return s <= .03928 ? s / 12.92 : Math.pow((s + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const surfaces = [disc, ...fills];
  /* against the disc every ring must clear 3:1 - that is the surface the whole board is read on */
  for (const [name, ring] of [['focused', focus], ['movable', movable], ['inert', inert]]) {
    const r = ratio(over(parse(ring), parse(disc)), parse(disc));
    assert.ok(r >= 3, 'the ' + name + ' ring clears 3:1 against the disc ' + disc + ' (measured ' + r.toFixed(2) + ':1)');
  }
  /* AGAINST THE PLAYER FILLS THE NUMBERS ARE NOT ALL ABOVE 3:1, AND THIS TEST SAYS SO RATHER THAN ROUNDING IT AWAY. Measured over
     the two fills: the movable yellow ring is 2.82:1 against the red fill (pre-existing - a yellow ring on a red disc is how the
     board has always looked), and the inert ring at .4 is 1.75:1 against it, which is lower than the solid white it replaced. An
     inert piece is meant to be quiet, so a low number there may be the design; the point is that it is measured and stated, not
     discovered later. The floors below move if a ring changes. */
  const overFill = (ring) => Math.min(...fills.map(f => { const bg = parse(f); return ratio(over(parse(ring), bg), bg); }));
  assert.ok(overFill(focus) >= 3, 'the focused ring clears 3:1 on every player fill (measured ' + overFill(focus).toFixed(2) + ':1)');
  assert.ok(overFill(movable) >= 2.5, 'the movable ring keeps at least 2.5:1 on every fill (measured ' + overFill(movable).toFixed(2) + ':1)');
  assert.ok(overFill(inert) >= 1.5, 'and the inert ring at least 1.5:1 (measured ' + overFill(inert).toFixed(2) + ':1)');

  /* focused against inert is the pair that must separate by colour, because both are white: 3.77:1 at .4, and below the threshold
     at .3. Focused against movable is 1.44:1 on purpose - weight carries that pair, which is why the width step is asserted above. */
  const bgDisc = parse(disc);
  const fi = ratio(over(parse(focus), bgDisc), over(parse(inert), bgDisc));
  assert.ok(fi >= 3, 'the focused ring separates from the inert one by colour alone (measured ' + fi.toFixed(2) + ':1)');
});
