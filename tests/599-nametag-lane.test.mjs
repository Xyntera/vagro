/* #599 a name tag the stylesheet keeps hidden must not reserve a screen lane.

   Two players meet at 1.5 m. Measured on the live build with two unmarked accounts: the other player's tag was display:none
   at 1.5 m and 1 m, and drew at 2, 3, 4, 6 and 8 m. Isolated on the page one change at a time - hiding the landmark chip
   changed nothing; not placing the local player's own tag made the other player's tag appear in the same frame. So the
   blocker was the local tag: #235 hides your own name on every device, but the label pass still placed it and still
   reserved its lane, and with the landmark chip holding the lanes above it there was no lane left, so the name was
   dropped rather than moved up.

   This runs placeNameTag itself against the geometry measured in that run rather than pinning its source: the local
   anchor at 243 px, the other player's at 250 px, the HUD lane and the landmark chip seeded exactly as updateLabels seeds
   them. Fails on the pre-change file: the local tag reserved its lane whether or not it was drawn, and the other player's
   tag came out display:none. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyAt } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const from = app.indexOf('function placeNameTag(');
assert.ok(from > 0, 'placeNameTag is in the bundle');
/* #1424y READ THE FUNCTION, NOT A WINDOW. This used to end at the next "\nfunction ", which is a guess about where the function
   ends - and the door commit added lines inside it, so the block came out ending early and the test failed with "Vector3 is not
   defined" while the function itself was fine. bodyAt brace-matches, so the body is the body however long it grows. */
const src = app.slice(from, app.indexOf('{', from)) + bodyAt(app, from, 'placeNameTag') + '\nreturn placeNameTag;';

const W = 360, H = 640;
const py = (ndcY) => (-ndcY * .5 + .5) * H;
const ndcFor = (pxY) => 1 - (2 * pxY) / H;

function harness() {
  const vec = () => ({
    x: 0, y: 0, z: 0,
    set(x, y, z) { this.x = 0; this.y = y; this.z = z; return this; },
    /* the harness camera: the world y handed in is the screen lane the tag is aimed at, so a case can name its own py */
    project() { this.x = 0; this.z = 0.5; return this; },
  });
  /* stackValue is a module-level function placeNameTag now calls, the same kind of dependency as `camera`: this test is about lanes,
   so it gets a stub that returns a constant - the stacking order has its own test (1424y-door-stacking). */
const fn = new Function('_v', '_v2', 'camera', 'stackValue', 'innerWidth', 'innerHeight', 'hudColumnRects', 'getComputedStyle', src);
  return (hidden) => fn(vec(), vec(), { position: { x: 0, y: 0, z: 0 } }, () => '1999000', W, H, () => [], (el) => ({ display: el.__cssHidden ? 'none' : (el.style.display || 'block') }));
}

/* a tag element as placeNameTag sees it: measured once, so the measure branch is skipped and the lane maths is the only
   thing under test. __cssHidden is the stylesheet winning over the inline display, which is what #235 does to your own name */
const tag = (text, hidden) => ({
  el: { style: { display: '', opacity: '', left: '', top: '' }, textContent: text, __cssHidden: hidden },
  width: 78, height: 27, _nameMeasure: text + '|' + W, screen: null,
});

/* updateLabels seeds the lane list with the HUD column and the landmark chip before any tag is placed; these are the rects
   read off the live page in the 1.5 m run */
const seed = () => [{ left: 0, right: 360, top: 0, bottom: 112 }, { left: 12, right: 247, top: 150, bottom: 184 }];

/* the case that was broken: your own name is hidden by the stylesheet, the other player stands 1.5 m away */
{
  const place = harness()(true);
  const occupied = seed();
  const mine = tag('You', true);
  const theirs = tag('MeetA', false);
  place(mine, 0, ndcFor(243), 0, occupied);
  place(theirs, 0, ndcFor(250), 0, occupied);
  assert.equal(theirs.el.style.display, 'block', 'the other player standing next to you keeps their name');
  assert.deepEqual(theirs.screen, { left: 141, right: 219, top: 223, bottom: 250 }, 'it takes the first lane, right under the landmark chip');
  assert.ok(theirs.screen.top > 184, 'and clears the landmark chip rather than moving it: the chip keeps its own rect');
  assert.ok(Number(theirs.el.style.opacity || 1) > 0, 'and it is drawn at full strength, not faded out');
}

/* the reservation is not simply deleted: a tag that IS drawn still holds its lane against another one */
{
  const place = harness()(false);
  const occupied = seed();
  const mine = tag('You', false);
  const theirs = tag('MeetA', false);
  place(mine, 0, ndcFor(243), 0, occupied);
  assert.equal(mine.el.style.display, 'block', 'a visible tag is still placed');
  place(theirs, 0, ndcFor(250), 0, occupied);
  assert.notEqual(theirs.el.style.display + theirs.el.style.top, 'block' + mine.el.style.top, 'two visible tags never overprint each other in one lane');
}

/* order: other players are placed before your own, so when the two collide yours is the one that yields */
{
  const labels = app.slice(app.indexOf('function updateLabels()'), app.indexOf('function updateLabels()') + 4000);
  const remotesAt = labels.indexOf('for(const[,R]of ordered){');
  const mineAt = labels.indexOf('if(player?.nameTag){const fpNow=');
  assert.ok(remotesAt > 0 && mineAt > 0, 'both are still placed in the label pass');
  assert.ok(remotesAt < mineAt, 'the other players are placed first, so your own tag yields the lane to theirs');
}

console.log('a hidden name tag reserves no lane: ok');
