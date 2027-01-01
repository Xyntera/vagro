# Vagro contract deployments

Everything the game reads about a chain lives in `chain-config.js`. Every address the server serves comes from the
active chain profile, and the page draws `window.__CHAIN` instead of a literal, so an address never appears without
the chain it belongs to.

Tooling: `ops/chain/deploy-contracts.mjs` compiles and deploys. It pins `solc 0.8.30` and `evmVersion paris` and
prints the settings next to the byte counts, so a build can be checked instead of taken on trust.

## X Layer mainnet (chain 196), 2027-01-01 - the record

Deployed from `0x44c5048F2e0F548894Ae2c2360F00faA08f20867` at nonces 0-3, the wallet's first four transactions on this
chain. `solc 0.8.30`, `evmVersion paris`, optimizer on, runs 200 - the settings `ops/chain/deploy-contracts.mjs` pins.
Every contract was compared with the chain immediately after its deploy and is byte-identical to the local build.

| contract | address | deploy tx | code on 196 | local build |
| --- | --- | --- | --- | --- |
| ExplorerPassport | `0xbD547b406a915f4dB66D390D84B41250181982BE` | `0x00d75c7d872f96b8126d232daa16ca260e902eb723668259b1a7a7a30705c046` | 861 bytes | 861 bytes (`paris`) |
| ExplorerPassportNFT | `0x01B752b00f2Aa81c1C3B23c198b06a511Afbb686` | `0xe3eb9345a93997a5411e45050ff89770d36d8906d1375f9e2ea53e847534b9ce` | 2863 bytes | 2863 bytes |
| VagroBadges | `0xe6968D98878885f3A12f21F0b28f20EA10b5AF1d` | `0x334affa5490a275689667ce885014086f53a012f9500a2a85d0ac2ae9d222a2d` | 5727 bytes | 5727 bytes |
| VagroSeason | `0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2` | `0x1604d1256c35b27702b5769d122cce1e1bb5e599be2303d9408cda1c672e28a8` | 3321 bytes | 3321 bytes |

Owner and deployer `0x44c5048F2e0F548894Ae2c2360F00faA08f20867`. Attestor `0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED`,
derived from `BADGE_ATTESTOR_KEY` rather than chosen, so badge and season claims that production signs keep verifying
against the contracts on this chain. `tokenFactory` stays empty: nothing in the game deploys tokens on X Layer, and an
empty address means "not deployed on this chain", never "use the other chain's".

**Cost.** 0.000076 OKB for all four at 0.02 gwei, about $0.007 at OKB $91.85. The wallet was funded with 0.01 OKB for
this deploy; 0.009924 OKB remains.

**What this changed for players.** Passports and badges minted on Elysium, and the testnet records, stay where they are
and are not migrated - they are records of the chain they were made on. From this deploy on, a passport, a badge claim or
a season record is written on X Layer mainnet, and a player minting their own NFT pays their own gas in OKB. Nothing that
was free became paid; the chain holding the record changed.

**Authority, recorded in the words it happened in.** The standing deploy authority of 3 Dec 2026 is scoped to this
wallet, and whether it carried over to X Layer mainnet was recorded as unconfirmed. What authorised this deploy is the
owner's instruction to move the game to mainnet and his funding of this wallet with OKB for gas. The old grant is not
the authority here and should not be cited as if it were.

## X Layer testnet (chain 1952), 2026-12-31 - the record, with what the chain actually holds

Deployed from the deployer wallet `0x44c5048F2e0F548894Ae2c2360F00faA08f20867`, gas from the OKX faucet (testnet
only, no money). Owner and attestor `0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED`.

| contract | address | deploy tx | code on 1952 | local build |
| --- | --- | --- | --- | --- |
| ExplorerPassport | `0xbD547b406a915f4dB66D390D84B41250181982BE` | `0x5d387ada5785e0fecdb938446bffc2fb0fc9f349b172593bc26e5ffa81741adf` | 845 bytes | 861 bytes (`paris`) |
| ExplorerPassportNFT | `0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2` | `0xc4cf320e832cd4e204c5bc6ff30467f0372330c6143dba57ec68b6e23f267567` | 2863 bytes | 2863 bytes, identical |
| VagroBadges | `0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752` | `0x884d8f729f4153f5285522e79dd584cc5f3a2622ccf4b2375dacc4d69a36750c` | 5727 bytes | 5727 bytes, identical |
| VagroSeason | `0xd02f9A54185eAf0706719169077d79649a068Ab4` | `0xcaaa4288e0e8812eb49dc7bd3c5c4ad363f1c4858cb5d834f134e6dd0f609f30` | 3321 bytes | 3321 bytes, identical |

The passport is the one that differs, and it is not stale. Compiled at `paris` it is 861 bytes; at `prague` it is 845
and **byte-identical to the code on chain**. It was deployed by a scratch script that never set evmVersion, so it took
the compiler default. Same source, different EVM target. It stays: the address is already in the chain profile and in
players' hands, and redeploying buys cosmetic uniformity only. The cause is fixed instead - `ops/chain/deploy-contracts.mjs`
pins the target and prints it.

### Addresses are chain-specific, not strings

Contract addresses derive from sender and nonce, not chain id, so the same wallet at the same nonces produces the same
address string on two different chains, holding two different contracts. Read an address without its chain and you get
the wrong contract with the right string. That is why the server serves addresses only from the active profile.

> **The sources in this tree have since been renamed in comments** (the project name and the chain name in the
> header lines). Solidity embeds a metadata hash of its sources, so rebuilding from today's tree gives the same
> logic with a different bytecode hash. The matrix below was produced from the sources as they were at deploy time.

### The compile matrix, so the byte counts can be checked instead of taken on trust

A reader without solc cannot reproduce "845 on 1952 equals a local build at `prague`". This is the actual output, run on
31 Dec 2026 with `solc 0.8.30+commit.73712a01.Emscripten.clang`, optimizer enabled, runs 200, on the sources in this tree.
The hash is sha256 of the deployed bytecode, first 16 hex characters. `chain` is the code read at the address on 1952.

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

Read it this way: three of the four are the `paris` build byte for byte, and the passport is the `prague` build byte for
byte. The only thing that differs about the passport is the target its scratch deploy script happened to use, and that
script is replaced by `ops/chain/deploy-contracts.mjs`, which pins `paris`.

### The file history, against the deploy time

The deploy transactions above are timestamped 2026-12-31T08:07Z to 08:08Z. Every commit that has ever touched the four
sources, newest first:

```
contracts/ExplorerPassport.sol
  05154201  2026-12-01T11:31:14+05:30  Voice: one global room, TURN relays, full-volume mixing; hide practice offer buttons
  c0d8f399  2026-12-01T02:41:51+05:30  Add passport path: contract, wallet client, RPC proxy (deployment pending)
contracts/ExplorerPassportNFT.sol
  976d8942  2026-12-01T22:37:24+05:30  Passport NFT (VXPASS) live + in-game wiring, explorer roadmap, VAGRO coin CA placeholder
contracts/VagroBadges.sol
  2e106e89  2026-12-03T00:58:22+05:30  Contracts: VagroBadges (soulbound, server-attested) and VagroTokenFactory
contracts/VagroSeason.sol
  eb55a50a  2026-12-03T02:29:31+05:30  Season record contract (VagroSeason) integration: server checkpoint attestation and publish
```

No commit touching any of the four post-dates the deploy. The newest is 2026-12-03, twenty-eight days before it.

## Deploying a new chain

1. `node ops/chain/deploy-contracts.mjs` with the deployer key in the environment (never printed).
2. Copy the four addresses into the matching profile in `chain-config.js` and commit.
3. Point `VAGRO_CHAIN` at that profile on the server, deploy, and check the site's chain strip reads the same chain.
