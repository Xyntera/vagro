#!/usr/bin/env node
/* #1665 THE DOC IS HELD TO THE CHAIN, AND THE SURFACES TO THE DOC.

   MAINNET.md exists so nobody has to reconstruct chain 196 from PR bodies. A document like that rots in one direction: an address
   gets redeployed, the doc keeps the old one, and the next person copies a dead address into a page. So this checks three things
   against the live chain and the repo:

   1. every address in the doc has code on chain 196 (a LIVE row with no code is a dead address presented as live),
   2. every address the game's own config names for chain 196 appears in the doc,
   3. every address in the served pages appears in the doc.

   The testnet profile (chain 1952) is deliberately out of scope: those addresses are real on 1952 and have no business in a
   mainnet document. usage: node ops/chain/mainnet-doc-check.mjs [--rpc <url>] */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RPC = process.argv.includes('--rpc') ? process.argv[process.argv.indexOf('--rpc') + 1] : (process.env.XLAYER_RPC || 'https://rpc.xlayer.tech');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
let id = 1;
const rpc = async (method, params) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }) }).then((x) => x.json());
      if (r && r.result !== undefined) return r.result;
      if (r && r.error) throw new Error(JSON.stringify(r.error).slice(0, 120));
    } catch (e) { await new Promise((r2) => setTimeout(r2, 200)); }
  }
  throw new Error(method + ' failed');
};

const doc = readFileSync(path.join(ROOT, 'MAINNET.md'), 'utf8');
const rows = [...doc.matchAll(/^\| ([^|]+?) \| `(0x[0-9a-fA-F]{40})` \| ([A-Z][A-Z ]*?) \|/gm)]
  .map((m) => ({ name: m[1].trim(), address: m[2], state: m[3].trim() }));
const inDoc = new Set(rows.map((r) => r.address.toLowerCase()));

/* 2. what the game's config names for chain 196 */
const cfg = readFileSync(path.join(ROOT, 'chain-config.js'), 'utf8');
/* the mainnet profile's `contracts` object, found by the chain id rather than by a key name that has already been renamed once:
   slice from the 196 profile to the testnet profile, then take the contracts object inside it */
const mainnetProfile = cfg.slice(cfg.indexOf('chainId: 196'), cfg.indexOf("'xlayer-test': {"));
const contractsAt = mainnetProfile.indexOf('contracts: {');
const contractsBlock = mainnetProfile.slice(contractsAt, mainnetProfile.indexOf('},', contractsAt));
const configAddrs = [...contractsBlock.matchAll(/0x[0-9a-fA-F]{40}/g)].map((m) => m[0]);
/* A SCAN THAT FINDS NOTHING IS NOT A PASS. If the profile is renamed or restructured, this must say so instead of comparing an
   empty set and printing success - which is the fault this whole build has been chasing. */
if (configAddrs.length < 3) {
  console.error('mainnet-doc-check: the chain-196 contracts block was not found in chain-config.js (found ' + configAddrs.length + ' addresses); the profile has been restructured and this check would measure nothing');
  process.exit(1);
}
const tokenAddr = (cfg.match(/const TOKEN_ADDRESS = '(0x[0-9a-fA-F]{40})'/) || [])[1];
if (tokenAddr) configAddrs.push(tokenAddr);

/* 3. what the pages carry - EVERY page, at any depth. The first version of this read the top level of public/ only, so
   public/ember/index.html and public/docs-site/index.html were never scanned while the check printed "every address the pages
   carry is in the doc". All eight of theirs happened to be in the doc, which is the state a guard must never be in: right by luck
   and unable to say so. It walks the tree now and prints what it scanned. */
export function scanPages(root = path.join(ROOT, 'public')) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'dist' || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full, depth + 1); continue; }
      if (!/\.(js|html)$/.test(e.name)) continue;
      const src = readFileSync(full, 'utf8');
      for (const m of src.matchAll(/0x[0-9a-fA-F]{40}/g)) out.push({ file: path.relative(root, full), address: m[0] });
    }
  };
  walk(root, 0);
  return out;
}

/* the coverage rule as a function, so a test can feed it a fixture instead of trusting that the branch has ever run */
export function pageProblems(docAddresses, pageAddresses) {
  return pageAddresses.filter((p) => !docAddresses.has(p.address.toLowerCase())).map((p) => 'public/' + p.file + ' carries ' + p.address + ' and MAINNET.md does not');
}
/* the run itself, so importing this file for its two functions does not hit the network or exit the importing process */
async function main() {
  const pageAddrs = scanPages();

  const problems = [];
  for (const r of rows) {
    const code = await rpc('eth_getCode', [r.address, 'latest']);
    if (!code || code === '0x') problems.push('no code on chain 196: ' + r.name + ' ' + r.address + ' (' + r.state + ')');
  }
  for (const a of configAddrs) if (!inDoc.has(a.toLowerCase())) problems.push('chain-config.js names ' + a + ' for chain 196 and MAINNET.md does not');
  problems.push(...pageProblems(inDoc, pageAddrs));

  /* THE CLAIM IS WHAT WAS MEASURED: pages scanned and addresses found, beside the rows and the config addresses */
  const pagesScanned = new Set(pageAddrs.map((p) => p.file)).size;
  /* #1672 THE CLAIM WAS ONE WORD WIDER THAN THE MEASUREMENT: it said "8 page addresses" and counted OCCURRENCES - docs-site
     states one address twice, so that was 7 addresses in 8 places. In a checker whose subject is a claim wider than its scan,
     the same fault at a smaller size. Both numbers now, each named for what it counts. */
  console.log('mainnet-doc-check: ' + rows.length + ' rows, ' + new Set(configAddrs.map((a) => a.toLowerCase())).size + ' config addresses, '
    + new Set(pageAddrs.map((p) => p.address.toLowerCase())).size + ' distinct page addresses in ' + pageAddrs.length + ' places across ' + pagesScanned + ' page(s)');
  if (problems.length) {
    for (const p of problems) console.error('  ' + p);
    console.error('mainnet-doc-check: ' + problems.length + ' problem(s)');
    process.exit(1);
  }
  console.log('mainnet-doc-check: every row has code, and every address the config and the pages carry is in the doc');

}

const runDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (runDirectly) await main();
