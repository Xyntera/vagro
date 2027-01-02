/* #1665 THE DOC AND THE CONFIG NAME THE SAME ADDRESSES.

   MAINNET.md is the one page that says what is live on chain 196. It rots the moment a contract is redeployed and the doc is not
   touched, so the game's own config is the thing it is held to: every address chain-config.js names for chain 196 must appear in
   the doc. This is the half of ops/chain/mainnet-doc-check.mjs that needs no network, so CI runs it on every change; the other half
   (every row has code on chain 196) is the script's own job and needs the RPC.

   A scan that finds nothing is a failure here, not a pass: if the profile is restructured, this test says so instead of comparing
   an empty set and printing green. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../MAINNET.md', import.meta.url), 'utf8');
const cfg = readFileSync(new URL('../chain-config.js', import.meta.url), 'utf8');

const rows = [...doc.matchAll(/^\| ([^|]+?) \| `(0x[0-9a-fA-F]{40})` \| ([A-Z][A-Z ]*?) \|/gm)].map((m) => ({ name: m[1].trim(), address: m[2], state: m[3].trim() }));
const inDoc = new Set(rows.map((r) => r.address.toLowerCase()));

test('the doc lists contracts, and every one of them has a state', () => {
  assert.ok(rows.length >= 20, 'the doc lists at least twenty addresses, got ' + rows.length);
  const states = new Set(rows.map((r) => r.state));
  for (const s of states) assert.ok(['LIVE', 'SUPERSEDED', 'TEST ARTEFACT'].includes(s), 'unknown state: ' + s);
  assert.ok(states.has('SUPERSEDED'), 'and it names what must not be pointed at');
});

test('every chain-196 address in the config is in the doc', () => {
  const profile = cfg.slice(cfg.indexOf('chainId: 196'), cfg.indexOf("'xlayer-test': {"));
  const at = profile.indexOf('contracts: {');
  const block = profile.slice(at, profile.indexOf('},', at));
  const addrs = [...block.matchAll(/0x[0-9a-fA-F]{40}/g)].map((m) => m[0]);
  assert.ok(addrs.length >= 3, 'the chain-196 contracts block was found (found ' + addrs.length + '): the profile has been restructured');
  const missing = addrs.filter((a) => !inDoc.has(a.toLowerCase()));
  assert.deepEqual(missing, [], 'MAINNET.md does not list: ' + missing.join(', '));
});

test('the coin the config carries is in the doc', () => {
  const token = (cfg.match(/const TOKEN_ADDRESS = '(0x[0-9a-fA-F]{40})'/) || [])[1];
  assert.ok(token, 'the config has a TOKEN_ADDRESS');
  assert.ok(inDoc.has(token.toLowerCase()), 'and MAINNET.md lists it: ' + token);
});
