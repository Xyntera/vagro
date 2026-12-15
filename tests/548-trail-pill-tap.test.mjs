/* The trail pill says "Capital Explorer 1 of 3 · next London" and its tap answered with the wrong instruction.

   Measured after a first stamp in Paris: the pill carries the trail line, sets dataset.trail='1' and clears dataset.next, and the
   click handler has no trail branch - so the tap fell through to the final else, "Walk up to the landmark to stamp it", which is
   about a landmark in the city the player is standing in, not about the next city the pill is naming. The next stop is another
   city, so the tap opens travel, the same action the 'next' branch already takes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const at = app.indexOf("fg.addEventListener('click', () => {");
assert.ok(at > 0, 'the pill click handler is where the test thinks it is');
const handler = app.slice(at, at + 1200);
assert.match(handler, /if \(fg\.dataset\.trail === '1'\) \{ const b = document\.getElementById\('btn-travel'\); if \(b\) b\.click\(\); else setPanel\('travel'\); return; \}/,
  'the trail pill opens travel');
assert.ok(handler.indexOf("dataset.trail === '1'") < handler.indexOf("pushToast('Walk up to the landmark to stamp it')"),
  'and it does so before the stamp fallback can answer for it');
/* the trail branch still marks the pill, which is what the handler keys on */
assert.match(app, /el\.dataset\.trail = '1';/, 'the trail branch still sets the flag the handler reads');
console.log('548 trail pill: its tap opens travel instead of answering with the stamp instruction');
