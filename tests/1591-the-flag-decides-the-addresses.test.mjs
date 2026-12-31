/* #1591 THE FLAG DECIDES THE ADDRESSES, NOT JUST THE CHAIN ID.
   The defect this pins: with VAGRO_CHAIN=xlayer-test the live server served chainId 1952 next to the MAINNET badges and season
   addresses, because an env address won unconditionally. The signature would be made for 1952 and the claim sent to an address
   with no code on that chain.
   #1591b THE GUARD IS PINNED NOW, AND SO IS THE REPORT. The first version of this file read the arrow body out of server.js as
   text, so replacing the 40-hex test with `(envVal || '')` left it 4 pass 0 fail: a test that could not see the thing it claimed
   to pin. The rule moved into chain-config.js as an exported function, and this file calls it. A value that is not an address is
   refused AND reported, because a trailing newline pasted into BADGES_ADDRESS used to mean badges silently off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { resolveAddresses, PROFILES } = require('../chain-config.js');

const MAINNET_BADGES = '0x5dCEAee1aaA2Dd1C72aEC2681B0C0352462de994';
const TESTNET_BADGES = '0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752';
const testProfile = PROFILES['xlayer-test'];
const elysium = PROFILES.elysium;

test('on a non-elysium chain the profile address wins over a stale env address', () => {
  const r = resolveAddresses({ BADGES_ADDRESS: MAINNET_BADGES }, testProfile, 'xlayer-test');
  assert.equal(r.badges, TESTNET_BADGES, 'a mainnet env address must not be served on chain 1952');
  assert.deepEqual(r.rejected, [], 'a shaped address is not a refusal, it is just outranked');
});

test('on a non-elysium chain the profile is used even with no env value', () => {
  assert.equal(resolveAddresses({}, testProfile, 'xlayer-test').badges, TESTNET_BADGES);
});

test('elysium keeps today behaviour: a valid env value wins, unset means no contract', () => {
  assert.equal(resolveAddresses({ BADGES_ADDRESS: MAINNET_BADGES }, elysium, 'elysium').badges, MAINNET_BADGES);
  assert.equal(resolveAddresses({}, elysium, 'elysium').badges, '', 'unset on elysium still means "no contract"');
});

test('THE GUARD: a value that is not 40 hex characters is refused, not used', () => {
  /* the mutation this is written against: `(envVal || '')` instead of the shape test, which returns the junk verbatim. */
  const r = resolveAddresses({ BADGES_ADDRESS: '0xZZZ' }, elysium, 'elysium');
  assert.equal(r.badges, '', 'junk must not become the contract address');
  assert.deepEqual(r.rejected.map(x => x.name), ['BADGES_ADDRESS'], 'and it must be reported rather than swallowed');
});

test('THE OTHER HALF: a pasted newline works AND is reported, so a typo cannot switch badges off in silence', () => {
  /* the shape of the real incident: BADGES_ADDRESS pasted with a trailing newline on Heroku. It used to fail the shape test, become
     '', and take badgeAttestor with it - the app booted with badges off and said nothing. */
  const r = resolveAddresses({ BADGES_ADDRESS: MAINNET_BADGES + '\n' }, elysium, 'elysium');
  assert.equal(r.badges, MAINNET_BADGES, 'the value is usable once trimmed: the typo must not disable the contract');
  assert.deepEqual(r.trimmed.map(x => x.name), ['BADGES_ADDRESS'], 'and the typo is reported');
  assert.deepEqual(r.rejected, [], 'a trimmed value is not a refusal');
});

test('a refused value on another chain still reports, and the profile still wins', () => {
  const r = resolveAddresses({ SEASON_ADDRESS: 'not-an-address' }, testProfile, 'xlayer-test');
  assert.equal(r.season, testProfile.contracts.season);
  assert.deepEqual(r.rejected.map(x => x.name), ['SEASON_ADDRESS']);
});

test('the live shape: chain id and contract address come from the same profile', () => {
  assert.equal(testProfile.chainId, 1952);
  assert.equal(testProfile.contracts.badges, TESTNET_BADGES);
  assert.ok(!JSON.stringify(testProfile.contracts).includes(MAINNET_BADGES), 'the testnet profile must not carry a mainnet address');
});
