'use strict';
/* One place that knows which chain Vagro runs on.
   Every chain fact the server and the client need comes from here, so a move is one profile
   and one environment value rather than a hunt through files. Default is X Layer: nothing
   changes in production until VAGRO_CHAIN says so. */

const PROFILES = {
  elysium: {
    key: 'elysium',
    chainId: 99901,
    chainName: 'X Layer',
    currency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
    rpc: 'https://rpc.elysium.kinetiq.xyz',
    explorer: 'https://www.okx.com/web3/explorer/xlayer',
    contracts: {
      passport: '0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752',
      passportNft: '0xd02f9A54185eAf0706719169077d79649a068Ab4',
      badges: '0x5dCEAee1aaA2Dd1C72aEC2681B0C0352462de994',
      season: '0x569e75cb9238dA74Ecc87A1152237C4730b132EF',
      tokenFactory: '0x4Ee9CC0aF537BABF59A98b6D7b406E5Cd870924a',
    },
  },
  xlayer: {
    key: 'xlayer',
    chainId: 196,
    chainName: 'X Layer',
    currency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
    rpc: 'https://rpc.xlayer.tech',
    explorer: 'https://www.okx.com/web3/explorer/xlayer',
    /* addresses are written here by the deploy step; empty means "not deployed on this chain yet" */
    contracts: { passport: '', passportNft: '', badges: '', season: '', tokenFactory: '' },
  },
  'xlayer-test': {
    key: 'xlayer-test',
    chainId: 1952,
    chainName: 'X Layer testnet',
    currency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
    rpc: 'https://testrpc.xlayer.tech/terigon',
    explorer: 'https://www.okx.com/web3/explorer/xlayer-test',
    contracts: { passport: '', passportNft: '', badges: '', season: '', tokenFactory: '' },
  },
};

/* Unset means X Layer, which is exactly today's behaviour. A value this build does not know is a hard error at boot rather
   than a silent fall back to X Layer: a typo in a chain name must not look like a working deploy on the wrong chain. */
function active() {
  const raw = process.env.VAGRO_CHAIN;
  if (raw == null || String(raw).trim() === '') return PROFILES.elysium;
  const k = String(raw).trim().toLowerCase();
  if (!PROFILES[k]) throw new Error('VAGRO_CHAIN=' + JSON.stringify(String(raw)) + ' is not a chain this build knows; use one of: ' + Object.keys(PROFILES).join(', ') + ' (or leave it unset for elysium)');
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
    + Object.keys(PROFILES).join(', ') + ' (or leave it unset for elysium)');
  process.exit(1);
}
function byKey(k) { return PROFILES[k] || null; }
function all() { return Object.values(PROFILES); }

module.exports = { PROFILES, active, byKey, all };
