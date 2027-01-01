# NextPad - a launch with its opening protected

Ember plus a v4 hook. One transaction creates the token, its Uniswap v4 pool against native OKB, a seed
position the creator can never withdraw, and a per-block cap on how much of the seed can leave in the
opening blocks.

## The fee: one number, split - never stacked

The creator picks a total. The buyer pays that total once:

- the pool's tier is the LP slice: **500 hundredths of a bip (0.05%)**, tick spacing 10
- the hook takes **total minus the pool tier**, on top of the input
- defaults, read from the contract so a site cannot stack them: `DEFAULT_POOL_FEE = 500`,
  `DEFAULT_TICK_SPACING = 10`, `DEFAULT_CREATOR_FEE_BPS = 300`

So a 3% coin costs a buyer 3.00%: 5 bps inside the pool for whoever provides liquidity, 295 bps to the
creator. The pool tier is deliberately small because at open the creator's locked seed is the only
liquidity - a high pool tier would pay a position the creator already owns, and would charge the buyer
twice for one number. A stranger who provides liquidity later shares the 5 bps, never the 295.

The hook's own ceiling is 500 bps, so the highest total is 5.05%, of which the creator keeps 5.00%.

## Four things a reader will get wrong if they are not written down

1. **The fee is charged on top of the input, not skimmed from it.** A buyer pays `amountIn + hook slice`
   and receives the output computed for `amountIn`. It is not a cut of the trade.
2. **Exact-output swaps pay no creator fee.** `beforeSwap` returns early when `amountSpecified >= 0`, so
   an aggregator or router that quotes exact-output collects nothing for the creator on those trades.
   Fail-open by design; the creator's income depends on which routers reach the pool.
3. **The cap counts `amount1 > 0`**, i.e. tokens leaving the pool, which assumes the token is `currency1`.
   Every pool this pad makes is `(native, token)`, so it holds; the hook itself is generic and does not
   enforce it.
4. **`claim`'s `_send` ignores the ERC20 return value.** EmberToken reverts on failure so it cannot bite
   this pad, but a token that returns `false` would be recorded as paid. An assumption at the call site.

## The cap

Per pool per block, derived by the pad, never typed: half a percent of the seed (`CAP_START_BPS = 50`).
Full strength for ten blocks, widening every block to double at block 29, gone at thirty. It counts tokens
leaving the pool, so a sell inside a capped block is neither counted nor blocked. The only revert in the
hook is `CapExceeded(allowance, resetsAtBlock)`.

## Fail open

If the fee cannot be taken - the manager holding none of that currency - no fee is recorded and the swap
completes. A creator loses a fee before a trader loses a trade.

## Deploy

`script/DeployNext.s.sol` deploys the hook at a mined CREATE2 address, a locker, the pad, binds both, and
then **launches and buys**, because a deploy that only binds cannot see a pad that deploys and then fails
every launch. Pass `SALT_SEED` to move the salt search: after a real deploy, salt 0 mines the hook address
already on chain and the CREATE2 collides. The addresses it prints are nonce-dependent, so a fork run is
shape only - live addresses come from the broadcast.

## Deployed (X Layer mainnet, 196) - CURRENT

| what | address |
| --- | --- |
| NextPadHook | `0xEa650aEB190c4abAac64c55071B05f2b60B200c8` |
| EmberLocker (NextPad's own) | `0x49A6f81C97A08A026af9368f7D0d285b142592cE` |
| NextPad | `0xC524A9D5a21506E8B958fd23Fe2d2E04f7279558` |

This is the pair to point at. It carries the currency-order assertion at launch and the `_send` return-value
check in `claim`.

### Superseded, still on chain, do not point at them

| what | address | why it is superseded |
| --- | --- | --- |
| NextPad (first) | `0x6bc33EE9c8fa19110d500Eae15120A6EFe2c3Fdb` | its fee stacked: a 3% pool tier plus a 1% hook slice charged the buyer 4% |
| NextPad (second) | `0xd9bA091575995076F6427b8ea96757AF42Cb8158` | the split was right, but it predates the currency-order assertion and the `_send` fix |
| hooks | `0x573655882d7996F729A6B13E60fd5809034dc0c8`, `0x4665E018bFa4C963478e73e4B95E83EFB62bc0C8` | bound once to their own pad; a hook cannot be rebound |
| lockers | `0x8fB7f6C93Eb70727eaEf4dCBc1628FcB17eF3a17`, `0x595393F7083c6766390B69d5b6d37394973B7979` | each bound to its own pad |

The pad gets its own locker: `EmberLocker.setLaunchpad` binds once and reverts on a second call, so a pad
pointed at Ember's locker would deploy and then fail every launch. All three verified on Sourcify
(the hook runtime-only: it is deployed through CREATE2 and Sourcify has no creation bytecode for it).
