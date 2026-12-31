# X Layer ExplorerPassport deployment

Chain: X Layer (Kinetiq L2 on Arbitrum, settling to HyperEVM) - chain id 99901, gas in OKB.
Facts: https://docs.elysiumswap.finance/network.html
RPC: https://rpc.elysium.kinetiq.xyz (keyless) - game server proxies it same-origin at /ely-rpc
Explorer: https://www.okx.com/web3/explorer/xlayer

## Status - DEPLOYED 2026-12-01 ~22:08 IST
- Contract: 0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752 (X Layer mainnet, chain 99901)
- Deploy tx: 0x6cf5d2df3ec2b79c95726349d49241bc1e65e93bf5c321bf1f265ce64ef32d41
- Deployer: 0x44c5048F2e0F548894Ae2c2360F00faA08f20867 (dedicated deployment wallet)
- Gas used 236,000 @ 0.50115 gwei = 0.0001183186 OKB (user funded 0.01 OKB + approved deploy)
- Verified post-deploy: code live (845 bytes), hasPassport(deployer)=false, stampsOf(deployer)=0
- Compiled with solc 0.8.24 (optimizer 200 runs); semantics tested on a local EVM earlier
  (mint, stamp, bitmap, double-stamp / invalid-city / no-passport reverts, per-address isolation).
- Passport panel now personalizes per player: wallet players see "<name>'s X Layer passport",
  guests see a Guest explorer label (name only counts with a wallet); plain-language explainer in-game.

## Deploy steps (once approved)
1. Read the deployment wallet private key from the vault entry
   "X Layer dedicated deployment wallet private key" into an env var (never print it).
2. From a node env with ethers@6:
   ContractFactory(abi, bytecode, new Wallet(PKEY, new JsonRpcProvider(RPC, 99901))).deploy()
   Bytecode/abi: compile contracts/ExplorerPassport.sol with solc 0.8.24 (hardhat or solc-js).
3. Verify on https://www.okx.com/web3/explorer/xlayer (address page shows the contract, PassportMinted works via a test mint from the deployment wallet is NOT required - read-only checks suffice).
4. Set PASSPORT_ADDRESS in public/elysium.js to the deployed address, commit, push, deploy.

## After deploy
- Client reads go through /ely-rpc (same-origin proxy, fixed upstream, server holds no keys).
- Writes (mint/stamp) are signed by each player's own wallet (window.ethereum); gas is paid
  by the player in OKB (~0.0000225 OKB per mint, ~0.000024 OKB per stamp at 0.5 gwei).
- City ids are the frozen 37-city map (0-36). Never renumber existing entries; append new cities only.

## Dec 3 2026: VagroBadges and VagroTokenFactory (X Layer mainnet, chain 99901)
- Deployer/owner: 0x44c5048F2e0F548894Ae2c2360F00faA08f20867 (test deployment wallet)
- VagroBadges 0x5dCEAee1aaA2Dd1C72aEC2681B0C0352462de994, tx 0x51a9424581914933b09ea2622d1aca5e67e89c42f7a9e105a79909fc0d9e639e (gas 1,422,479). Attestor (server signing key, held only as a Heroku config var): 0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED. Badge ids 1 to 4 enabled: 1 Season 1 Founder, 2 Wayfarer (100 pts), 3 Voyager (500 pts), 4 Legend (1000 pts).
- VagroTokenFactory 0x4Ee9CC0aF537BABF59A98b6D7b406E5Cd870924a, tx 0x46cd5710e3da77491b27c4b7ed36cb430fd90195bebdf184cc125fe14c007cd7 (gas 1,723,464). Fee 0, fee recipient = deployer.
- Compiled solc 0.8.24, optimizer 200, evm paris. Checks: contracts/verify (check-badges.js 25 cases, check-factory.js 16 cases, local ganache; not run by node --test). Compile: compile-badges.js, compile-factory.js.js
- Both contracts hold no funds, have no payable paths, and the owner cannot mint, move, or burn badges or tokens.

## VagroSeason (X Layer mainnet, 2026-12-03)
- Address 0x569e75cb9238dA74Ecc87A1152237C4730b132EF, deploy tx 0x75dc5ca900ee9ab085a6931c81bbbb3a709fa4c4a15bb631a52ce2238dc864e2 (block 15692800, gas 824531).
- Owner (deployer) 0x44c5048F2e0F548894Ae2c2360F00faA08f20867, attestor 0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED (same server key as badges, own EIP-712 domain "Vagro Season").
- Season points and achievement bits, forward only, stats only, not payable. Checks: contracts/verify/check-season.js (18 cases). Heroku config var SEASON_ADDRESS.

## X Layer testnet (chain 1952), 2026-12-31 - the record, with what the chain actually holds

Deployed from the deployer wallet `0x44c5048F2e0F548894Ae2c2360F00faA08f20867`, gas from the OKX faucet (testnet only, no money).
Owner and attestor as above (`0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED`). Tool: `ops/chain/deploy-contracts.mjs`, which pins
solc 0.8.30 and evmVersion `paris` and prints the settings next to the byte counts.

| contract | address | deploy tx | code on 1952 | local build |
| --- | --- | --- | --- | --- |
| ExplorerPassport | `0xbD547b406a915f4dB66D390D84B41250181982BE` | `0x5d387ada5785e0fecdb938446bffc2fb0fc9f349b172593bc26e5ffa81741adf` | 845 bytes | 861 bytes (`paris`) |
| ExplorerPassportNFT | `0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2` | `0xc4cf320e832cd4e204c5bc6ff30467f0372330c6143dba57ec68b6e23f267567` | 2863 bytes | 2863 bytes, identical |
| VagroBadges | `0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752` | `0x884d8f729f4153f5285522e79dd584cc5f3a2622ccf4b2375dacc4d69a36750c` | 5727 bytes | 5727 bytes, identical |
| VagroSeason | `0xd02f9A54185eAf0706719169077d79649a068Ab4` | `0xcaaa4288e0e8812eb49dc7bd3c5c4ad363f1c4858cb5d834f134e6dd0f609f30` | 3321 bytes | 3321 bytes, identical |

The passport is the one that differs, and it is not stale. Compiled at `paris` it is 861 bytes; at `prague` it is 845 and
**byte-identical to the code on chain**. It was deployed by a scratch script that never set evmVersion, so it took the compiler
default. Same source (no commit touched `contracts/ExplorerPassport.sol` after the deploy), different EVM target. It stays: the
address is already in the chain profile, the landing page and players' hands, and redeploying buys cosmetic uniformity only. The
cause is fixed instead - `ops/chain/deploy-contracts.mjs` pins the target and prints it.

### The address collision, which is real and chain-specific

Contract addresses derive from sender and nonce, not chain id, and this wallet sits at the same nonces on both chains. Two of the
four testnet addresses are byte-identical strings to two X Layer addresses, holding different contracts:

| address | on 1952 | on X Layer (99901) |
| --- | --- | --- |
| `0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752` | VagroBadges, 5727 bytes | ExplorerPassport, 845 bytes |
| `0xd02f9A54185eAf0706719169077d79649a068Ab4` | VagroSeason, 3321 bytes | ExplorerPassportNFT, 2780 bytes |
| `0xbD547b406a915f4dB66D390D84B41250181982BE` | ExplorerPassport, 845 bytes | no code |
| `0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2` | ExplorerPassportNFT, 2863 bytes | no code |

Read an address without its chain and you get the wrong contract with the right string. This is why every address the server
serves comes from the active chain profile and the page draws `window.__CHAIN` instead of a literal.

### The compile matrix, so the byte counts can be checked instead of taken on trust

A reader without solc cannot reproduce "845 on 1952 equals a local build at `prague`". This is the actual output, run on 31 Dec
2026 with `solc 0.8.30+commit.73712a01.Emscripten.clang`, optimizer enabled, runs 200, on the sources in this tree. The hash is
sha256 of the deployed bytecode, first 16 hex characters. `chain` is the code read at the address on 1952.

```
## ExplorerPassport 0xbD547b406a915f4dB66D390D84B41250181982BE  chain=845B  sha256:837cd9c49155acce
  paris     861B  1019a4d31a3d9b3c  differs
  shanghai  845B  2d8ed2418b3a2afc  differs
  cancun    845B  a40a0c7826a5ac73  differs
  prague    845B  837cd9c49155acce  IDENTICAL to 1952
  osaka     845B  e6f11d3bdd5efc25  differs

## ExplorerPassportNFT 0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2  chain=2863B  sha256:30f9ee8ab02a1292
  paris     2863B  30f9ee8ab02a1292  IDENTICAL to 1952
  shanghai  2781B  85e09acae4817b95  differs
  cancun    2746B  0323b17252b77414  differs
  prague    2746B  d70d5bbeac17820c  differs
  osaka     2746B  6d15836aec367bb0  differs

## VagroBadges 0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752  chain=5727B  sha256:4404d896079ec66f
  paris     5727B  4404d896079ec66f  IDENTICAL to 1952
  shanghai  5607B  2744549538975a46  differs
  cancun    5569B  2fecfdb728bfae43  differs
  prague    5569B  10067db456cc5c69  differs
  osaka     5569B  2215caab524adab8  differs

## VagroSeason 0xd02f9A54185eAf0706719169077d79649a068Ab4  chain=3321B  sha256:19044e2e3257022f
  paris     3321B  19044e2e3257022f  IDENTICAL to 1952
  shanghai  3269B  901778c3424c41bd  differs
  cancun    3247B  dea0545ff5b228d2  differs
  prague    3247B  70d5d5bcee4b505d  differs
  osaka     3247B  a7eed902cbd504a1  differs
```

Read it this way: three of the four are the `paris` build byte for byte, and the passport is the `prague` build byte for byte. The
only thing that differs about the passport is the target its scratch deploy script happened to use, and that script is replaced by
`ops/chain/deploy-contracts.mjs`, which pins `paris`.

### The file history, against the deploy time

The deploy transactions above are timestamped 2026-12-31T08:07Z to 08:08Z. Every commit that has ever touched the four sources,
newest first:

```
contracts/ExplorerPassport.sol
  05154201  2026-12-01T11:31:14+05:30  Voice: one global room, TURN relays, full-volume mixing; hide practice offer buttons
  c0d8f399  2026-12-01T02:41:51+05:30  Add X Layer passport path: contract, wallet client, RPC proxy (deployment pending)
contracts/ExplorerPassportNFT.sol
  976d8942  2026-12-01T22:37:24+05:30  Passport NFT (VXPASS) live + in-game wiring, explorer roadmap, VAGRO coin CA placeholder
contracts/VagroBadges.sol
  2e106e89  2026-12-03T00:58:22+05:30  Contracts: VagroBadges (soulbound, server-attested) and VagroTokenFactory
contracts/VagroSeason.sol
  eb55a50a  2026-12-03T02:29:31+05:30  Season record contract (VagroSeason) integration: server checkpoint attestation and publish
```

No commit touching any of the four post-dates the deploy. The newest is 2026-12-03, twenty-eight days before it.
