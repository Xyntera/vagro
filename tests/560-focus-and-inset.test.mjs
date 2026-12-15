/* #560 two small things the reviewer found: a superseded travel render left the armed focus set so the next open
   highlighted a place nobody asked for, and the arrival card's Close had no safe-area inset for the phone home indicator. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('renderTravel takes the armed focus and clears it before any await', () => {
  const i = app.indexOf('async function renderTravel() {');
  assert.ok(i > 0);
  const head = app.slice(i, i + 420);
  assert.match(head, /const focus = travelFocus; travelFocus = '';/, 'the focus is consumed at the top of the render');
  assert.ok(!/if \(travelFocus\) \{/.test(app), 'no branch still reads the module-level focus mid-render');
});

test('the arrival Close clears the home indicator', () => {
  assert.match(css, /#la-close \{[^}]*env\(safe-area-inset-bottom/, 'the Close button has the inset');
});
