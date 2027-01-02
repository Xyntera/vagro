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

The ceiling is on the **total**, not on the hook's slice: `MAX_FEE_BPS` is 500, so the highest total is
**5.00%**, of which the creator keeps **4.95%** - the pool tier takes 5 bps and the hook the other 495.
Anything above 500 is refused at launch rather than clamped.

Three things a creator has to be told before they pick a number:

- **Zero is a choice; anything else below the pool tier is a mistake.** `creatorFeeBps == 0` is a
  free-to-trade coin: the pool tier is the whole cost to the buyer and the creator takes nothing. A non-zero
  total at or below the pool tier reverts at launch with `FeeSplitTooSmall(totalBps, poolBps)` - on the 10,000
  tier (1%) a 300 bps total would send the whole number to the LPs and pay the creator nothing.
- **Above the ceiling is refused, not clamped.** A `creatorFeeBps` above the hook's `MAX_FEE_BPS` (500)
  reverts at launch with `FeeAboveCap(chosen, cap)`, before the token exists. The pad reads the cap from the
  hook's own constant, so the two cannot drift. Without the refusal the hook clamped what it charged to 500
  while `launchOf` and the `Launched` event kept the number that was typed - an immutable record overstating
  the fee forever.
- **Exact-output swaps pay no creator fee.** `beforeSwap` returns early when `amountSpecified >= 0`, so a router
  or aggregator quoting exact-output collects nothing for the creator. The creator's income depends on which
  routers reach the pool.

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

## What the next deploy costs, at 0.02 gwei

Measured, not estimated. The script below was run with `--broadcast` against an anvil fork of X Layer
mainnet at `--with-gas-price 20000000` (0.02 gwei), from this tree, `SALT_SEED=3000000`, and the gas is
summed from the receipts of the eight transactions it sent:

| tx | gas |
| --- | --- |
| NextPadHook (CREATE2, mined salt) | 1,304,862 |
| EmberLocker | 1,339,301 |
| NextPad | 3,459,595 |
| hook.setLaunchpad | 44,139 |
| locker.setLaunchpad | 45,230 |
| launch (token, pool, seed) | 1,738,575 |
| Trader (proof helper contract) | 583,690 |
| proof buy 0.0003 OKB | 231,981 |
| **total** | **8,747,373** |

8,747,373 gas at 0.02 gwei is **0.00017494746 OKB**. The proof buy puts 0.0003 OKB of the wallet into the
pool as seed and is not gas, so a full run needs **0.00047494746 OKB** in the deploy wallet - 0.0005 OKB
with room to spare. The bytecode on chain used 8,623,261 gas for the same eight transactions. What this tree
adds is the fee-cap refusal and the constructor guard: the pad's own deployment grows by 122,307 gas
(3,337,288 -> 3,459,595) and the launch by 1,793 (1,736,782 -> 1,738,575), which is the call that reads the
hook's cap before anything is created. The constructor guard itself costs nothing at launch.

## Deployed (X Layer mainnet, 196) - CURRENT

| what | address |
| --- | --- |
| NextPadHook | `0xEa650aEB190c4abAac64c55071B05f2b60B200c8` |
| EmberLocker (NextPad's own) | `0x49A6f81C97A08A026af9368f7D0d285b142592cE` |
| NextPad | `0xC524A9D5a21506E8B958fd23Fe2d2E04f7279558` |

Deployed 2 Jan 2027 from `0x44c5048F2e0F548894Ae2c2360F00faA08f20867` at 0.04 gwei, 8,581,638 gas of
deploy plus the 0.0003 OKB proof buy:

| what | address | tx | block | gas |
| --- | --- | --- | --- | --- |
| NextPadHook (CREATE2) | `0xEa650aEB190c4abAac64c55071B05f2b60B200c8` | `0xf629850d06d3a4a345bcf6076e8b796a57751852f7a1be20de955a983e012566` | 80,060,482 | 1,305,374 |
| EmberLocker | `0x49A6f81C97A08A026af9368f7D0d285b142592cE` | `0x4dd6f26504940aa79ef5dbb597ec962e6ac698a3ca73c409f5556b003202f5a2` | 80,060,483 | 1,339,301 |
| NextPad | `0xC524A9D5a21506E8B958fd23Fe2d2E04f7279558` | `0x117f048d1db23930fb8479e1301f34d093433a1d6a50fad36afe1bb3586dce1e` | 80,060,483 | 3,337,288 |
| hook.setLaunchpad | - | `0x458518fdfcbce1facc72c6d187f651ec3d0203603c30ef3aa478c8bc73acd3bf` | 80,060,484 | 44,139 |
| locker.setLaunchpad | - | `0x0fd83a57f062748d712ddc945a7217680a8dfb56e3c22f7cdf57da65ebd5141c` | 80,060,484 | 45,230 |
| launch (proof) | token `0x3685bb965e47CCe48efeE1c619435f87849A464F` | `0x4ee78bed9406255050a12489c9ebf79c7c2661e6760235abb91cd34ff4b0c6ac` | 80,060,485 | 1,736,782 |
| proof buy 0.0003 OKB | trader `0x6Dd35c094459f8668f73eF226d8998380df19150` | `0x1d821c569f0ee8b8be9bbca02491aa2041af77314b617b5c171856362c0877f2` | 80,060,486 | 231,457 |

Forge's broadcast file lists those transactions out of nonce order and attaches `contractAddress` to the wrong
hash; the rows are mapped from each receipt's nonce and creation address, not from that file.

**The source in this PR is one revision ahead of the bytecode above.** The four fixes below are in `src/` and not
on chain: the fee-split refusal, the hook-flag assertion after the salt search, the corrected cap docstring and
the `_send` return-value check. The pad is closed to strangers and nothing points at it, so it will be
redeployed once rather than patched by a fourth address tonight.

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
