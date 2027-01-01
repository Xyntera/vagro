/* MAKE A POST-QUANTUM CLAIM ON THE DEPLOYED CONTRACT, OR SHOW WHY IT REFUSES ONE.

   Run:  npm i @noble/post-quantum@0.6.1 ethers@6 && node ops/chain/pq-claim.mjs --address <VagroPQClaims> --key-file <json>

   The key file is {pk, sk} in hex and stays outside the repo: the secret key is the whole authorisation. The script
   signs the contract's own digest, refuses a tampered signature first (a static call, no gas), then sends the claim
   and reads the result back. It prints the digest, the public-key hash and the transaction hash so the claim can be
   checked against the chain instead of taken on trust. */
import fs from 'node:fs';
import { JsonRpcProvider, Wallet, Contract, AbiCoder, keccak256 } from 'ethers';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { str } from '../../safe-read.js'; /* the guarded error reader the whole tree uses - reading e.message directly fails tests/1424zh */

const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
const address = arg('address');
const keyFile = arg('key-file');
const rpc = arg('rpc') || 'https://rpc.xlayer.tech';
const chain = Number(arg('chain') || 196);
const badgeId = Number(arg('badge') || 1);
if (!address || !keyFile) { console.log('usage: --address <contract> --key-file <json> [--rpc url] [--chain 196] [--badge 1]'); process.exit(1); }

const provider = new JsonRpcProvider(rpc, chain, { staticNetwork: true });
const wallet = new Wallet(process.env.PQ_CLAIM_SIGNER || process.argv.find((a) => a.startsWith('0x') && a.length === 66), provider);
const { pk, sk } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const publicKey = Buffer.from(pk, 'hex'), secretKey = Buffer.from(sk, 'hex');
const abi = AbiCoder.defaultAbiCoder();
const contract = new Contract(address, [
  'function digest(address claimant, uint256 badgeId, bytes32 publicKeyHash) view returns (bytes32)',
  'function claim(bytes publicKey, bytes signature, uint256 badgeId) returns (bytes32)',
  'function hasClaimed(address who, uint256 badgeId) view returns (bool)',
  'function claimCount() view returns (uint256)',
], wallet);

const pkHash = keccak256(publicKey);
const digest = await contract.digest(wallet.address, badgeId, pkHash);
const signature = ml_dsa65.sign(Buffer.from(digest.slice(2), 'hex'), secretKey);
console.log('claimant', wallet.address, 'contract', address, 'badge', badgeId);
console.log('publicKeyHash', pkHash);
console.log('digest', digest);

const tampered = Buffer.from(signature); tampered[100] ^= 1;
try { await contract.claim.staticCall(publicKey, tampered, badgeId); console.log('tampered signature: ACCEPTED (wrong)'); }
catch (e) { console.log('tampered signature: refused -', str(e).slice(0, 100)); }

const tx = await contract.claim(publicKey, signature, badgeId, { gasLimit: 6000000 });
const rc = await tx.wait();
console.log('claim tx', tx.hash, 'block', rc.blockNumber, 'status', rc.status, 'gasUsed', rc.gasUsed.toString());
console.log('hasClaimed', await contract.hasClaimed(wallet.address, badgeId), 'claimCount', (await contract.claimCount()).toString());
