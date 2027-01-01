# Token factories on X Layer mainnet (chain 196)

Two factories, both deployed from the same wallet on 1 Jan 2027. The **taxed** one is the current shape;
the plain one below it was deployed first and is superseded, kept here because its source is what Sourcify
verified for the addresses on chain.

## The taxed factory (current shape): 2% on every transfer, all of it to the token's creator

| what | address | tx | block | gas |
| --- | --- | --- | --- | --- |
| TaxTokenFactory | `0xbfb2251bbfd5f57dce300629d1a37e926bc1d2d5` | `0x5d966dae4462b16be2e68f01b977377bd8de10c7b57b7c21cb9d110bf6468670` | 80,055,737 | 1,541,087 |
| VagroTaxToken "Vagro Tax Test" (VGTTAX) created through it | `0x36e17241c9f9e96d513306176a104863e8ec36b9` | `0x82af67e7a55cb6f77bbf8a5c3a04ca4d0676d389313ba74a393035d9102eb4bc` | 80,055,743 | 842,487 |

Both deploys together cost **0.00007150722 OKB** (71,507,220,000,000 wei), which is the wallet's balance change.
Source: `contracts/VagroTaxToken.sol`, `contracts/TaxTokenFactory.sol`. Verified on Sourcify with an exact
match on creation and runtime: `GET https://sourcify.dev/server/v2/contract/196/0xbfb2251bbfd5f57dce300629d1a37e926bc1d2d5`
and `.../196/0x36e17241c9f9e96d513306176a104863e8ec36b9`.

### How the tax works

- `TAX_BPS = 200` (2%), `taxOn(value) = value * 200 / 10_000`, rounded down.
- **Received is never the amount sent.** A transfer of `value` credits the recipient `value - taxOn(value)`
  and credits the creator `taxOn(value)`. A caller must read the received amount from `balanceOf` before and
  after, or from the two `Transfer` events, and must never assume received equals sent. Any integration that
  credits an internal balance from the nominal amount will over-credit by 2% and eventually fail.
- The tax is charged on `transfer` and `transferFrom`, in both directions, and on transfers to and from a
  pool. The mint at construction is exempt: the creator receives the whole supply, one `Transfer` from
  `address(0)`, no tax event.
- The creator is recorded at creation and is `immutable`. There is no setter, no owner and no role that can
  redirect the tax, and the factory holds no power over a token after it is created.
- A creator that is a contract which reverts on calls and rejects ETH **cannot brick the token**: the tax is
  an internal balance update inside the token, never a call to the creator. Proven in the tests with
  `contracts/test/RevertingCreator.sol`, which rejects every incoming call and every ETH transfer, creates a
  token through the factory, and still receives its 2% as holders transfer.
- Rounding: transfers below 50 wei move whole, because the tax floors to 0.

### Not the only token with a tax - and the difference matters

`EmberToken` in `ember-launchpad/` also has an optional transfer tax, but it **exempts the v4 PoolManager and the
locker**, so a launch pool trades untaxed and the tax applies wallet to wallet only. `VagroTaxToken` exempts
nothing: its tax is charged on every transfer, including transfers to and from a pool. That is the whole reason
one can be pooled and the other cannot.

### The pool constraint (for the launchpad)

A 2% fee-on-transfer token cannot be quoted on nominal amounts in a Uniswap v4 pool. Read from
`PoolManager.sync` / `settle` / `take` in v4-core:

- `sync(currency)` snapshots the pool's actual balance (`currency.balanceOfSelf()`), and `settle()` credits
  `reservesNow - reservesBefore`, i.e. **what actually arrived**. If a swapper sends `amountIn` of a taxed
  token, the pool is credited `amountIn - tax` while the swap's delta is `amountIn`, so the delta is left
  partly unsettled and the unlock closes with `CurrencyNotSettled`. Exact-input swaps revert unless the
  router grosses the input up to `amountIn / 0.98`.
- `take(currency, to, amount)` debits the pool the nominal `amount` and calls `transfer(to, amount)`, so the
  recipient receives `amount - tax`. Exact-output swaps under-deliver by 2%, silently.
- Hooks do not fix this on their own: `beforeSwap` / `afterSwap` see `amountSpecified`, the nominal amount.
  A hook would have to measure actual balance deltas itself.

So the constraint, in one line: **a taxed token can only be pooled by a component that measures what the
pool actually received and what the recipient actually got (gross up on input, quote net on output), and
that says so in its quote.** A pool created with nominal quoting reverts on buys and short-changes on sells.
If the launchpad does not want to build that, the restriction is that `taxBps` must be 0 for anything that
gets a pool.

---

# The plain factory (superseded)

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
