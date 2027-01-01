# Token factory on X Layer mainnet (chain 196)

A plain fixed-supply ERC-20 launcher, modelled on TORQ (`0x97D950bC936036aF1720729215989bEda344CEb4`, Sourcify
`src/TorqToken.sol:TorqToken`, solc 0.8.26): OpenZeppelin ERC20 v5, 18 decimals, the whole supply minted once at
construction to whoever asked for it, plus an ERC-7572 `contractURI`. No owner, no mint after deploy, no pause, no
tax, no proxy, no upgrade path. The factory has no owner and no fee either: a fee or an owner is a thing to trust,
and the point of the reference token is that there is nothing to trust.

This is a second, separate factory from `VagroTokenFactory.sol` (the in-game launcher, which does have an owner and an
optional fee and was deployed on Elysium). Nothing in the game reads this one yet.

## Deployed 1 Jan 2027

| what | address | tx | block | gas |
| --- | --- | --- | --- | --- |
| TokenFactory | `0x4d10adb784c66abcaf28bf495196c093b2dae535` | `0x40842109a6a5c094a44c6194514dece72d5f93bd19a7e7ba5836b739b1243c92` | 80,055,294 | 1,417,688 |
| VagroToken "Vagro Test" (VGTEST), created through it | `0xb8caaa5ea2e19b608aba413b8a374622587d5385` | `0x3a34b30f74c80d152732793dfe99a3251477617a0a23030475a9e54e7510e95f` | 80,055,300 | 741,281 |

Deployer `0x44c5048F2e0F548894Ae2c2360F00faA08f20867`, legacy transactions at 0.03 gwei. Total gas for both:
**0.00006476907 OKB** (64,769,070,000,000 wei), which is the balance change on the deployer wallet, not an estimate.

"Vagro Test" is a proof that the factory works, not a product: 1,000,000,000 supply, `contractURI` set to
`https://www.vagro.xyz`. It has no pool, no liquidity and no market. It must not be mistaken for a real VAGRO coin.

## Reads back from chain (1 Jan 2027)

`name()` "Vagro Test", `symbol()` "VGTEST", `decimals()` 18, `totalSupply()` 1000000000000000000000000000, all of it
held by the deployer, `balanceOf(factory)` 0, `contractURI()` "https://www.vagro.xyz", `tokenCount()` 1,
`idsOfCreator(deployer)` `[0]`. `owner()` and `mint(address,uint256)` revert on both the token and the factory.

## Build

solc 0.8.26+commit.8a97fa7a, optimizer enabled runs 200, `viaIR` true, `evmVersion` cancun, `bytecodeHash` ipfs,
remapping `@openzeppelin/contracts/` -> OpenZeppelin contracts v5.0.2. Runtime sizes: factory 6,310 bytes, token
1,802 bytes.

## Verification

Both verified on Sourcify with an exact match on creation and runtime bytecode, chain 196:
`GET https://sourcify.dev/server/v2/contract/196/0x4d10adb784c66abcaf28bf495196c093b2dae535` and
`.../196/0xb8caaa5ea2e19b608aba413b8a374622587d5385`. Contract identifiers as submitted:
`contracts/TokenFactory.sol:TokenFactory` and `contracts/VagroToken.sol:VagroToken`.

## Using it

`createToken(string name, string symbol, uint256 supply, string contractURI)` mints the whole supply to the caller and
records `(token, creator, name, symbol, supply, contractURI, createdAt)` in `tokenAt(id)` / `allTokens()`, with
`TokenCreated(id, token, creator, name, symbol, supply, contractURI)` emitted. `supply` is in wei units (18 decimals),
so 1,000,000,000 tokens is `1000000000000000000000000000`.
