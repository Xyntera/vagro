/* DEPLOY THE FOUR VAGRO CONTRACTS WITH THE COMPILER SETTINGS WRITTEN DOWN, AND PRINT WHAT THE CHAIN ACTUALLY HOLDS.

   Why this exists (#1595): the four contracts deployed to X Layer testnet on 31 Dec came out in two different shapes. Three were
   built with solc 0.8.30 at evmVersion `paris`; the passport was built by a scratch script that never set evmVersion, so it took
   the compiler default (`prague`). Same source, 16 bytes apart, and nobody noticed until a size comparison printed 845 next to
   861 and it read as a mystery. A deploy that does not pin its target cannot be compared with anything later.

   So the settings are constants here, the record prints them next to the byte counts, and `--verify` reads the chain and compares
   against the same pinned build. A size difference then reads as a target difference on sight.

   Needs solc@0.8.30 and ethers@6 installed somewhere node can resolve. Usage:
     node ops/chain/deploy-contracts.mjs --rpc <url> --chain <id> --key-file <path> [--write <json>]
     node ops/chain/deploy-contracts.mjs --verify --rpc <url> --chain <id> --addresses <json>
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';
import { JsonRpcProvider, Wallet, ContractFactory } from 'ethers';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const SOLC = '0.8.30';
const EVM_VERSION = 'paris'; /* pinned: the passport drifted to the compiler default and could not be compared */
const OPTIMIZER = { enabled: true, runs: 200 };

/* constructor arguments, from contracts/DEPLOY.md. An empty list is a contract with no constructor args. */
const CONTRACTS = {
  ExplorerPassport: { args: () => [] },
  ExplorerPassportNFT: { args: (o) => [o.nftBaseURI] },
  VagroBadges: { args: (o) => [o.owner, o.attestor, o.badgeBaseURI] },
  VagroSeason: { args: (o) => [o.owner, o.attestor] },
};

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const flag = (name) => process.argv.includes('--' + name);

function compile(name) {
  const src = fs.readFileSync(path.join(ROOT, 'contracts', name + '.sol'), 'utf8');
  const out = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'V.sol': { content: src } },
    settings: { optimizer: OPTIMIZER, evmVersion: EVM_VERSION, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } },
  })));
  const c = out.contracts['V.sol'][name];
  return { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object, deployed: '0x' + c.evm.deployedBytecode.object };
}

function record(name, address, tx, local, onchain) {
  const localBytes = (local.length - 2) / 2, chainBytes = (onchain.length - 2) / 2;
  const identical = onchain.toLowerCase() === local.toLowerCase();
  console.log([name.padEnd(20), address, (tx || '-').slice(0, 18), 'evm=' + EVM_VERSION, 'local=' + localBytes, 'chain=' + chainBytes, identical ? 'IDENTICAL' : 'DIFFERENT'].join('  '));
  return { name, address, tx: tx || null, evmVersion: EVM_VERSION, solc: SOLC, localBytes, chainBytes, identical };
}

const rpc = arg('rpc'), chainId = Number(arg('chain', '0'));
if (!rpc || !chainId) { console.error('need --rpc and --chain'); process.exit(2); }
const provider = new JsonRpcProvider(rpc, chainId, { staticNetwork: true });

if (flag('verify')) {
  const addrs = JSON.parse(fs.readFileSync(arg('addresses'), 'utf8'));
  const rows = [];
  for (const name of Object.keys(CONTRACTS)) {
    const address = addrs[name] && addrs[name].address;
    if (!address) { console.log(name.padEnd(20), 'no address recorded for this chain'); continue; }
    rows.push(record(name, address, addrs[name].tx, compile(name).deployed, await provider.getCode(address)));
  }
  process.exit(rows.every(r => r.identical) ? 0 : 1);
}

const keyFile = arg('key-file');
if (!keyFile) { console.error('need --key-file'); process.exit(2); }
const key = fs.readFileSync(keyFile, 'utf8').trim();
const wallet = new Wallet(key.startsWith('0x') ? key : '0x' + key, provider);
const opts = {
  owner: arg('owner', wallet.address), attestor: arg('attestor'),
  nftBaseURI: arg('nft-base-uri', 'https://www.vagro.xyz/api/passport-nft/'),
  badgeBaseURI: arg('badge-base-uri', 'https://www.vagro.xyz/api/badge/'),
};
const out = {};
for (const [name, spec] of Object.entries(CONTRACTS)) {
  const c = compile(name);
  const nonce = await provider.getTransactionCount(wallet.address, 'pending');
  const f = new ContractFactory(c.abi, c.bytecode, wallet);
  const ct = await f.deploy(...spec.args(opts), { nonce });
  const tx = ct.deploymentTransaction();
  await ct.waitForDeployment();
  const address = await ct.getAddress();
  out[name] = record(name, address, tx.hash, c.deployed, await provider.getCode(address));
  if (arg('write')) fs.writeFileSync(arg('write'), JSON.stringify(out, null, 2));
}
