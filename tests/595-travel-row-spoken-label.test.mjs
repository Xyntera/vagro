/* #595 a travel row's spoken label is a destination, not the row's text dump.

   The row button carried no aria-label, so the next-stop branch fell back to textContent and a screen reader read the name, the
   clock, the country, the landmark, the stage, "0 online" and "12,345 pts earned by everyone here" before reaching the suffix.
   The row now names itself from the parts a traveller chooses on - name, where it is, its landmark - and the next-stop branch
   appends to that label instead of to the text dump. The visible row is unchanged: the points column is still on screen.

   Fails on the pre-change file: no aria-label was set when the row was built, and the suffix was appended to textContent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

assert.ok(/b\.setAttribute\('aria-label', \[c\.name, where, lmName, \(state\._passport && state\._passport\[c\.id\]\) \? 'stamped' : ''\]\.filter\(Boolean\)\.join\('\. '\) \+ '\.'\);/.test(code),
  'the row names itself from name, where, landmark and whether it is stamped');
assert.ok(code.includes("const where = c.parent ? ('District of '"), 'where it is, computed once and used by the visible row too');
assert.ok(code.includes("const lmName = lm ? String(lm).replace("), 'the landmark, stripped of its parenthetical');

assert.ok(code.includes("bt.setAttribute('aria-label', ((al || (bt.textContent || '').trim()).replace(/\\.$/, '') + '. Next stop on your trail.').trim())"),
  'the next-stop branch appends to the label it now finds');
assert.ok(!code.includes("(al || bt.textContent || '').trim() + ' - next stop on your trail'"),
  'the text-dump fallback is gone');
/* #1585 SWEEP: the visible points column is still in the row, as a bare number shown only when non-zero; the six-word sentence
   it used to carry is gone. What this line protects - the column is visible and stays out of the spoken name - is unchanged. */
assert.ok(/\+ ' online' \+ \(\(c\.points \|\| 0\) > 0 \?/.test(code), 'the visible points column is untouched');

/* #597 the passport mark is visible in the row, so it is spoken too - and the points column is still not part of the name */
assert.ok(code.includes("(state._passport && state._passport[c.id]) ? 'stamped' : ''"), 'a stamped city says so when spoken');
const li = code.indexOf("b.setAttribute('aria-label', [c.name");
const label = code.slice(li, code.indexOf(';', li));
assert.ok(!/pts earned|online/.test(label), 'and the points column is not in the label');

console.log('a travel row names a destination when spoken: ok');
