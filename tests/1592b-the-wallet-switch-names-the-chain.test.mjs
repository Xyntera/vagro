/* #1592b THE REFUSAL TELLS THE PLAYER WHICH CHAIN TO SWITCH TO.
   The wallet-switch catch read "Could not switch the wallet to Elysium." as a literal. On X Layer that instructs the player to
   switch to the wrong network, and it was the sixth player-facing Elysium that the #1072 sweep missed because the sweep looked for
   the word in copy it had already touched. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the wallet-switch refusal names the configured chain', () => {
  assert.match(app, /Could not switch the wallet to ' \+ CHAIN\.chainName/,
    'the refusal must read the chain from config, not name one in a literal');
});

test('and no player-facing string still names Elysium for it', () => {
  assert.ok(!/switch the wallet to Elysium/.test(app), 'a literal Elysium here sends a testnet player to the wrong network');
});
