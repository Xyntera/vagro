/* The attestor's EIP-712 domain must be the chain the game is configured for.
   Nothing here restates a chain id: the expected value always comes from chain-config.js,
   so the test fails if either side drifts. Run it under both VAGRO_CHAIN values. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const attest = require('../badge-attest.js');
const chains = require('../chain-config.js');

const KEY = '11'.repeat(32);
const CONTRACT = '0x' + '22'.repeat(20);
const PLAYER = '0x' + '33'.repeat(20);
const DEADLINE = 1900000000;
const ACTIVE = chains.active();

test('the attestor is configured for the chain chain-config names', () => {
  assert.equal(attest.CHAIN_ID, ACTIVE.chainId);
});

for (const domain of ['Vagro Badges', 'Vagro Season']) {
  test(domain + ': the default attestor and the configured one are the same signer', () => {
    const byDefault = attest.makeAttestor(KEY, CONTRACT, domain).signClaim(PLAYER, 1, DEADLINE);
    const configured = attest.makeAttestor(KEY, CONTRACT, domain, ACTIVE.chainId).signClaim(PLAYER, 1, DEADLINE);
    assert.equal(byDefault, configured);
  });

  test(domain + ': a different chain id produces a different signature', () => {
    const here = attest.makeAttestor(KEY, CONTRACT, domain).signClaim(PLAYER, 1, DEADLINE);
    const others = chains.all().filter(c => c.chainId !== ACTIVE.chainId)
      .map(c => attest.makeAttestor(KEY, CONTRACT, domain, c.chainId).signClaim(PLAYER, 1, DEADLINE));
    assert.ok(others.length > 0);
    for (const sig of others) assert.notEqual(sig, here);
  });

  test(domain + ': the domain separator matches the configured chain id', () => {
    const a = attest.makeAttestor(KEY, CONTRACT, domain);
    assert.equal('0x' + Buffer.from(a.domainSeparator).toString('hex'),
                 '0x' + Buffer.from(attest.domainSeparator(CONTRACT, domain, ACTIVE.chainId)).toString('hex'));
  });
}
