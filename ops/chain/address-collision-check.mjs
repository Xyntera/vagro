/* AN ADDRESS IN A PROFILE IS ONLY MEANINGFUL WITH ITS CHAIN, AND THIS IS WHERE THAT IS CHECKED AGAINST THE CHAIN.
   On 1 Jan the retired Elysium profile carried season = 0x569e75cb9238dA74Ecc87A1152237C4730b132EF. On X Layer that address
   holds EmberLocker - somebody else's contract, with code and no name() or symbol(). A profile that is selectable by hand and
   points at a stranger is a trap, so the profile is gone; this check is what stops the next one arriving.

   THE RULE, and why it is two rules:
   - an address in the ACTIVE profile (xlayer) must hold code on chain 196. If it does not, the game is configured to talk to
     nothing, which is the same class of silent failure as a guard that skips its comparison.
   - an address in ANY OTHER profile must either be empty on 196, or be one of the active profile's addresses. If it holds code
     and it is not ours, a stranger lives there and the literal must go. If it IS ours under a different role, the literal is
     shared across chains - which is expected here, because the same deployer used the same nonces on each chain - and it is
     reported as a warning, not a failure, because it is true and documented in chain-config.js.

   `collisions()` is pure so the rule can be tested without a network; the CLI half reads eth_getCode from chain 196. */
import { PROFILES } from '../../chain-config.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const RPC = process.env.XLAYER_RPC || 'https://rpc.xlayer.tech';

export function collisions(profiles, codeOn) {
  const active = profiles.xlayer;
  if (!active) return [{ level: 'fail', why: 'there is no xlayer profile: nothing names the contracts the game runs on' }];
  const ours = new Map();
  for (const [role, addr] of Object.entries(active.contracts || {})) if (addr) ours.set(String(addr).toLowerCase(), role);
  const out = [];
  for (const [key, profile] of Object.entries(profiles)) {
    for (const [role, addr] of Object.entries(profile.contracts || {})) {
      if (!addr) continue;
      const a = String(addr).toLowerCase();
      const has = !!codeOn[a];
      if (key === 'xlayer') {
        if (!has) out.push({ level: 'fail', why: 'the active profile names ' + role + ' at ' + addr + ' and chain 196 holds no code there' });
        continue;
      }
      if (!has) continue; /* nothing on 196: this address is only about another chain */
      const mine = ours.get(a);
      if (!mine) out.push({ level: 'fail', why: key + ' names ' + role + ' at ' + addr + ', and on chain 196 that address holds a contract that is not one of ours' });
      else if (mine !== role) out.push({ level: 'warn', why: key + ' names ' + role + ' at ' + addr + ', which is our ' + mine + ' on chain 196 - the literal is shared across chains, as the config file says' });
    }
  }
  return out;
}

async function codeOnChain196(addresses) {
  const out = {};
  for (const a of addresses) {
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [a, 'latest'] }) }).then((x) => x.json()).catch(() => null);
    out[a.toLowerCase()] = !!(r && typeof r.result === 'string' && r.result !== '0x');
  }
  return out;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const addrs = [...new Set(Object.values(PROFILES).flatMap((p) => Object.values(p.contracts || {}).filter(Boolean)))];
  const codeOn = await codeOnChain196(addrs);
  const found = collisions(PROFILES, codeOn);
  for (const f of found) console.log((f.level === 'fail' ? 'FAIL ' : 'warn ') + f.why);
  const failed = found.filter((f) => f.level === 'fail');
  console.log('address collision check: ' + addrs.length + ' address(es) across ' + Object.keys(PROFILES).length + ' profile(s), ' + failed.length + ' failure(s), ' + (found.length - failed.length) + ' warning(s)');
  process.exit(failed.length ? 1 : 0);
}
