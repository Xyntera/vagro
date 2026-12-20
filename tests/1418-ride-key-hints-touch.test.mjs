/* #1418 The ride list named a keyboard key on a phone.

   Measured on the live build at 390 px, as a first-timer sees it, every string with its tag, id and class: tapping Ride in
   the HUD opens the vehicle list, and five of its twelve rows read "Car (C)", "SUV (N)", "Roadster (V)", "Supercar (M)",
   "Boat (B)". On a touch device those parentheses name a key the player does not have, in the list they open when they want
   to move, and the standing rule for this UI is phone-first with minimal text.

   The hint is not wrong - it is the way the desktop player changes vehicle without opening the list - so it stays for a fine
   pointer and drops under (pointer: coarse). The span carries the class so the accessible name on a phone is "Car", not
   "Car (C)": display:none removes it from the name too.

   WHAT THIS TEST CANNOT SEE: it reads the markup and the stylesheet. It cannot prove the media query matches on a given
   phone (that is the browser's pointer capability, and a device with a mouse attached will keep the hint, correctly), and it
   does not check the rendered width of the row after the hint disappears - a row that was tight enough to wrap could now sit
   differently. The visual check for that is a frame at 390, not this file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');
const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');

const HINTS = [['Car', 'C'], ['SUV', 'N'], ['Roadster', 'V'], ['Supercar', 'M'], ['Boat', 'B']];

test('every vehicle key hint is wrapped, and none is left bare', () => {
  let wrapped = 0;
  for (const [name, key] of HINTS) {
    const bare = '>' + name + ' (' + key + ')</button>';
    const span = '>' + name + ' <span class="lk-key">(' + key + ')</span></button>';
    assert.equal(html.split(bare).length - 1, 0, name + ' still has a bare key hint');
    assert.equal(html.split(span).length - 1, 1, name + ' has exactly one wrapped hint');
    wrapped++;
  }
  assert.equal(wrapped, HINTS.length, 'the sweep found every hint it knows about');
});

test('the stylesheet drops the hint on a coarse pointer and keeps it elsewhere', () => {
  const at = css.indexOf('@media (pointer: coarse) { .lk-key { display: none; } }');
  assert.ok(at > 0, 'the coarse-pointer rule is there');
  /* it must not be inside another block: the first rule that hides .lk-key is the one at top level */
  const before = css.slice(0, at);
  const open = (before.match(/{/g) || []).length, close = (before.match(/}/g) || []).length;
  assert.equal(open, close, 'the rule sits at the top level, not nested inside another block');
  assert.equal(css.split('.lk-key').length - 1, 1, 'exactly one rule mentions the class, so nothing else hides it');
});

test('the new rule is before the first #41 marker', () => {
  /* the standing rule for this stylesheet: new rules go before the first #41 marker */
  const marker = css.indexOf('/* #41 ');
  const at = css.indexOf('.lk-key { display: none; }');
  assert.ok(marker > 0 && at > 0 && at < marker, 'the rule is above the #41 boundary');
});
