/* Vagro on X Layer (chain id 99901, OKB gas).
   On-chain Explorer Passport: in-game landmark stamps recorded
   on the X Layer L2 (Kinetiq L2 on Arbitrum, settling to HyperEVM).
   Stamps record in-game exploration only - they do NOT verify real-world travel or location.
   Non-financial collectible: no token, no transfer market, no sale, no value promise.
   Every transaction is signed by the player's own wallet; the game never holds keys.
   Chain facts: https://docs.elysiumswap.finance/network.html */
import { BrowserProvider, Contract, JsonRpcProvider, getAddress, keccak256 } from 'https://esm.sh/ethers@6.13.5';
/* the same library the chain-side probe uses (ops/chain/pq-precompile-probe.mjs), so a signature made here is the same shape
   the precompile verified there. It runs in the browser; the secret key it makes never leaves this device. */
import { ml_dsa65 } from 'https://esm.sh/@noble/post-quantum@0.6.1/ml-dsa.js';
import { CHAIN } from './chain-config.js';

const CHAIN_ID = window.LWElysiumChainId || CHAIN.chainId; // test hook override for local EVM testing; otherwise the chain the server configured
const CHAIN_ID_HEX = '0x' + CHAIN_ID.toString(16);
const RPC_URL = window.LWElysiumRpc || '/ely-rpc'; // same-origin proxy to the configured upstream RPC (browser CORS blocks direct calls)
const EXPLORER = window.LWElysiumExplorer || CHAIN.explorer;
const ADD_CHAIN_PARAMS = { chainId: CHAIN_ID_HEX, chainName: CHAIN.chainName, nativeCurrency: CHAIN.currency, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [EXPLORER] };

/* THE PASSPORT ADDRESS COMES FROM THE CHAIN PROFILE, never from this file: CHAIN.contracts.passport, injected by the server from
   chain-config.js, with window.LWElysiumContract as the local-EVM test hook. The comment that used to sit here named a 2026-12-01
   deployment by a string that was the first 40 characters of a transaction hash - not an address, and eth_getCode on it is empty -
   and the contracts were redeployed on 1 January 2027 anyway. The current deployment is in contracts/DEPLOY.md, per chain.
   Source: /contracts/ExplorerPassport.sol */
const PASSPORT_ADDRESS = window.LWElysiumContract || CHAIN.contracts.passport;
/* Same for the NFT: CHAIN.contracts.passportNft from the profile, window.LWElysiumNftContract as the test hook. The retired
   comment's "address" was a truncated transaction hash, and the deployment it described has been superseded.
   One unique soulbound passport NFT per wallet. Source: /contracts/ExplorerPassportNFT.sol */
const NFT_ADDRESS = window.LWElysiumNftContract || CHAIN.contracts.passportNft;
const NFT_ABI = [
  'function mint() external returns (uint256)',
  'function passportIdOf(address player) external view returns (uint256)',
  'function totalMinted() external view returns (uint256)',
  'function tokenURI(uint256 tokenId) external view returns (string)',
];
/* POST-QUANTUM CLAIM DOOR. X Layer mainnet activated its ML-DSA-65 verifier at 0x786C...0100 on 23 Dec 2026; VagroPQClaims
   records a claim only when that verifier answers 1 for a digest naming this chain, the contract, the claimant, the badge and the
   public key. The account is still an ordinary wallet account and still signs with ECDSA - what is post-quantum is the
   permission to claim. Nothing here replaces the attestor flow: a player with no key here claims exactly as before. */
const PQ_ADDRESS = window.LWPQContract || (CHAIN.contracts && CHAIN.contracts.pqClaims) || '';
const PQ_BADGE = 1;
const PQ_STORE = 'vagro.pq.claim.key.v1';
const PQ_ABI = [
  'function digest(address claimant, uint256 badgeId, bytes32 publicKeyHash) external view returns (bytes32)',
  'function claim(bytes publicKey, bytes signature, uint256 badgeId) external returns (bytes32)',
  'function hasClaimed(address who, uint256 badgeId) external view returns (bool)',
];
const ABI = [
  'function mint() external',
  'function stamp(uint8 cityId) external',
  'function hasPassport(address player) external view returns (bool)',
  'function stampsOf(address player) external view returns (uint256)',
];

/* FROZEN explicit city->on-chain-id map (contract MAX_CITY_ID 36). NEVER renumber existing
   entries - old on-chain stamps must keep their meaning. New cities APPEND with the next free id only. */
const CITY_ID_MAP = Object.freeze({ amsterdam:0, athens:1, auckland:2, bangkok:3, beijing:4, berlin:5, bogota:6, buenosaires:7, cairo:8, capetown:9, delhi:10, dubai:11, hongkong:12, istanbul:13, jakarta:14, kualalumpur:15, lagos:16, lima:17, lisbon:18, london:19, losangeles:20, madrid:21, marrakesh:22, mexicocity:23, moscow:24, mumbai:25, nairobi:26, newyork:27, paris:28, rio:29, rome:30, seoul:31, singapore:32, stockholm:33, sydney:34, tokyo:35, toronto:36 });
const CITY_IDS = Object.keys(CITY_ID_MAP); // index order = id order

const state = { account: null, signer: null, hasPassport: false, stamps: new Set(), nftId: 0, busy: false, pqBusy: false, pqClaimed: false };
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const short = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
const hexToBytes = h => { const out = new Uint8Array(h.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16); return out; };
const bytesToHex = u => Array.from(u).map(x => x.toString(16).padStart(2, '0')).join('');
/* the key lives in this browser and nowhere else: not on the server, not in the wallet, not in a cookie */
function pqStoredKey() { try { const raw = localStorage.getItem(PQ_STORE); if (!raw) return null; const k = JSON.parse(raw); return k && k.pk && k.sk ? k : null; } catch { return null; } }

function ui(msg, cls) { const el = $('elysium-status'); if (el) { el.textContent = msg; el.className = 'ely-status' + (cls ? ' ' + cls : ''); } }
function uiLink(msg, url, cls) {
  const el = $('elysium-status'); if (!el) return;
  el.className = 'ely-status' + (cls ? ' ' + cls : ''); el.replaceChildren();
  el.append(document.createTextNode(msg));
  if (url) {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.textContent = ' view on explorer';
    el.append(a);
  }
}

function readContract() {
  if (!PASSPORT_ADDRESS || !state.account) return null;
  const provider = new JsonRpcProvider(new URL(RPC_URL, location.origin).href, CHAIN_ID, { staticNetwork: true });
  return new Contract(PASSPORT_ADDRESS, ABI, provider);
}

async function refreshPassport() {
  const c = readContract();
  if (!c) { state.hasPassport = false; state.stamps = new Set(); return; }
  const account = state.account, nft = new Contract(NFT_ADDRESS, NFT_ABI, c.runner);
  const [has, bitmap, nftId] = await Promise.all([
    c.hasPassport(account), c.stampsOf(account), nft.passportIdOf(account).catch(() => 0)
  ]);
  if (account !== state.account) return;
  state.hasPassport = Boolean(has);
  state.stamps = new Set(CITY_IDS.map(id => CITY_ID_MAP[id]).filter(i => (BigInt(bitmap) >> BigInt(i)) & 1n));
  state.nftId = Number(nftId);
  window.dispatchEvent(new Event('vagro-passport-wallet'));
}

async function ensureChain(ethereum) {
  const current = await ethereum.request({ method: 'eth_chainId' });
  if (current === CHAIN_ID_HEX) return;
  try {
    await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_ID_HEX }] });
  } catch (e) {
    if (e && (e.code === 4902 || /unrecognized|not added|unknown chain/i.test(String(e.message || '')))) {
      await ethereum.request({ method: 'wallet_addEthereumChain', params: [ADD_CHAIN_PARAMS] });
    } else { throw e; }
  }
}

async function connectWallet() {
  if (!PASSPORT_ADDRESS) return;
  const ethereum = window.ethereum;
  if (!ethereum) { ui('No EVM wallet found in this browser. Install a wallet such as MetaMask, then connect to play on X Layer.', 'ely-warn'); return; }
  const accounts = await ethereum.request({ method: 'eth_requestAccounts' });
  if (!accounts || !accounts.length) { ui('No account approved in the wallet.', 'ely-warn'); return; }
  await ensureChain(ethereum);
  const provider = new BrowserProvider(ethereum, CHAIN_ID);
  state.signer = await provider.getSigner();
  state.account = getAddress(accounts[0]);
  try { await refreshPassport(); } catch (e) { ui('Connected, but could not read the passport contract: ' + String(e.message || e).slice(0, 120), 'ely-warn'); }
  try { await pqRefresh(); } catch { /* the panel says not claimed, which is the safe reading */ }
  render();
}

async function writeContract() {
  if (!state.signer) throw new Error('wallet not connected');
  return new Contract(PASSPORT_ADDRESS, ABI, state.signer);
}

async function createPassport() {
  if (state.busy) return;
  state.busy = true; ui('Creating your on-chain passport on X Layer…');
  try {
    const c = await writeContract();
    const tx = await c.mint();
    ui('Transaction sent - waiting for confirmation…');
    await tx.wait();
    await refreshPassport();
    uiLink(state.hasPassport ? 'Passport created on X Layer.' : 'Transaction confirmed - the passport is not visible on-chain yet (indexing can lag).', EXPLORER + '/tx/' + tx.hash, state.hasPassport ? 'ely-ok' : 'ely-warn');
  } catch (e) { uiLink('Could not create passport: ' + String(e.shortMessage || e.message || e).slice(0, 160), null, 'ely-warn'); }
  state.busy = false; render();
}

async function mintNFT() {
  if (state.busy) return;
  state.busy = true; ui('Minting your unique passport NFT on X Layer…');
  try {
    const c = new Contract(NFT_ADDRESS, NFT_ABI, state.signer);
    const tx = await c.mint();
    ui('Transaction sent - waiting for confirmation…');
    await tx.wait();
    await refreshPassport();
    uiLink(state.nftId ? 'Passport NFT #' + state.nftId + ' is yours - soulbound to your wallet.' : 'Transaction confirmed - the NFT is not visible on-chain yet (indexing can lag).', EXPLORER + '/tx/' + tx.hash, state.nftId ? 'ely-ok' : 'ely-warn');
  } catch (e) { uiLink('Could not mint NFT: ' + String(e.shortMessage || e.message || e).slice(0, 160), null, 'ely-warn'); }
  state.busy = false; render();
}

async function mintStamp(cityId) {
  if (!state.hasPassport || state.busy) return;
  state.busy = true; ui('Minting stamp on X Layer…');
  try {
    const c = await writeContract();
    const tx = await c.stamp(cityId);
    ui('Transaction sent - waiting for confirmation…');
    await tx.wait();
    await refreshPassport();
    if (!state.stamps.has(cityId)) { uiLink('Transaction confirmed - the stamp is not visible on-chain yet (indexing can lag). Check the transaction before retrying.', EXPLORER + '/tx/' + tx.hash, 'ely-warn'); }
    else { ui('Stamp minted on-chain on X Layer.', 'ely-ok'); }
  } catch (e) { uiLink('Mint failed: ' + String(e.shortMessage || e.message || e).slice(0, 160), null, 'ely-warn'); }
  state.busy = false; render();
}

async function pqRefresh() {
  state.pqClaimed = false;
  if (!PQ_ADDRESS || !state.account) return;
  try {
    const provider = new JsonRpcProvider(new URL(RPC_URL, location.origin).href, CHAIN_ID, { staticNetwork: true });
    state.pqClaimed = Boolean(await new Contract(PQ_ADDRESS, PQ_ABI, provider).hasClaimed(state.account, PQ_BADGE));
  } catch { state.pqClaimed = false; }
}

function pqMakeKey() {
  /* a random 32-byte seed from the browser's own CSPRNG; the secret key never leaves this device */
  const seed = new Uint8Array(32); crypto.getRandomValues(seed);
  const kp = ml_dsa65.keygen(seed);
  const k = { pk: bytesToHex(kp.publicKey), sk: bytesToHex(kp.secretKey), made: new Date().toISOString() };
  try { localStorage.setItem(PQ_STORE, JSON.stringify(k)); } catch { ui('This browser will not store the key, so it cannot be kept safely here.', 'ely-warn'); return null; }
  ui('Post-quantum key created in this browser. It is not sent anywhere.', 'ely-ok');
  render();
  return k;
}

async function pqClaim() {
  if (state.pqBusy || !state.signer) return;
  const k = pqStoredKey();
  if (!k) { ui('Create a post-quantum key first.', 'ely-warn'); return; }
  state.pqBusy = true; ui('Signing the claim in this browser…');
  try {
    const c = new Contract(PQ_ADDRESS, PQ_ABI, state.signer);
    const pk = hexToBytes(k.pk), sk = hexToBytes(k.sk);
    const pkHash = keccak256(pk);
    const digest = await c.digest(state.account, PQ_BADGE, pkHash);
    const sig = ml_dsa65.sign(hexToBytes(digest.slice(2)), sk);
    ui('Sending the claim - your wallet shows the OKB gas fee before it signs…');
    const tx = await c.claim(pk, sig, PQ_BADGE);
    ui('Transaction sent - waiting for confirmation…');
    await tx.wait();
    await pqRefresh();
    uiLink(state.pqClaimed ? 'Post-quantum claim recorded on X Layer.' : 'Transaction confirmed - the claim is not visible on-chain yet (indexing can lag).', EXPLORER + '/tx/' + tx.hash, state.pqClaimed ? 'ely-ok' : 'ely-warn');
  } catch (e) { uiLink('Could not claim: ' + String(e.shortMessage || e.message || e).slice(0, 160), null, 'ely-warn'); }
  state.pqBusy = false; render();
}

function playerName() {
  const n = window.LW_PLAYER_NAME || (window.__lk && window.__lk.player && window.__lk.player.name) || '';
  return String(n).trim().slice(0, 24);
}

function render() {
  const root = $('elysium-passport'); if (!root) return;
  root.replaceChildren();
  const name = playerName();
  const h = document.createElement('h3');
  h.textContent = state.account && name ? name + '\u2019s X Layer passport' : 'X Layer passport (Hyperliquid L2)';
  const note = document.createElement('p'); note.className = 'ely-note';
  note.textContent = 'Record selected city stamps on X Layer with your wallet. Creating a passport or minting costs OKB gas. You can earn every trail badge for free in the game.';
  root.append(h, note);
  if (!PASSPORT_ADDRESS) {
    const p = document.createElement('p'); p.className = 'ely-note';
    p.textContent = 'Contract deployment pending - the passport contract is written and tested, and goes live once deployment is approved and funded. Nothing to connect yet.';
    root.append(p);
    return;
  }
  if (!state.account) {
    const g = document.createElement('p'); g.className = 'ely-addr';
    g.textContent = name ? name + ' · Guest explorer' : 'Guest explorer';
    const g2 = document.createElement('p'); g2.className = 'ely-note';
    g2.textContent = 'Connect to see your wallet’s stamps and passport NFT.';
    const b = document.createElement('button'); b.className = 'lk-btn'; b.type = 'button'; b.textContent = 'Connect EVM wallet (X Layer)';
    b.onclick = () => connectWallet().catch(e => ui('Connect failed: ' + (e.message || e), 'ely-warn'));
    root.append(g, g2, b);
    appendExtras(root, false);
    return;
  }
  const addr = document.createElement('p'); addr.className = 'ely-addr';
  addr.textContent = (name ? name + ' · ' : '') + 'Wallet (X Layer): ' + short(state.account);
  root.append(addr);
  if (!state.hasPassport) {
    const b = document.createElement('button'); b.className = 'lk-btn'; b.type = 'button'; b.disabled = state.busy;
    b.textContent = 'Create on-chain passport';
    b.onclick = () => createPassport();
    root.append(b);
    appendExtras(root, false);
    return;
  }
  const p = document.createElement('p');
  p.innerHTML = (name ? esc(name) + '\u2019s passport · ' : 'Passport active · ') + state.stamps.size + ' / ' + CITY_IDS.length + ' on-chain stamps · unique to your wallet · <a href="' + esc(EXPLORER + '/address/' + state.account) + '" target="_blank" rel="noreferrer noopener">view on explorer</a>';
  root.append(p);
  const sessionStamps = (window.LW_SESSION_PASSPORT || {});
  const list = document.createElement('ul'); list.className = 'ely-stamps';
  CITY_IDS.forEach((cid, i) => {
    if (!sessionStamps[cid]) return; // only cities stamped this session can be minted now
    const li = document.createElement('li');
    const onchain = state.stamps.has(i);
    li.textContent = cid + (onchain ? ' · on-chain ✓' : '');
    if (!onchain) {
      const b = document.createElement('button'); b.className = 'lk-btn lk-btn-ghost'; b.type = 'button'; b.disabled = state.busy;
      b.textContent = 'Mint on-chain';
      b.onclick = () => mintStamp(i);
      li.append(' ', b);
    }
    list.append(li);
  });
  if (!list.children.length) {
    const li = document.createElement('li'); li.textContent = 'Stamp a landmark this session, then mint it here.';
    list.append(li);
  }
  root.append(list);

  appendExtras(root, true);
}

/* The post-quantum door, drawn beside the rest of the passport. It is deliberately separate from the attestor flow: a player who
   never touches this sees exactly what they saw before. */
function appendPostQuantum(root) {
  const h = document.createElement('h3'); h.textContent = 'Post-quantum claim';
  const note = document.createElement('p'); note.className = 'ely-note';
  /* #1626 THE CLAIM NAMES ITS OWN LIMIT. "Never sent to the server" was true and invited the reader to hear something stronger:
     the secret key lives in this site's localStorage, so it is exactly as safe as the origin. Anyone who can run script on
     vagro.xyz can read it. That is the right place to keep it for this feature - there is nowhere better in a browser - but the
     sentence has to say so, or a security-minded reader is right to call it an overclaim. */
  note.textContent = 'Claim badge ' + PQ_BADGE + ' with a signature from a key that is generated here in your browser. The key is never sent to the server, and your wallet account still signs with a normal ECDSA key - what is post-quantum is the permission to claim, and X Layer\'s own ML-DSA-65 verifier checks it on chain. It is kept in this site\'s browser storage, so it is only as private as the site itself: if you would not trust vagro.xyz with a key, do not keep one here.';
  root.append(h, note);
  if (!PQ_ADDRESS) return;
  const k = pqStoredKey();
  const keyLine = document.createElement('p'); keyLine.className = 'ely-note';
  keyLine.textContent = k
    ? 'Your key in this browser: ' + keccak256(hexToBytes(k.pk)).slice(0, 12) + '… (public key hash; the secret half is in this site\'s storage)'
    : 'No post-quantum key in this browser yet.';
  root.append(keyLine);
  if (!state.account) {
    const g = document.createElement('p'); g.className = 'ely-note';
    g.textContent = 'Connect a wallet to make a post-quantum claim. Nothing is created or sent until you do.';
    root.append(g);
    return;
  }
  if (!k) {
    const b = document.createElement('button'); b.className = 'lk-btn'; b.type = 'button';
    b.textContent = 'Create a post-quantum key in this browser';
    b.onclick = () => pqMakeKey();
    root.append(b);
    return;
  }
  const status = document.createElement('p');
  /* the chain records a claim per address and badge, not per key, so the line says what the chain actually holds: this
     wallet has a claim. Whether THIS key made it is not something the contract answers, and the copy must not imply it does. */
  status.innerHTML = state.pqClaimed
    ? 'On chain: this wallet has a <strong>post-quantum claim</strong> for badge ' + PQ_BADGE + ' · <a href="' + esc(EXPLORER + '/address/' + PQ_ADDRESS) + '" target="_blank" rel="noreferrer noopener">the contract on the explorer</a>'
    : 'On chain: this wallet has no post-quantum claim for badge ' + PQ_BADGE + ' yet.';
  root.append(status);
  if (!state.pqClaimed) {
    const b = document.createElement('button'); b.className = 'lk-btn'; b.type = 'button'; b.disabled = state.pqBusy || state.busy;
    b.textContent = 'Claim badge ' + PQ_BADGE + ' with my post-quantum key';
    b.onclick = () => pqClaim();
    root.append(b);
  }
  const forget = document.createElement('button'); forget.className = 'lk-btn lk-btn-ghost'; forget.type = 'button';
  forget.textContent = 'Delete the key from this browser';
  forget.onclick = () => { try { localStorage.removeItem(PQ_STORE); } catch { /* nothing to remove */ } ui('Key deleted from this browser.', 'ely-ok'); render(); };
  root.append(forget);
}

/* NFT, roadmap and VAGRO coin sections - shown in every branch (guests see them as a preview). */
function appendExtras(root, canMint) {
  /* passport NFT: one unique soulbound NFT per explorer */
  const nh = document.createElement('h3'); nh.textContent = 'Passport NFT';
  const nn = document.createElement('p'); nn.className = 'ely-note';
  nn.textContent = 'One passport NFT per wallet. It stays with that wallet and can display its number beside completed trail badges. Your wallet shows the OKB gas fee before minting.';
  root.append(nh, nn);
  if (state.nftId) {
    const np = document.createElement('p');
    np.innerHTML = 'Your passport NFT <strong>#' + state.nftId + '</strong> · soulbound · <a href="' + esc(EXPLORER + '/token/' + NFT_ADDRESS + '/instance/' + state.nftId) + '" target="_blank" rel="noreferrer noopener">view on explorer</a>';
    root.append(np);
  } else if (canMint) {
    const b = document.createElement('button'); b.className = 'lk-btn'; b.type = 'button'; b.disabled = state.busy;
    b.textContent = 'Mint my passport NFT';
    b.onclick = () => mintNFT();
    root.append(b);
  }

  /* explorer roadmap: every city, stamped or not */
  const rh = document.createElement('h3'); rh.textContent = 'Explorer roadmap · ' + state.stamps.size + ' / ' + CITY_IDS.length + ' on-chain';
  const rl = document.createElement('ul'); rl.className = 'ely-stamps';
  CITY_IDS.forEach((cid, i) => {
    const li = document.createElement('li');
    const seen = !!(window.LW_SESSION_PASSPORT || {})[cid]; /* stamped by walking this session, display only: minting stays a separate step */
    li.textContent = cid + (state.stamps.has(i) ? ' · on-chain ✓' : seen ? ' · stamped, not minted on-chain' : ' · not stamped yet');
    if (!state.stamps.has(i) && !seen) li.style.opacity = '.55';
    rl.append(li);
  });
  root.append(rh, rl);

  /* VAGRO coin: the address comes from the served config, never typed here. It said "there is no VAGRO coin" long after the
     coin was live, which is the worst sentence a game can print about the token it is configured with - the warning about fakes
     was right, the claim that there was no coin was not, and the real address is what makes the warning useful. */
  const ch = document.createElement('h3'); ch.textContent = 'VAGRO coin';
  const cp = document.createElement('p'); cp.className = 'ely-note';
  const tok = CHAIN.token || null;
  if (tok && tok.address) {
    const where = (tok.chainName || 'X Layer') + ' (chain ' + (tok.chainId || CHAIN_ID) + ')';
    cp.innerHTML = 'VAGRO is on ' + esc(where) + ' at <a href="' + esc(EXPLORER + '/address/' + tok.address) + '" target="_blank" rel="noreferrer noopener"><code>' + esc(tok.address) + '</code></a>. Any other address claiming to be VAGRO is not it - check the address, not the ticker.';
  } else {
    cp.textContent = 'The coin address is not configured for this page, so treat any address you see elsewhere as unconfirmed.';
  }
  root.append(ch, cp);
  appendPostQuantum(root);
}

window.addEventListener('lw-session-stamp', () => { try { render(); } catch { /* display only */ } }); /* refresh the roadmap labels after a walk-in stamp */
window.LWElysium = {
  collection() {
    return { cities: CITY_IDS.filter(city => state.stamps.has(CITY_ID_MAP[city])), nftId: state.nftId };
  },
  init() {
    const reset = () => {
      state.account = null; state.signer = null; state.stamps.clear(); state.hasPassport = false; state.nftId = 0;
      render(); window.dispatchEvent(new Event('vagro-passport-wallet'));
    };
    window.ethereum?.on?.('accountsChanged', reset);
    window.ethereum?.on?.('chainChanged', reset);
    render();
    window.addEventListener('lw-session-stamp', () => render());
  },
  sessionStamp() { window.dispatchEvent(new CustomEvent('lw-session-stamp')); },
};

// boot
try { window.LWElysium.init(); } catch (e) { console.error('elysium init failed', e); }
