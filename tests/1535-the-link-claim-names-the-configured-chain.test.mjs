/* #1535 THE SIGNED WALLET-LINK CLAIM NAMES THE CHAIN THE PAGE IS ON.

   Found by the second reader's sweep of the chain id: five executable places held a literal, and this was the one no boot check
   reaches, because it is inside the message a player signs rather than in a response. On X Layer it would have certified a sign-in
   that said "chain: Elysium (99901)" - false, signed, and invisible to a green suite.

   The server verifies the prefix, the `ts:` field and the signature over the exact message (server.js, the wallet-link handler), so
   the line is informational inside the claim. On the Elysium profile the text produced is byte-identical to the literal it replaced. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the link claim is built from the configured chain', () => {
  assert.match(app, /'\\nchain: ' \+ CHAIN\.chainName \+ ' \(' \+ CHAIN\.chainId \+ '\)'/, 'chain name and id come from the profile');
  assert.ok(!/chain: Elysium \(99901\)/.test(app), 'no literal chain claim survives in the client');
});

test('the server does not match that line, so the text can move', () => {
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(/message\.startsWith\('Vagro wallet link\\n'\)/.test(server), 'the prefix is the only shape the server checks');
  assert.ok(!/Elysium \(99901\)/.test(server), 'and the server does not know the old text either');
});

test('on the Elysium profile the claim is what it always was', () => {
  const cfg = readFileSync(new URL('../chain-config.js', import.meta.url), 'utf8');
  const ely = cfg.slice(cfg.indexOf('elysium'), cfg.indexOf('xlayer'));
  assert.match(ely, /chainId: 99901/, 'the profile that is the default still says 99901');
  assert.match(ely, /chainName: 'Elysium'/, 'and Elysium, so the composed line is identical');
});
