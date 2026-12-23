/* #1462b The card was anchored inside the action lane, and the screenshot said it was fine.

   Shipped and deployed: `@media (max-width: 640px) { #next-thing { bottom: calc(146px + safe-area) } }`. 146 is the lane's
   HEIGHT. `#ride-bar` sits at bottom:84px with that height, so its top edge is 84 + 146 = 230 off the bottom, and a card whose
   bottom edge is at 146 occupies 146..216 - inside the lane by its own full height, over the Run/Jump buttons a player taps.
   The render that approved it was taken on the signed-out entry sheet, where the sign-in panel stands in for the lane: the
   picture was real and the surface was wrong.

   This test reads the stylesheet and the client source and does the arithmetic no browser is needed for. It resolves the phone
   rule the way the browser would with the lane at its fallback height, and fails if the card's anchor is not clear of the lane's
   top edge. It carries the shipped rule as a regression case, so it proves it would have caught the bug.

   WHAT THIS TEST CANNOT SEE: it does not know the lane's real height on a given phone (that is measured at runtime and written
   into --world-actions-height; 146 is what it measures at 390, 320 and 360), it does not prove the media query matches, and it
   cannot see the card's rendered height - only that the app publishes it. A frame at 390 with the lane on screen is the visual
   check, and this file is not it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bodyOf } from './support/read-source.mjs';

const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const GAP = 12; /* the lane's own breathing room, the number #taxi-status has always used */

function pxOf(text, name) {
  const m = text.match(new RegExp(name + ':\\s*(-?[\\d.]+)px'));
  return m ? parseFloat(m[1]) : null;
}

/* The lane's base rule: #ride-bar{top:auto;right:12px;bottom:84px;...} */
function laneBottom() {
  const rule = css.match(/#ride-bar\{[^}]*\}/);
  assert.ok(rule, 'the action lane has a base rule');
  const b = pxOf(rule[0], 'bottom');
  assert.ok(b !== null, 'the action lane states where it sits');
  return b;
}

/* The phone block that anchors the card. */
function phoneBlock() {
  const m = css.match(/@media \(max-width: 640px\) \{[^}]*#next-thing[^}]*\}[^}]*\}/);
  assert.ok(m, 'there is a phone rule that anchors the card');
  return m[0];
}

function cardBottomDecl(block) {
  const m = block.match(/#next-thing\s*\{[^}]*bottom:\s*([^;}]+)/);
  assert.ok(m, 'the phone rule states the card\'s bottom');
  return m[1].trim();
}

/* Resolve a bottom value the way the browser does on a phone: the lane height comes from the variable's fallback (the value it
   carries before the lane's ResizeObserver writes the measured height), the safe-area inset is 0, the card-height variable is 0
   unless the card is up. */
function resolve(value, { laneHeight, cardHeight = 0 } = {}) {
  let v = value
    .replace(/var\(--world-actions-height,\s*([\d.]+)px\)/g, (_, n) => (laneHeight === undefined ? n : String(laneHeight)) + 'px')
    .replace(/var\(--next-thing-height,\s*([\d.]+)px\)/g, (_, n) => (cardHeight || parseFloat(n)) + 'px')
    .replace(/env\([^)]*\)/g, '0px');
  const inner = v.trim().startsWith('calc(') ? v.trim().slice(5, -1) : v.trim();
  const terms = inner.match(/-?[\d.]+px/g) || [];
  assert.equal(inner.replace(/-?[\d.]+px/g, '').replace(/[+\s]/g, ''), '', 'every term is a px length: ' + value);
  assert.ok(terms.length > 0, 'the anchor resolves to a length: ' + value);
  return terms.reduce((a, t) => a + parseFloat(t), 0);
}

/* The lane's top edge, measured from the bottom of the viewport. */
function laneTop() {
  const block = phoneBlock();
  const laneHeight = pxOf('bottom:' + varFallback(block, '--world-actions-height'), 'bottom');
  assert.ok(laneHeight !== null, 'the lane height fallback is a px length');
  return laneBottom() + laneHeight;
}

function varFallback(block, name) {
  const m = block.match(new RegExp('var\\(' + name + ',\\s*([^)]+)\\)'));
  assert.ok(m, 'the phone rule leans on ' + name);
  return m[1].trim();
}

test('the card is anchored clear of the action lane, not inside it', () => {
  const bottom = resolve(cardBottomDecl(phoneBlock()));
  const top = laneTop();
  assert.ok(bottom >= top + GAP,
    'the card sits at ' + bottom + 'px but the lane reaches to ' + top + 'px; it must clear it by ' + GAP + 'px');
});

test('the anchor follows the lane\'s measured height instead of a fixed number', () => {
  const block = phoneBlock();
  const decl = cardBottomDecl(block);
  assert.match(decl, /var\(--world-actions-height/,
    'the card must ride on the height the lane publishes, so a wrapped lane or an open menu carries the card with it');
  /* and it really follows it: a taller lane moves the card up */
  const tall = resolve(decl, { laneHeight: 200 });
  const normal = resolve(decl);
  assert.ok(tall > normal, 'a taller lane lifts the card: ' + tall + ' vs ' + normal);
});

test('the shipped rule would have failed this test', () => {
  /* the exact declaration deployed in #881 */
  const shipped = 'calc(146px + env(safe-area-inset-bottom, 0px))';
  const bottom = resolve(shipped);
  assert.ok(bottom < laneTop() + GAP,
    'the regression case must land inside the lane: ' + bottom + ' vs lane top ' + laneTop());
});

test('the taxi status, which shares the anchor and has buttons, lifts by the card\'s measured height', () => {
  const block = phoneBlock();
  const m = block.match(/body:has\(#next-thing:not\(\[hidden\]\)\)\s*#taxi-status\s*\{[^}]*bottom:\s*([^;}]+)/);
  assert.ok(m, 'the taxi status is lifted while the card is up');
  const decl = m[1].trim();
  assert.match(decl, /var\(--next-thing-height/,
    'the lift is the card\'s measured height, not a constant that will be wrong on the next phone');
  const cardBottom = resolve(cardBottomDecl(block));
  const taxiBottom = resolve(decl);
  assert.ok(taxiBottom > cardBottom, 'the taxi status sits above the card: ' + taxiBottom + ' vs ' + cardBottom);
  const taller = resolve(decl, { cardHeight: 120 });
  assert.ok(taller > taxiBottom, 'a taller card lifts the taxi status further: ' + taller + ' vs ' + taxiBottom);
});

test('the app publishes the card\'s height and takes it back when the card closes', () => {
  const fn = bodyOf(app, 'function showNextThing(variant)');
  const hide = bodyOf(app, 'function hideNextThing()'); /* #1462r one way to put the card away: ✕, Go, or a panel opening */
  assert.ok(fn.length > 200, 'showNextThing is in the client source');
  assert.match(fn, /--next-thing-height/, 'the card publishes its height');
  assert.match(fn, /new ResizeObserver\(/, 'it publishes it the way the lane does, from a measurement');
  assert.match(hide, /removeProperty\('--next-thing-height'\)/, 'closing the card takes the property back');
});

test('the card clears the lane on a desktop viewport too', () => {
  /* #1462t THIS TEST WAS DELETED BY MY OWN REWRITE in #896 and the PR body of #897 described an update to it that matched nothing.
     Restored, with the fallback checked against a MEASURED lane rather than against the rule under test: 94px is what the lane
     measures at 768x1024, 1280x800 and 1440x900 (top 176 off the bottom, minus its own bottom:82px). */
  const desktopLane = css.match(/@media\(min-width:\s*641px\)\{#ride-bar\{bottom:(\d+)px/);
  assert.ok(desktopLane, 'the desktop lane states where it sits');
  const rule = css.match(/@media \(min-width: 641px\) \{ #next-thing \{[^}]*\}/);
  assert.ok(rule, 'there is a desktop rule that anchors the card');
  const decl = rule[0].match(/bottom:\s*([^;}]+)/)[1];
  assert.match(decl, /var\(--world-actions-height/, 'the desktop anchor rides on the lane height too');
  const DESKTOP_LANE_MEASURED = 94;
  const bottom = resolve(decl, { laneHeight: DESKTOP_LANE_MEASURED });
  const needed = parseFloat(desktopLane[1]) + DESKTOP_LANE_MEASURED + GAP;
  assert.ok(bottom >= needed, 'the desktop card sits at ' + bottom + 'px, but the lane reaches to ' + needed + 'px');
  const fallback = parseFloat(/var\(--world-actions-height,\s*(\d+)px\)/.exec(decl)[1]);
  assert.ok(fallback >= DESKTOP_LANE_MEASURED, 'the fallback is ' + fallback + 'px against a measured lane of ' + DESKTOP_LANE_MEASURED + 'px');
});
