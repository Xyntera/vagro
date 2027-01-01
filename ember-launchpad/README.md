# Ember - a launchpad on X Layer

One transaction creates a coin and its market: the token, its Uniswap v4 pool against native OKB, and a
seed position the creator can never withdraw. The creator earns the pool fee on that position; there is no
protocol fee and no owner.

## Contracts

- `src/EmberToken.sol` - OpenZeppelin v5 ERC-20, fixed supply minted once, ERC-7572 `contractURI`, no owner,
  no mint, no pause, no upgrade. An optional transfer tax exists for other launches (immutable rate and
  recipient, charged on transfers only, never on the mint). Ember itself is untaxed.
- `src/EmberLocker.sol` - owns each launch's position inside the PoolManager. It has no function that
  removes liquidity, moves a position, or transfers anything except accrued fees. `claim(poolId)` sends
  the accrued fees to the launch's fee recipient and can be called by anyone; the money only ever goes to
  the fee recipient. Fees are never pushed inside a swap, so a fee recipient that reverts on receive cannot
  brick its own market.
- `src/EmberLaunchpad.sol` - `launch()` deploys the token, initializes the pool at the opening FDV, seeds one
  one-sided position from the bottom of the tick range up to the opening price, sends the unseeded supply to
  the creator, records creator/token/pool/fee/recipient, and emits `TokenLaunched`. No fee, no owner. Closed
  to strangers until `openForever()`, which cannot be undone.

## The fee

The creator's 3% is the pool's static LP fee (30,000 hundredths of a bip). v4 accepts any static fee below
1,000,000, so no hook is needed and there is no dynamic-fee machinery. Because it is an LP fee, anyone who
adds liquidity to the pool shares it pro rata - at launch the creator's position is the only liquidity, so
the creator earns all of it, and a stranger joining later earning a share is the pool working correctly.
A buyer sees the fee in the swap quote, never only in their balance afterwards.

## Not the only token with a tax - and the difference matters

`EmberToken`'s optional tax exempts the v4 PoolManager and the locker, so a launch pool trades **untaxed** and
the tax applies wallet to wallet only. The `VagroTaxToken` in `contracts/TOKEN-FACTORY.md` is the opposite: its
tax is charged on **every** transfer, including transfers to and from a pool, which is why it cannot be pooled
with nominal quoting at all. A reader who takes one model to the other builds the wrong thing.

## Two decisions, recorded rather than implied

1. **No punitive launch fee.** Montra charges 99% on buys for the first seconds. We do not: it makes the
   opening minute tradeable only by bots.
2. **No protocol fee.** We take nothing. The creator's earnings are the pool fee on their own locked
   position; Montra takes 0.4% of every trade and runs a fee market, a buyback and staking on it.

## Tests

```bash
forge test    # 13 tests, against a real Uniswap v4 PoolManager
```

## Deploy

See `DEPLOY.md`. The whole deploy was dry-run against a fork of X Layer mainnet.
