/* AN ADDRESS IN A PROFILE IS ONLY MEANINGFUL WITH ITS CHAIN.
   The retired Elysium profile carried season = 0x569e75cb9238dA74Ecc87A1152237C4730b132EF. On X Layer that address holds
   EmberLocker - somebody else's contract, with code and no name() or symbol(). The profile is retired; this pins the check that
   stops the next one, and the two rules it has to keep apart: a stranger at one of our literals is a failure, a literal shared
   with another chain under a different role is a warning (it is true here, because the same deployer used the same nonces).

   The rule is tested as a function over fixtures - the network half is the CI step that reads eth_getCode. A pin that needed
   chain 196 to answer would be a pin that goes red when the RPC is slow, which is not the property. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collisions } from '../ops/chain/address-collision-check.mjs';

const A = (n) => '0x' + String(n).repeat(40).slice(0, 40);
const profiles = {
  xlayer: { contracts: { passport: A('1'), season: A('2') } },
  other: { contracts: { season: A('3'), passport: A('1'), badges: A('4') } },
};

test('a stranger at one of our literals is a failure', () => {
  const codeOn = { [A('1')]: true, [A('2')]: true, [A('3')]: true };
  const out = collisions(profiles, codeOn);
  const fails = out.filter((f) => f.level === 'fail');
  assert.equal(fails.length, 1, 'one failure: ' + JSON.stringify(out));
  assert.match(fails[0].why, /not one of ours/);
});

test('a literal shared across chains under another role is a warning, not a failure', () => {
  const codeOn = { [A('1')]: true, [A('2')]: true, [A('3')]: false };
  const out = collisions(profiles, codeOn);
  assert.equal(out.filter((f) => f.level === 'fail').length, 0);
  assert.equal(out.filter((f) => f.level === 'warn').length, 0, 'passport at the same role on both chains is not even a warning');
  const shared = collisions({ xlayer: { contracts: { season: A('2') } }, other: { contracts: { passportNft: A('2') } } }, { [A('2')]: true });
  assert.equal(shared.length, 1);
  assert.equal(shared[0].level, 'warn', 'shared under a different role: ' + JSON.stringify(shared));
});

test('an address with no code on 196 is only about another chain', () => {
  const out = collisions(profiles, { [A('1')]: true, [A('2')]: true, [A('3')]: false, [A('4')]: false });
  assert.equal(out.length, 0, JSON.stringify(out));
});

test('the active profile must name addresses that hold code', () => {
  const out = collisions(profiles, { [A('2')]: true });
  const fails = out.filter((f) => f.level === 'fail');
  assert.ok(fails.some((f) => /holds no code there/.test(f.why)), 'a dead address in the live profile fails: ' + JSON.stringify(out));
});

test('the retired profile is gone from the config, and the file says why an address needs its chain', async () => {
  const { PROFILES } = await import('../chain-config.js').then((m) => m.default || m);
  assert.equal(PROFILES.elysium, undefined, 'the Elysium profile is retired, not commented out');
  assert.ok(!JSON.stringify(PROFILES).includes('0x569e75cb'), 'and its season address is carried nowhere');
  const cfg = await readFile(new URL('../chain-config.js', import.meta.url), 'utf8');
  assert.match(cfg, /The same deployer used the same\s*\n?\s*nonces on each chain|same deployer used the same/i, 'the file says in plain words why the literals repeat');
  const wf = await readFile(new URL('../.github/workflows/suite.yml', import.meta.url), 'utf8');
  assert.match(wf, /node ops\/chain\/address-collision-check\.mjs/, 'and the check runs in CI, against the chain');
});
