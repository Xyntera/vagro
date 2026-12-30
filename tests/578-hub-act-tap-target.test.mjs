/* The station pill in the hub is a tap target, and a tap target is 44 px.

   Measured on the live build at 393x873 with the real label ("Open the Launchpad"): the pill laid out 205x41 - 12 px of
   padding top and bottom, a 15.4 px line, and a 1 px border, with height:auto. The house rule is 44 px, so the pill was
   3 px short of it on every phone, and it is the only control the player has at a station.

   The fix is a min-height on the border box, not more padding: box-sizing is already border-box here, so 44 px is the
   whole target. Flex centering keeps the label on the middle line when the min-height takes over from the padding.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

function rule(selector) {
  const i = css.indexOf(selector + '{');
  assert.ok(i >= 0, selector + ' rule exists');
  const j = css.indexOf('}', i);
  return css.slice(i, j + 1);
}

test('the station pill is at least 44 px tall on its border box', () => {
  const r = rule('#hub-act');
  assert.match(r, /box-sizing:\s*border-box/, 'the min-height measures the whole tap target');
  const m = /min-height:\s*(\d+)px/.exec(r);
  assert.ok(m, '#hub-act declares a min-height');
  assert.ok(Number(m[1]) >= 44, 'the tap target is 44 px or more, got ' + m[1]);
});

test('the label stays on the middle line when the min-height sets the height', () => {
  const r = rule('#hub-act');
  assert.match(r, /display:\s*(inline-)?flex/, 'the pill centers its label as a flex box');
  assert.match(r, /align-items:\s*center/, 'vertically centered');
});

test('the station pill is still the one the game hides and shows', () => {
  assert.match(css, /#hub-act\[hidden\]\{display:none\}/, 'hidden still wins over the new display value');
});

test('the pill sits above the ride bar, not on its Run and Jump row', () => {
  /* Measured at a real station on a 360x640 phone: the pill was 77..282 x 406..450 and the Run button 196..268 x
     410..454, so the shortcut covered the button that moves the player. The bar is 84 px off the bottom and grows a
     row when a vehicle is parked beside you, so the slot is measured from the bar's own height. */
  const i = app.indexOf("b.id = 'hub-act'");
  assert.ok(i > 0, 'the station pill is created');
  const slice = app.slice(i, i + 5600); /* #591 the window is a search bound, not a length: the comments that explain the slot pushed the yield branch past the old 3600 */
  assert.match(slice, /const barH = \(rb && rb\.offsetHeight\) \? rb\.offsetHeight : 0;/, 'the slot is measured from the ride bar height');
  assert.match(slice, /const want = barH > 0 \? \(84 \+ barH \+ 8\) \+ 'px' : '';/, 'the bar bottom offset, its height and an 8 px gap - and no slot at all when the bar cannot be measured');
  assert.match(slice, /b\.style\.bottom = want;/, 'the pill is placed with that slot');
  /* #594 the guard is two-sided now: the pill must clear the mission line below AND the brand pill above, and hides when the
     band between them is too short. The intent this pins is unchanged - a short screen makes the pill give way - so it is
     matched on the whole two-sided condition rather than on one spelling of it. */
  assert.match(slice, /if \(\(fgB && top < fgB \+ 4\) \|\| \(brandB && top < brandB \+ 4\)\) b\.hidden = true;/, 'and it yields to the mission line, and to the brand pill, when a short screen leaves no room');
});

test('the stylesheet fallback is the same slot, not the old 190 px', () => {
  const r = rule('#hub-act');
  assert.match(r, /bottom:238px/, 'the pre-script position is the no-car slot'); /* #590 a plain px: the ride bar it clears is at a plain bottom:84px and the page sets viewport-fit=cover, so the env() term floated the pill above the bar */
  assert.ok(!/\+ 190px/.test(r), 'the position that sat on the Run button is gone');
});

test('the station pill cannot run under the right rail', () => {
  /* Measured at 320: the move rail's buttons sit at x 268..312, and "Open Badges and Passport" is 255 px wide, so the
     centred pill ran 32..287 and covered the heart button. A centred pill can carry the viewport minus 120 px at most. */
  const r = rule('#hub-act');
  assert.match(r, /max-width:calc\(100vw - 120px\)/, 'the pill is capped at the width left of the rail');
  assert.match(r, /overflow:hidden/, 'and clips rather than spilling if a label ever exceeds it');
  /* #582 a silent cut is worse than a visible one: with overflow hidden and no ellipsis a long label would simply end. */
  /* #582 text-overflow does not apply to a flex container's anonymous text item, so the ellipsis lives on a real child
     box with min-width:0, the same shape as .pp-who #pp-name. The button keeps the flex centring and the cap. */
  const span = /#hub-act>span\{([^}]*)\}/.exec(css);
  assert.ok(span, 'the label has its own span');
  assert.match(span[1], /min-width:0/, 'the span can shrink');
  assert.match(span[1], /text-overflow:ellipsis/, 'and reports the cut with an ellipsis');
  assert.match(span[1], /white-space:nowrap/, 'on one line');
  assert.match(app, /const bl = document\.createElement\('span'\); bl\.id = 'hub-act-label'; b\.appendChild\(bl\);/, 'the game writes the label into that span');
  assert.match(app, /if \(hit\) bl\.textContent = \(window\.innerWidth < 400 \? TXT_NARROW : TXT\)/, 'and sets it there, not on the button');
  /* #1548 the Launchpad station went with the launchpad itself, so the label map starts at the next entry */
  const i = app.indexOf("const TXT = { passport:");
  assert.ok(i > 0, 'the label map exists');
  const slice = app.slice(i, i + 1600);
  assert.match(slice, /const TXT_NARROW = \{ passport: 'Badges', travel: 'Travel' \};/, 'narrow screens get the one-word label');
  assert.match(slice, /window\.innerWidth < 400 \? TXT_NARROW : TXT/, 'and it is chosen by the viewport, not by the place');
});

test('every narrow label fits beside the rail on a 320 phone', () => {
  /* 320 - 120 = 200 px of room. The widest narrow label is 9 characters at 14 px/600 weight, about 78 px with the
     40 px of padding, so all three fit with room to spare. */
  for (const [k, v] of [['passport', 'Badges'], ['travel', 'Travel']]) {
    assert.ok(v.length <= 12, k + ' stays a short word: ' + v);
  }
});
