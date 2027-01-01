/* A BUTTON THAT SAYS ZERO WHILE THE CARD ABOVE IT SAYS TWENTY-TWO THOUSAND.
   On the live /ember page the EMBER card showed 22,145.32 EMBER in token-side fees waiting and, directly under it, an enabled
   button reading "Claim 0 OKB for the creator": the label formatted only the OKB side, so one true number was presented as the
   whole answer.

   THIS EXTRACTS THE SHIPPED FUNCTION rather than restating it. claimLabel() is read out of public/ember/index.html and run here
   over the four cases, so the label and the disabled state are the page's own code and not a copy of it that can drift. The
   second half pins the fix for the panel that was never hidden: `hidden` was losing to a display:grid rule, so a fresh load
   showed the quote panel with dashes in every field. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bodyOf } from './support/read-source.mjs';

const page = await readFile(new URL('../public/ember/index.html', import.meta.url), 'utf8');
const fmt = (x, d = 4) => Number(x).toLocaleString(undefined, { maximumFractionDigits: d });
/* the function as the page ships it, not a copy: the body is lifted and given the page's own fmt */
const claimLabel = new Function('fmt', 'return function claimLabel(feesOkb, feesToken, sym) ' + bodyOf(page, 'function claimLabel('))(fmt);

test('both sides non-zero names both', () => {
  const r = claimLabel(9000000000000n, 22145320000000000000000n, 'EMBER');
  assert.equal(r.label, 'Claim 0.000009 OKB + 22,145.32 EMBER for the creator');
  assert.equal(r.disabled, false);
});

test('one side non-zero names only that side', () => {
  assert.equal(claimLabel(0n, 22145320000000000000000n, 'EMBER').label, 'Claim 22,145.32 EMBER for the creator');
  assert.equal(claimLabel(9000000000000n, 0n, 'EMBER').label, 'Claim 0.000009 OKB for the creator');
});

test('both zero is the only disabled case, and it says so', () => {
  const r = claimLabel(0n, 0n, 'EMBER');
  assert.equal(r.disabled, true);
  assert.match(r.label, /nothing to collect yet/);
});

test('the trade sheet starts hidden by a rule that can win', () => {
  assert.match(page, /\[hidden\] \{ display:none !important; \}/, 'the page states that hidden beats a layout rule');
  assert.match(page, /<div class="sheet" data-panel="\$\{l\.token\}" hidden>/, 'the sheet starts hidden by the attribute, which is the thing the rule makes win');
});

test('the claim button carries the pool it claims from', () => {
  /* the design pass dropped this attribute and the button called claim(undefined); the label tests could not see it because the
     label was right. Pressing it is what catches that, and this is the shape that keeps it attached. */
  assert.match(page, /<button class="claim" data-pool="\$\{l\.poolId\}" data-sym="\$\{sym\}"/, 'the claim button names its pool');
});
