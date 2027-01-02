# Everything live on X Layer (chain 196)

One page, so nobody has to reconstruct the chain from PR bodies at 3am. Every row is an address that exists on chain 196
today, with what it is, the transaction that created it and the block it landed in. Three states only:

- **LIVE** - point at it. It is what the product uses.
- **SUPERSEDED** - still on chain, still callable, **do not point at it**. The row says what replaced it and why.
- **TEST ARTEFACT** - a proof, a fixture or a token with no market. Real code, no product behind it.

`ops/chain/mainnet-doc-check.mjs` holds this page to the chain: every row must have code, every `0x` address that appears in
`chain-config.js` or in the pages must appear here. Run it with `node ops/chain/mainnet-doc-check.mjs`.

Deployment wallet for everything we deployed: `0x44c5048F2e0F548894Ae2c2360F00faA08f20867`.

## The game - LIVE

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| ExplorerPassport | `0xbD547b406a915f4dB66D390D84B41250181982BE` | LIVE | `0x00d75c7d872f96b8126d232daa16ca260e902eb723668259b1a7a7a30705c046` | 80022981 | soulbound explorer passport |
| ExplorerPassportNFT | `0x01B752b00f2Aa81c1C3B23c198b06a511Afbb686` | LIVE | `0xe3eb9345a93997a5411e45050ff89770d36d8906d1375f9e2ea53e847534b9ce` | 80022989 | the passport's NFT half |
| VagroBadges | `0xe6968D98878885f3A12f21F0b28f20EA10b5AF1d` | LIVE | `0x334affa5490a275689667ce885014086f53a012f9500a2a85d0ac2ae9d222a2d` | 80022995 | badge 1 ENABLED; attestor `0x6e2dAa6d13DAd56aFD541967dA60a3079a0a3DED` |
| VagroSeason | `0x035a3Ee07F2D587BfE4fE60be5D8bb6463d064e2` | LIVE | `0x1604d1256c35b27702b5769d122cce1e1bb5e599be2303d9408cda1c672e28a8` | 80023004 | season 1 ranks |
| VagroPQClaims | `0x62d1aDA02FE856FbA2f18cC9c5C200eA35E0f556` | LIVE | `0x4f3363d9e8dacf3183ac14185fa4e436d3527362d34836582979d6effa8d971c` | 80029164 | post-quantum claim |

## The Ember launchpad - LIVE

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| EmberLaunchpad | `0x343B8C8930c7Bd955fA4B045C690D75e73236076` | LIVE | `0x51a21953e139a7084aa08ed1fb5cf6c0304afca5f7eac22b05841dd7a95d19ba` | 80055951 | the pad the /ember page calls |
| EmberLocker | `0x569e75cb9238dA74Ecc87A1152237C4730b132EF` | LIVE | `0xf15556892298b36c903ab1c2a9a21795222c21642da025ce3f13ebca5d88308b` | 80055951 | bound to EmberLaunchpad by `0xb512cbe9fac235dc6698e65c5eb7cc8b057866e17dd32599a0cf839f8a1b6927` |
| EMBER token | `0xa06A3b3015986B5a4acC0245d9298D6f10A2CD56` | LIVE | `0x5b18601ea01fa7bd8304671eb3d8e55442b2bafe34bf829e38396e021997bc9c` | 80055952 | the launch's coin; poolId `0x404b7b96426d6bce74a0bc7688ea699d22a04f164b997fb011169cfc48508bed` |

## The NextPad - LIVE

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| NextPad | `0xC524A9D5a21506E8B958fd23Fe2d2E04f7279558` | LIVE | `0x117f048d1db23930fb8479e1301f34d093433a1d6a50fad36afe1bb3586dce1e` | 80060483 | the pad that does not stack the fee |
| NextPadHook | `0xEa650aEB190c4abAac64c55071B05f2b60B200c8` | LIVE | `0xf629850d06d3a4a345bcf6076e8b796a57751852f7a1be20de955a983e012566` | 80060482 | bound to NextPad by `0x458518fdfcbce1facc72c6d187f651ec3d0203603c30ef3aa478c8bc73acd3bf` |
| EmberLocker (NextPad's own) | `0x49A6f81C97A08A026af9368f7D0d285b142592cE` | LIVE | `0x4dd6f26504940aa79ef5dbb597ec962e6ac698a3ca73c409f5556b003202f5a2` | 80060483 | bound by `0x0fd83a57f062748d712ddc945a7217680a8dfb56e3c22f7cdf57da65ebd5141c` |

**A bind is one-shot.** `setLaunchpad` reverts on a second call, and a hook cannot be rebound at all. That is why each pad has
its own locker and hook, and why a pad pointed at another pad's locker would deploy and then fail every launch.

## The token factory - LIVE, and its proof token - TEST ARTEFACT

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| TokenFactory | `0x4d10adb784c66abcaf28bf495196c093b2dae535` | LIVE | `0x40842109a6a5c094a44c6194514dece72d5f93bd19a7e7ba5836b739b1243c92` | 80055294 | no owner, no fee |
| Vagro Test (VGTEST) | `0xb8caaa5ea2e19b608aba413b8a374622587d5385` | TEST ARTEFACT | created by TokenFactory (its receipt does not name the token; the factory's deploy tx is above) | 80055295 | proof the factory works; no pool, no liquidity, not a coin |
| NextPad proof token | `0x3685bb965e47CCe48efeE1c619435f87849A464F` | TEST ARTEFACT | `0x4ee78bed9406255050a12489c9ebf79c7c2661e6760235abb91cd34ff4b0c6ac` | 80060485 | the NextPad's own proof launch, bought with 0.0003 OKB |

## SUPERSEDED - on chain, do not point at them

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| NextPad (first) | `0x6bc33EE9c8fa19110d500Eae15120A6EFe2c3Fdb` | SUPERSEDED | `0x81e805f70356c6ed4aa9714e4c604e226dc76cdecbfe8aca23d93086b7b338be` | 80060151 | its fee stacked: a 3% pool tier plus a 1% hook slice charged the buyer 4% on a coin it called 3% |
| NextPad (second) | `0xd9bA091575995076F6427b8ea96757AF42Cb8158` | SUPERSEDED | `0x766d16a99917154dab1dadc2b850c51874c1e879aa30f2275e00764618618f4d` | 80060394 | the split was right, but it predates the currency-order assertion and the `_send` fix |
| hook (first) | `0x573655882d7996F729A6B13E60fd5809034dc0c8` | SUPERSEDED | CREATE2 in a deploy tx in block 80060150; no receipt names it | 80060150 | bound once to the first pad; a hook cannot be rebound |
| hook (second) | `0x4665E018bFa4C963478e73e4B95E83EFB62bc0C8` | SUPERSEDED | CREATE2 in a deploy tx in block 80060392; no receipt names it | 80060392 | bound once to the second pad |
| locker (first) | `0x8fB7f6C93Eb70727eaEf4dCBc1628FcB17eF3a17` | SUPERSEDED | `0x1ee96e0fb34f3c092050d6aadccda52026d8fb2b76afa666c8b43fd5e94f5d7c` | 80060151 | bound to the first pad |
| locker (second) | `0x595393F7083c6766390B69d5b6d37394973B7979` | SUPERSEDED | `0xaf3e81a9c0615ddb960847ae7746c602180f44fc994d272aecb00d7e40957889` | 80060393 | bound to the second pad |

## The coin - LIVE, and not ours to change

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| Vagro (VAGRO) | `0x5e8c57ab8dcd6aa95201e294853e8b718293e3a1` | LIVE | created inside a launcher call; no top-level transaction in its block names it | 80008676 | the coin the strip and the launch link use; `chain-config.js` holds it once, in TOKEN_ADDRESS, and the launcher is built from it. All 84 receipts in block 80,008,676 were fetched and none has this address as its `contractAddress`, so it was created by a call the launcher made, not by a transaction sent to it |

## Not ours - Uniswap v4 infrastructure on chain 196 that our pads point at

| name | address | state | tx | block | notes |
| --- | --- | --- | --- | --- | --- |
| PoolManager | `0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32` | LIVE | third-party deployment | 46106392 | every pool our pads create lives here |
| StateView | `0x76Fd297e2D437cd7f76d50F01AfE6160f86e9990` | LIVE | third-party deployment | 46106407 | reads pool state |
| Quoter | `0x8928074CA1b241D8Ec02815881c1Af11E8bC5219` | LIVE | third-party deployment | 46106405 | the /ember page's quotes |
| Universal Router | `0x1cd182C94fcF42277B80DBB9060F88024809E61E` | LIVE | `0x61103ae5b7e3e5c5c6843e8bd98e839c0af4277640233107fb75925df6069d33` | 70914540 | swaps |

## How the chain reads in this page were checked

Every block in the tables above was found by binary-searching chain 196 for the first block where `eth_getCode` answers for the
address, then matching that block's receipts for one whose `contractAddress` is the address - not copied from a broadcast file.

The node has to be answering about the past for that to mean anything, so the search was controlled on a contract whose creation
block the page already names: `TokenFactory` has no code at block 80,055,293 and 6,310 bytes at 80,055,294, which is the block in its
row. A node answering about the present would return code at both, or at neither.

## What the game's own config names

`chain-config.js` is the server's source for these; the page draws `window.__CHAIN` rather than a literal, so an address never
appears without the chain it belongs to. `contracts/DEPLOY.md` holds the longer record of the game's own deploys, including the
claim-path transactions.
