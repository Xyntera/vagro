/* #1591 THE FLAG DECIDES THE ADDRESSES, NOT JUST THE CHAIN ID.
   The defect this pins: with VAGRO_CHAIN=xlayer-test the live server served chainId 1952 next to the MAINNET badges and season
   addresses, because an env address won unconditionally. The signature would be made for 1952 and the claim sent to an address
   with no code on that chain. The pin reads the rule out of server.js and runs it, rather than trusting the line as text. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const m = src.match(/const chainAddr = \(envVal, profVal\) =>([\s\S]*?);\n/);
assert.ok(m, 'chainAddr must be in server.js');

/* the arrow body as written, evaluated against a CHAIN the test supplies: this is the rule, not a copy of it */
function rule(chainKey) {
  const body = m[1].replace(/^[\s\S]*?=>/, '').trim();
  return new Function('CHAIN', 'envVal', 'profVal', 'return (' + body + ');');
}

const MAINNET_BADGES = '0x5dCEAee1aaA2Dd1C72aEC2681B0C0352462de994';
const TESTNET_BADGES = '0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752';

test('on a non-elysium chain the profile address wins over a stale env address', () => {
  const f = rule('xlayer-test');
  assert.equal(f({ key: 'xlayer-test' }, MAINNET_BADGES, TESTNET_BADGES), TESTNET_BADGES,
    'a mainnet env address must not be served on chain 1952');
});

test('on a non-elysium chain the profile is used even with no env value', () => {
  const f = rule('xlayer-test');
  assert.equal(f({ key: 'xlayer-test' }, '', TESTNET_BADGES), TESTNET_BADGES);
});

test('elysium keeps today behaviour byte for byte: env wins, unset means no contract', () => {
  const f = rule('elysium');
  assert.equal(f({ key: 'elysium' }, MAINNET_BADGES, TESTNET_BADGES), MAINNET_BADGES, 'elysium still reads the env value');
  assert.equal(f({ key: 'elysium' }, '', MAINNET_BADGES), '', 'elysium with no env value still means "no contract"');
});

test('the live shape is what this pins: chain id and contract address come from the same profile', () => {
  const cfg = fs.readFileSync(new URL('../chain-config.js', import.meta.url), 'utf8');
  const block = cfg.match(/'xlayer-test':\s*\{[\s\S]*?\n  \},/);
  assert.ok(block, 'xlayer-test profile must exist');
  assert.match(block[0], /chainId: 1952/);
  assert.ok(block[0].includes(TESTNET_BADGES), 'the testnet profile must carry the testnet badges address');
  assert.ok(!block[0].includes(MAINNET_BADGES), 'the testnet profile must not carry a mainnet address');
});
