/* A BUTTON THAT SAYS ZERO WHILE THE CARD ABOVE IT SAYS TWENTY-TWO THOUSAND.
   On the live /ember page the EMBER card showed 22,145.32 EMBER in token-side fees waiting and, directly under it, an enabled
   button reading "Claim 0 OKB for the creator". The label formatted only the OKB side, so it presented one true number as the
   whole answer - the same fault as a price impact shown without its fee.

   WHAT THIS PINS, in a standalone page with no bundler and no test harness: the label is built from BOTH fee sides, the
   disabled state comes from the both-sides-zero predicate rather than from one side, and the label names each side only when it
   is non-zero. The three-way behaviour itself is checked on the live page in a browser; this is the shape that keeps a future
   edit from quietly going back to one side. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../public/ember/index.html', import.meta.url), 'utf8');

test('the claim label names both fee sides', () => {
  assert.match(page, /const claimSides = claimNothing \? '0 OKB'/, 'there is one label built from the two sides');
  assert.match(page, /feesOkb !== 0n \? fmt\(Number\(feesOkb\) \/ 1e18, 6\) \+ ' OKB'/, 'the OKB side is named when it is non-zero');
  assert.match(page, /feesToken !== 0n \? fmt\(Number\(feesToken\) \/ 1e18, 2\) \+ ' ' \+ sym/, 'and the token side is named when it is non-zero');
  assert.match(page, /\.filter\(Boolean\)\.join\(' \+ '\)/, 'the two sides are joined, so both appear when both are non-zero');
});

test('the disabled state is both-sides-zero, not one side', () => {
  assert.match(page, /const claimNothing = feesOkb === 0n && feesToken === 0n;/, 'one predicate, both sides');
  assert.match(page, /\$\{claimNothing \? 'disabled' : ''\}/, 'and it is what disables the button');
  assert.match(page, /\$\{claimNothing \? ' - nothing to collect yet' : ''\}/, 'with the suffix kept for that case');
});

test('the old one-sided label is gone', () => {
  assert.ok(!/>Claim \$\{fmt\(Number\(feesOkb\) \/ 1e18, 6\)\} OKB for the creator/.test(page),
    'the label that formatted only feesOkb must not come back');
});
