/* PUBLISH THE SOURCE OF THE DEPLOYED CONTRACTS SO A STRANGER CAN READ IT.

   Byte-identical rebuilds are proof for us; they are not proof for a judge, who wants to open an address and see the source
   that produced it. Sourcify supports X Layer mainnet (chain 196), so this submits each contract's standard-JSON input and
   compiler version and prints the verdict.

   Run:  node ops/chain/verify-sourcify.mjs [--chain 196]

   The EVM target is per contract on purpose. The passport went to mainnet at `paris` (861 bytes on chain), which is what this
   file asks for; the same contract on testnet is 845 at `prague`, from a scratch deploy that never pinned the target. Two
   chains, two builds, one source. */
import solc from 'solc';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const chainArg = process.argv.indexOf('--chain');
const CHAIN = chainArg > 0 ? process.argv[chainArg + 1] : '196';

const TARGETS = [
  ['ExplorerPassport', '0xbD547b406a915f4dB66D390D84B41250181982BE', 'paris'],
  ['ExplorerPassportNFT', '0x01B752b00f2Aa81c1C3B23c198b06a511Afbb686', 'paris'],
  ['VagroBadges', '0xe6968D98878885f3A12f21F0b28f20EA10b5AF1d', 'paris'],
  ['VagroSeason', '0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2', 'paris'],
  ['VagroPQClaims', '0x62d1aDA02FE856FbA2f18cC9c5C200eA35E0f556', 'paris'],
];
const VERSION = 'v' + solc.version().split('+')[0] + '+commit.' + solc.version().split('commit.')[1].split('.')[0];

for (const [name, address, evmVersion] of TARGETS) {
  const src = fs.readFileSync(path.join(ROOT, 'contracts', name + '.sol'), 'utf8');
  const stdJsonInput = {
    language: 'Solidity',
    sources: { [name + '.sol']: { content: src } },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion, outputSelection: { '*': { '*': ['evm.deployedBytecode.object'] } } },
  };
  const res = await fetch('https://sourcify.dev/server/v2/verify/' + CHAIN + '/' + address, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ stdJsonInput, compilerVersion: VERSION, contractIdentifier: name + '.sol:' + name }),
  });
  const job = await res.json();
  if (!job.verificationId) { console.log(name, address, 'submit failed', res.status, JSON.stringify(job).slice(0, 200)); continue; }
  let verdict = null;
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await (await fetch('https://sourcify.dev/server/v2/verify/' + job.verificationId)).json();
    if (s.isJobCompleted) { verdict = s; break; }
  }
  if (!verdict) { console.log(name, address, 'still pending'); continue; }
  const c = verdict.contract || {};
  console.log(name, address, 'evm=' + evmVersion, verdict.error ? 'FAILED ' + verdict.error.customCode + ': ' + String(verdict.error.message || '').slice(0, 120) : 'match=' + c.match + ' creation=' + c.creationMatch + ' runtime=' + c.runtimeMatch + ' matchId=' + c.matchId);
}
