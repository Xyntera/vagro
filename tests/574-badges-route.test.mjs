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

test('the button states match that order, in that order', () => {
  /* the order IS the claim: with the wallet branch first, an unearned badge would offer "Verify wallet" and every
     independent regex would still pass. So compare positions, not just presence. */
  const iLocked = app.indexOf("else if (!ok) { btn.textContent = 'Locked'");
  const iWallet = app.indexOf("else if (!state.walletVerified) { btn.textContent = 'Verify wallet'");
  const iMint = app.indexOf("btn.textContent = 'Mint';");
  assert.ok(iLocked > 0 && iWallet > 0 && iMint > 0, 'all three branches exist');
  assert.ok(iLocked < iWallet, 'not earned is decided before the wallet is offered');
  assert.ok(iWallet < iMint, 'the wallet is offered before the mint');
});
