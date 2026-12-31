/* The credits sentence ended with one word alone on its own line, on the first screen every player sees.

   Measured on the live build at three widths: 393 px is one line, 320 px ended "made of." alone, and 360 px ended with
   "of." alone - 14 px of text under a 318 px row. The fix is the browser's own orphan rule rather than a hand-placed break,
   so it holds for the returning card, the new-player card and any width between: text-wrap: pretty on the row.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');
const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');

test('the credits row asks for a balanced last line', () => {
  const i = css.indexOf('.lk-credits-row {');
  assert.ok(i > 0, 'the credits row rule exists');
  const rule = css.slice(i, css.indexOf('}', i) + 1);
  assert.match(rule, /text-wrap:\s*pretty/, 'the row opts into the browser\'s orphan handling');
  assert.match(rule, /margin:\s*2px 0 6px/, 'and the spacing it already had is untouched');
});

test('the sentence the rule applies to is still the one on the join card', () => {
  /* #1585 the hyphen became a colon: it was doing a colon's job, and on the first screen a player ever sees that reads as
     written-in-a-hurry. The property this pin guards - the row is still the sentence with its link, and the link-only row
     elsewhere is untouched - is unchanged. */
  const row = /<p class="lk-note lk-credits-row"><a href="\/credits">Art credits<\/a>: the models and art this world is made of\.<\/p>/.test(html);
  assert.ok(row, 'the join card still carries the sentence with its link');
  assert.ok((html.match(/class="lk-note lk-credits-row"/g) || []).length >= 2, 'the link-only row elsewhere is untouched by the property');
});
