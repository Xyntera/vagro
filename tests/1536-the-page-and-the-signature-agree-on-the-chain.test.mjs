/* #1536 THE CHAIN THE PAGE SWITCHES THE WALLET TO IS THE CHAIN INSIDE THE SIGNATURE.

   The reader named this as the gap that matters most: tests/xlayer-chain-domain.test.mjs proves the configured id enters the
   server's EIP-712 domain, and nothing compared it with the id the page reads from the same profile. If those two ever disagree,
   the wallet is switched to one chain while the server signs for another, every claim reverts with a signature error that reads
   like a wallet problem, and the suite stays green.

   DRIVEN, per flag value, in a child process so each one loads the modules fresh - the value is read at load time, so a test that
   set process.env in-process would be reading the previous value and calling it a pass. The separator is recomputed here from the
   id the page would use, with the same domain fields, and compared with what the server builds.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const probe = `
  const cc = require('./chain-config.js');
  const ba = require('./badge-attest.js');
  const chain = cc.active();
  const contract = '0x' + '11'.repeat(20);
  const pad32 = v => { const b = Buffer.alloc(32); let x = BigInt(v); for (let i = 31; i >= 0 && x > 0n; i--) { b[i] = Number(x & 0xffn); x >>= 8n; } return b; };
  const addr32 = a => Buffer.concat([Buffer.alloc(12), Buffer.from(String(a).replace(/^0x/, ''), 'hex')]);
  const typeHash = ba.keccak256(Buffer.from('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'));
  const built = ba.keccak256(Buffer.concat([typeHash, ba.keccak256(Buffer.from('Vagro Badges')), ba.keccak256(Buffer.from('1')), pad32(chain.chainId), addr32(contract)]));
  const server = ba.domainSeparator(contract, 'Vagro Badges', chain.chainId);
  console.log(JSON.stringify({ id: chain.chainId, moduleId: ba.CHAIN_ID, same: built.toString('hex') === server.toString('hex') }));
`;

for (const value of ['elysium', 'xlayer', 'xlayer-test', '']) {
  test('the page and the signature agree on the chain: ' + (value || 'unset'), () => {
    const env = Object.assign({}, process.env, value ? { VAGRO_CHAIN: value } : {});
    if (!value) delete env.VAGRO_CHAIN;
    const out = execFileSync(process.execPath, ['-e', probe], { cwd: new URL('..', import.meta.url).pathname, env, encoding: 'utf8' }).trim();
    const r = JSON.parse(out);
    assert.equal(r.same, true, 'the domain built from the profile id is the domain the server signs with');
    assert.equal(r.moduleId, r.id, 'and the attestor module reads the same id the page does');
    if (value === 'xlayer') assert.equal(r.id, 196);
    if (value === 'xlayer-test') assert.equal(r.id, 1952);
    if (!value || value === 'elysium') assert.equal(r.id, 99901, 'unset is X Layer, which is today');
  });
}
