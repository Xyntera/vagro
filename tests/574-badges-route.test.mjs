/* #574 the badges tab told a browser player to verify a wallet first. The buttons do not work that way: a badge shows
   "Verify wallet" only once the rule is met, and "Locked" until then - so the honest order is earn, verify, claim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the header names the order the buttons actually use', () => {
  assert.match(html, /Earn one, then verify a wallet to claim it\./, 'the order is earn, verify, claim');
  assert.ok(!/Verify your wallet, earn the points, then claim/.test(html), 'the old order is gone');
});

test('the button states match that order', () => {
  assert.match(app, /else if \(!ok\) \{ btn\.textContent = 'Locked'; btn\.disabled = true; \}/, 'not earned is Locked');
  assert.match(app, /else if \(!state\.walletVerified\) \{ btn\.textContent = 'Verify wallet'/, 'earned without a wallet offers the wallet');
  assert.match(app, /btn\.textContent = 'Mint';/, 'earned with a wallet offers the mint');
});
