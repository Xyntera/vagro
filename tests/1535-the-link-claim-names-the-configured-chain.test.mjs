/* #1535 THE SIGNED WALLET-LINK CLAIM NAMES THE CHAIN THE PAGE IS ON.

   Found by the second reader's sweep of the chain id: five executable places held a literal, and this was the one no boot check
   reaches, because it is inside the message a player signs rather than in a response. On X Layer it would have certified a sign-in
   that said "chain: X Layer (99901)" - false, signed, and invisible to a green suite.

   The server verifies the prefix, the `ts:` field and the signature over the exact message (server.js, the wallet-link handler), so
   the line is informational inside the claim. On the X Layer profile the text produced is byte-identical to the literal it replaced. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the link claim is built from the configured chain', () => {
  assert.match(app, /'\\nchain: ' \+ CHAIN\.chainName \+ ' \(' \+ CHAIN\.chainId \+ '\)'/, 'chain name and id come from the profile');
  assert.ok(!/chain: X Layer \(99901\)/.test(app), 'no literal chain claim survives in the client');
});

test('the server does not match that line, so the text can move', () => {
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(/message\.startsWith\('Vagro wallet link\\n'\)/.test(server), 'the prefix is the only shape the server checks');
  assert.ok(!/X Layer \(99901\)/.test(server), 'and the server does not know the old text either');
});

/* #1535 THE PROFILE'S OWN NAME IS THE ANSWER, NOT THE LITERAL THE MESSAGE USED TO CARRY. This case used to assert that the
   default profile - key `elysium`, chain id 99901 - was named 'X Layer', because the signed line it replaced said 'X Layer
   (99901)'. The config is right and the test was wrong: that profile is called Elysium and always was, and on it the composed
   claim reads 'Elysium (99901)'. Asserting the old literal here would have forced a rename of the profile to make a test pass,
   which is the wrong direction for a pin. What the claim must do is follow whichever profile is active, so this case checks each
   profile's name against its own id and leaves the naming to the config. */
test('each profile composes its own chain name and id, whatever they are', () => {
  const cfg = readFileSync(new URL('../chain-config.js', import.meta.url), 'utf8');
  const prof = (from, to) => cfg.slice(cfg.indexOf(from), to ? cfg.indexOf(to) : undefined);
  const ely = prof('elysium: {', 'xlayer: {');
  assert.match(ely, /chainId: 99901/, 'the default profile still says 99901');
  assert.match(ely, /chainName: 'Elysium'/, 'and it composes its own name, so the signed line reads Elysium (99901)');
  const xl = prof('xlayer: {', "'xlayer-test': {");
  assert.match(xl, /chainId: 196/, 'the X Layer profile says 196');
  assert.match(xl, /chainName: 'X Layer'/, 'and composes X Layer (196)');
});
