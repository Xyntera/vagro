/* #1424y a refused tap on Play must say what is missing.

   Measured on the live site with a throttled phone profile: the join card pre-fills a name but leaves the 18+ box unticked, and Play
   is disabled until it is ticked - so a player who does not notice the box taps a dead control and gets nothing. No shake, no message,
   no focus change. A rig doing exactly that waited ninety seconds for a stage that was never going to change, and a player would simply
   decide the game is broken.

   The fix is feedback, not a default: the consent box is never pre-ticked, because consent has to be explicit. The button is disabled
   only while a join is in flight, and a tap with something missing names the thing and points at it.

   This pins the predicate behaviourally - it is a pure function - and the wiring by shape: the handler asks the predicate and the button
   is no longer disabled by the card's contents. Fails on 06fdbe38, where there is no predicate and the button's disabled state is the
   contents. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';
import { bodyAt } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const at = app.indexOf('function joinBlocker(');
assert.ok(at > 0, 'joinBlocker is in the bundle - one predicate decides what is missing');
const src = app.slice(at, app.indexOf('{', at)) + bodyAt(app, at, 'joinBlocker') + '\nreturn joinBlocker;';
const joinBlocker = new Function(src)();

/* the consent box comes first: it is the one that must never be assumed */
assert.equal(joinBlocker(false, 'Explorer9638'), 'adult', 'an unticked box is the blocker even with a name filled');
assert.equal(joinBlocker(false, ''), 'adult', 'and it is named first when both are missing');
assert.equal(joinBlocker(true, '   '), 'name', 'a blank name is the blocker once the box is ticked');
assert.equal(joinBlocker(true, ''), 'name', 'including an empty one');
assert.equal(joinBlocker(true, 'Explorer9638'), null, 'and a complete card has no blocker, so the tap joins');

/* the wiring: the handler asks the predicate, and the button is disabled only while a join is in flight */
assert.match(app, /const blocker = joinBlocker\(\$\('ob-adult'\)\.checked, \$\('ob-name'\)\.value\); if \(blocker\) \{ pointAtBlocker\(blocker\); return; \}/,
  'the tap asks what is missing and points at it instead of returning silently');
assert.match(app, /const refreshJoinBtn = \(\) => \{ \$\('ob-join'\)\.disabled = joining; \}/,
  'the button is disabled only while joining - the card contents no longer disable it');
assert.ok(!/disabled = joining \|\| !\(\$\('ob-adult'\)/.test(app), 'and the old contents-based disable is gone');
assert.match(app, /pushToast\(what === 'adult' \? 'Tick the box to play' : 'Give your explorer a name'/, 'the refusal names the thing in the game\'s own toast');
/* #1700 THE MUTATION THIS PIN MISSED: putting a `return;` at the top of pointAtBlocker leaves the quoted line in the file and the tap
   says nothing at all. The property is that the toast is reachable - nothing in that function returns before it. */
{
  const pb = bodyOf(app, 'const pointAtBlocker = (what) => {');
  const toastAt = pb.indexOf('pushToast(');
  const firstReturn = pb.indexOf('return');
  assert.ok(toastAt > 0, 'pointAtBlocker still says something');
  assert.ok(firstReturn === -1 || firstReturn > toastAt, 'and nothing in it returns before the toast: the words are reachable');
}
assert.match(css, /\.lk-need \{/, 'and the control it names pulses, so the eye can find it');

/* #1424y and the box it names must not already look ticked: measured on the live card, the platform's unchecked box renders as a solid
   pale square, so the toast said "tick the box" while the box looked ticked. Both states are drawn by the stylesheet now. */
assert.match(css, /\.lk-check input\[type="checkbox"\] \{[^}]*appearance: none/, 'the box draws its own unchecked state instead of the platform default');
assert.match(css, /\.lk-check input\[type="checkbox"\] \{[^}]*border: 2px solid #8a8f98 !important/, 'which is a hollow box with a visible border, at the weight the panel field rule needs to be beaten');
assert.match(css, /\.lk-check input\[type="checkbox"\]:checked \{[^}]*background: #ff7a1f !important/, 'and the checked state is filled');
assert.match(css, /\.lk-check input\[type="checkbox"\]:checked::after \{[^}]*content: '\\2713'/, 'with a tick glyph, so the two states cannot be confused at 390px');

console.log('play says what is missing: the box first, then the name, and the tap points at it');
