/* DOES X LAYER MAINNET ACTUALLY VERIFY POST-QUANTUM SIGNATURES? THIS ASKS THE CHAIN.

   Run:  npm i @noble/post-quantum@0.6.1 && node ops/chain/pq-precompile-probe.mjs

   It calls the ML-DSA-65 precompile at 0x786C617965720000000000000000000000000100 on chain 196 with three inputs:
   a valid signature, the same signature with one byte flipped, and the same message with one byte flipped. The
   expected answers are 0x...01, 0x...00, 0x...00. The key comes from a fixed seed, so every run sends the same
   calldata and the same hashes; nothing about this proof depends on this machine.

   Why it is a script and not a claim in a README: the X Layer SDK README still says both precompiles are testnet-only,
   while the chain answers on mainnet. One of those is wrong, and this is the cheaper one to check. */
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { createHash } from 'node:crypto';
const RPC = 'https://rpc.xlayer.tech';
const ML = '0x786c617965720000000000000000000000000100';
const seed = new Uint8Array(32).fill(7);
const kp = ml_dsa65.keygen(seed);
const msg = new TextEncoder().encode('VAGRO post-quantum probe 2027-01-01');
const sig = ml_dsa65.sign(msg, kp.secretKey);
const payload = Buffer.concat([Buffer.from(kp.publicKey), Buffer.from(sig), Buffer.from(msg)]);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const call = async (data) => (await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: ML, data: '0x' + data.toString('hex'), gas: '0x1c9c380' }, 'latest'] }) })).json());
const head = (await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }) })).json()).result;
console.log('chain=196 head=' + parseInt(head, 16) + ' to=' + ML);
console.log('pk_sha256=' + sha(Buffer.from(kp.publicKey)) + ' sig_sha256=' + sha(Buffer.from(sig)));
console.log('calldata_bytes=' + payload.length + ' calldata_sha256=' + sha(payload));
console.log('valid   -> ' + JSON.stringify(await call(payload)));
const b1 = Buffer.from(payload); b1[1952 + 100] ^= 1;
console.log('sigflip -> ' + JSON.stringify(await call(b1)));
const b2 = Buffer.from(payload); b2[b2.length - 1] ^= 1;
console.log('msgflip -> ' + JSON.stringify(await call(b2)));
