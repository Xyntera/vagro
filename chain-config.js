'use strict';
/* One place that knows which chain Vagro runs on.
   Every chain fact the server and the client need comes from here, so a move is one profile
   and one environment value rather than a hunt through files. Default is X Layer: nothing
   changes in production until VAGRO_CHAIN says so. */

/* THE LITERALS REPEAT ACROSS PROFILES, AND THAT IS THE FIRST THING TO KNOW ABOUT THIS FILE. The same deployer used the same
   nonces on each chain, so 0xbD54... is the passport on mainnet and the passport on testnet, while 0x035a... is the season on
   mainnet and the passport NFT on testnet. An address in here is only meaningful together with its chain id: copying one from
   another profile is how a signature ends up naming a contract on the wrong chain, and how a stale address ends up pointing at
   somebody else's contract (the retired Elysium season address is EmberLocker on X Layer - see the note where the profile was). */
const PROFILES = {
  xlayer: {
    key: 'xlayer',
    chainId: 196,
    chainName: 'X Layer',
    currency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
    rpc: 'https://rpc.xlayer.tech',
    explorer: 'https://www.okx.com/web3/explorer/xlayer',
    /* DEPLOYED 2026-01-01, from the deployer wallet 0x44c5048F2e0F548894Ae2c2360F00faA08f20867 at nonces 0-3, solc 0.8.30 at
       evmVersion paris, every contract byte-identical to the pinned local build (see contracts/DEPLOY.md for the record). The
       attestor is 0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED, derived from BADGE_ATTESTOR_KEY rather than chosen, so badge and
       season claims keep verifying. tokenFactory stays empty: nothing in the game deploys tokens on X Layer. */
    contracts: {
      passport: '0xbD547b406a915f4dB66D390D84B41250181982BE',
      passportNft: '0x01B752b00f2Aa81c1C3B23c198b06a511Afbb686',
      badges: '0xe6968D98878885f3A12f21F0b28f20EA10b5AF1d',
      season: '0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2',
      tokenFactory: '',
      /* the post-quantum claim door, beside the attestor rather than instead of it: a claim recorded only when X Layer's
         ML-DSA-65 verifier at 0x786C...0100 answers 1. See contracts/VagroPQClaims.sol and contracts/DEPLOY.md. */
      pqClaims: '0x62d1aDA02FE856FbA2f18cC9c5C200eA35E0f556',
    },
  },
  'xlayer-test': {
    key: 'xlayer-test',
    chainId: 1952,
    chainName: 'X Layer testnet',
    currency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
    rpc: 'https://testrpc.xlayer.tech/terigon',
    explorer: 'https://www.okx.com/web3/explorer/xlayer-test',
    /* deployed 2026-12-31 from the deployer wallet 0x44c5...0867 on chain 1952, compiled from this tree with solc 0.8.30
       (optimizer 200, evm paris). Testnet gas came from the OKX faucet; nothing here is mainnet. tokenFactory is not
       deployed on this chain, so it stays empty. */
    contracts: {
      passport: '0xbD547b406a915f4dB66D390D84B41250181982BE',
      passportNft: '0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2',
      badges: '0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752',
      season: '0xd02f9A54185eAf0706719169077d79649a068Ab4',
      tokenFactory: '',
      pqClaims: '',
    },
  },
};

/* #1648 UNSET MEANS MAINNET, AND THAT IS A CHANGE FROM THIS MORNING. The default used to be Elysium, the chain the game has since
   left; the header comment said X Layer while the code returned the dead chain, and production only escaped that because Heroku
   sets VAGRO_CHAIN=xlayer. A clone with no VAGRO_CHAIN now runs against chain 196, which is where the contracts, the coin and the
   players are. If you are reading this because a local run pointed at mainnet: that is the default, deliberately.
   Unset means X Layer, which is exactly today's behaviour. A value this build does not know is a hard error at boot rather
   than a silent fall back to X Layer: a typo in a chain name must not look like a working deploy on the wrong chain. */
function active() {
  const raw = process.env.VAGRO_CHAIN;
  if (raw == null || String(raw).trim() === '') return PROFILES.xlayer;
  const k = String(raw).trim().toLowerCase();
  /* #1648 THE ELYSIUM PROFILE IS RETIRED, NOT COMMENTED. The game left that chain; keeping a selectable profile meant a hand-set
     VAGRO_CHAIN could put a live game on a dead chain whose season address now holds somebody else's contract on X Layer
     (0x569e75cb9238dA74Ecc87A1152237C4730b132EF is EmberLocker there). A retired chain is now an unknown chain, which the boot
     refuses by name. */
  if (!PROFILES[k]) throw new Error('VAGRO_CHAIN=' + JSON.stringify(String(raw)) + ' is not a chain this build knows; use one of: ' + Object.keys(PROFILES).join(', ') + ' (or leave it unset for xlayer)');
  return PROFILES[k];
}
/* #1537 A BAD NAME MUST FAIL THE BOOT, NOT CYCLE THE DYNO. server.js installs an uncaughtException handler that logs and exits ZERO,
   and badge-attest.js calls active() at module scope, so a throw from here is caught, logged, and the process still ends with a clean
   exit code - Heroku reads that as a normal stop, and a typo in VAGRO_CHAIN looks like a healthy restart with the app down. So the
   value is validated when this module LOADS, before anything can catch it, and exits 1. active() keeps throwing for a caller that
   wants to handle it - but note what the guard below actually does: it runs at require time and exits the process, so a require
   inside a try/catch does NOT get to catch a bad value. That is deliberate (a typo must fail the release), and it is why the message
   and the exit live here rather than in a caller. */
if (typeof process !== 'undefined' && process.env && String(process.env.VAGRO_CHAIN || '').trim()
  && !PROFILES[String(process.env.VAGRO_CHAIN).trim().toLowerCase()]) {
  console.error('VAGRO_CHAIN=' + JSON.stringify(String(process.env.VAGRO_CHAIN)) + ' is not a chain this build knows; use one of: '
    + Object.keys(PROFILES).join(', ') + ' (or leave it unset for xlayer)');
  process.exit(1);
}
/* #1591b AN ADDRESS THAT IS NOT 40 HEX CHARACTERS IS REPORTED, NOT SWALLOWED. A trailing newline pasted into BADGES_ADDRESS on
   Heroku failed the shape test, became the empty string, and badgeAttestor and seasonSigner quietly went null: the app booted with
   badges off and nothing said so. The resolver is exported so a test can call it instead of reading this file as text, and it
   collects every value it refused so the caller can log them. On elysium an env value still wins and an unset value still means
   "no contract"; on any other chain the profile is authoritative (#1591). */
function resolveAddresses(env, profile, chainKey) {
  const pick = (raw, prof, name) => {
    const original = String(raw == null ? '' : raw);
    const value = original.trim();
    const shaped = /^0x[0-9a-fA-F]{40}$/.test(value);
    const trimmed = value !== original; /* a pasted newline or space: usable, but it is a typo worth saying out loud */
    /* #1648 every chain this build knows takes its addresses from the profile: with Elysium retired there is no chain left
       where an env address wins, so a stale SEASON_ADDRESS in the environment cannot name a contract the profile does not. */
    if (value && !shaped) return { address: prof || '', rejected: { name, raw: original } };
    return { address: prof || '', trimmed: trimmed ? { name, raw: original } : null };
  };
  const out = { rejected: [], trimmed: [] };
  for (const [key, envKey, profKey] of [['badges', 'BADGES_ADDRESS', 'badges'], ['tokenFactory', 'TOKEN_FACTORY_ADDRESS', 'tokenFactory'], ['season', 'SEASON_ADDRESS', 'season']]) {
    const r = pick((env || {})[envKey], (profile && profile.contracts || {})[profKey], envKey);
    out[key] = r.address;
    if (r.rejected) out.rejected.push(r.rejected);
    if (r.trimmed) out.trimmed.push(r.trimmed);
  }
  return out;
}
function byKey(k) { return PROFILES[k] || null; }
function all() { return Object.values(PROFILES); }

/* #1583h THE COIN IS NOT A PROPERTY OF THE CHAIN THE GAME IS RUNNING ON. Read from chain 196 on 2026-12-31 with
   eth_getCode and eth_call, no library: code present, name() = "Vagro", symbol() = "VAGRO", decimals() = 18,
   totalSupply() = 1e27 (one billion). Re-read for the address published on 1 Jan: the same four answers from two independent
   RPCs (rpc.xlayer.tech and xlayerrpc.okx.com), both reporting chainId 196. The earlier deployment is still
   on chain; this is the one the owner published, and the page states whichever this file holds. The same address has NO code on 1952. It lives here rather than inside a profile
   because production currently runs the game on X Layer testnet while the coin is on X Layer mainnet: put it in the
   profile and the page would either show nothing or label a mainnet token with the testnet's name. */
/* #1600 THE LAUNCHER IS BUILT FROM THE ADDRESS, NOT TYPED BESIDE IT. Both were literals, so a swap that edited the address and
   missed the launcher would have shown the new token in the strip while the launch link opened the old one - a stale value next
   to a fresh one, invisible in a screenshot because the launcher is a link and not text. He has redeployed once in six hours, so
   this is not a hypothetical. tests/1593 asserts the address appears exactly once in this file, which is what keeps them agreeing. */
const TOKEN_ADDRESS = '0x5e8c57ab8dcd6aa95201e294853e8b718293e3a1';
const TOKEN = {
  address: TOKEN_ADDRESS,
  name: 'Vagro', symbol: 'VAGRO', decimals: 18, supply: '1000000000',
  chainId: 196, chainName: 'X Layer mainnet',
  launcher: 'https://xeno.cash/token/' + TOKEN_ADDRESS,
};

module.exports = { PROFILES, TOKEN, active, byKey, all, resolveAddresses };
