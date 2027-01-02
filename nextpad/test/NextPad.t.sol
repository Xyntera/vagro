// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Position} from "@uniswap/v4-core/src/libraries/Position.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {EmberToken} from "../src/EmberToken.sol";
import {EmberLocker} from "../src/EmberLocker.sol";
import {NextPad} from "../src/NextPad.sol";
import {NextPadHook} from "../src/NextPadHook.sol";

contract Trader {
    IPoolManager public immutable pm;
    constructor(IPoolManager pm_) { pm = pm_; }

    /// @dev Settles the input before the swap, so the manager holds the currency when the hook runs.
    function buy(PoolKey calldata key, uint256 amountIn, address to) external payable returns (uint256) {
        return abi.decode(pm.unlock(abi.encode(key, amountIn, to, false, false)), (uint256));
    }

    /// @dev Pays after the swap, the way a router does it: the manager holds nothing when the hook runs,
    /// so the hook cannot take its fee and must let the swap through anyway.
    function buyWithLateSettle(PoolKey calldata key, uint256 amountIn, address to) external payable returns (uint256) {
        return abi.decode(pm.unlock(abi.encode(key, amountIn, to, true, false)), (uint256));
    }

    /// @dev Sells the token back into the pool for the quote asset. Tokens must already sit here.
    function sell(PoolKey calldata key, uint256 amountIn, address to) external returns (uint256) {
        return abi.decode(pm.unlock(abi.encode(key, amountIn, to, false, true)), (uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(pm), "only pm");
        (PoolKey memory key, uint256 amountIn, address to, bool late, bool selling) =
            abi.decode(data, (PoolKey, uint256, address, bool, bool));
        if (selling) {
            pm.sync(key.currency1);
            IERC20(Currency.unwrap(key.currency1)).transfer(address(pm), amountIn);
            pm.settle();
            BalanceDelta d = pm.swap(
                key,
                IPoolManager.SwapParams({zeroForOne: false, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: TickMath.MAX_SQRT_PRICE - 1}),
                ""
            );
            uint256 got = uint256(uint128(d.amount0()));
            pm.take(key.currency0, to, got);
            return abi.encode(got);
        }
        uint256 paid;
        if (!late) {
            pm.settle{value: amountIn}();
            paid = amountIn;
        }
        BalanceDelta delta = pm.swap(
            key,
            IPoolManager.SwapParams({zeroForOne: true, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: 4295128740}),
            ""
        );
        if (delta.amount0() < 0) {
            uint256 owed = uint256(uint128(-delta.amount0()));
            if (owed > paid) pm.settle{value: owed - paid}();
        }
        uint256 out;
        if (delta.amount1() > 0) {
            out = uint256(uint128(delta.amount1()));
            pm.take(key.currency1, to, out);
        }
        return abi.encode(out);
    }

    receive() external payable {}
}

/// @dev A fee recipient that refuses money, which is the case that would brick a pool if the hook pushed.
contract Refuses {
    receive() external payable { revert("no"); }
    function onERC20(address) external pure { revert("no"); }
}

contract NextPadTest is Test {
    using PoolIdLibrary for PoolKey;

    PoolManager pm;
    EmberLocker locker;
    NextPadHook hook;
    NextPad pad;
    Trader trader;

    address creator = address(0xC0FFEE);
    address buyer2 = address(0xB0B);
    uint256 constant SUPPLY = 1_000_000_000e18;

    function setUp() public {
        pm = new PoolManager(address(this));
        locker = new EmberLocker(IPoolManager(address(pm)));
        hook = _deployHook();
        pad = new NextPad(IPoolManager(address(pm)), locker, hook);
        vm.prank(DEFAULT_SENDER, DEFAULT_SENDER);
        hook.setLaunchpad(address(pad));
        locker.setLaunchpad(address(pad));
        trader = new Trader(IPoolManager(address(pm)));
        vm.deal(address(trader), 1000 ether);
        pad.setAllowed(creator, true);
        pad.setAllowed(buyer2, true);
    }

    /// @dev The hook must sit at an address carrying exactly the flags it implements: beforeSwap (0x80),
    /// beforeSwapReturnDelta (0x08) and afterSwap (0x40), which are bits 0xC8 of the address.
    function _deployHook() internal returns (NextPadHook h) {
        bytes memory code = abi.encodePacked(type(NextPadHook).creationCode, abi.encode(address(pm)));
        bytes32 hash = keccak256(code);
        for (uint256 i = 0; i < 200_000; i++) {
            bytes32 salt = bytes32(i);
            address predicted = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, hash)))));
            if (uint160(predicted) & 0x3FFF == 0xC8) {
                h = new NextPadHook{salt: salt}(IPoolManager(address(pm)));
                assertEq(address(h), predicted);
                return h;
            }
        }
        revert("no salt");
    }

    function _params(uint256 seedTokens, uint16 creatorFeeBps, address feeRecipient)
        internal
        view
        returns (NextPad.LaunchParams memory p)
    {
        p = NextPad.LaunchParams({
            name: "Next Coin", symbol: "NXT", supply: SUPPLY, contractURI: "ipfs://nxt",
            fee: 500, tickSpacing: 10, seedTokens: seedTokens, openingFdv: 10e18,
            taxBps: 0, creatorFeeBps: creatorFeeBps,
            taxRecipient: address(0), feeRecipient: feeRecipient,
            passportId: keccak256("passport-1"), placeId: keccak256("kochi"), handle: keccak256("nxt")
        });
    }

    function _launch(uint256 seed, uint16 feeBps, address feeRecipient) internal returns (address token, bytes32 poolId) {
        vm.prank(creator);
        return pad.launch(_params(seed, feeBps, feeRecipient));
    }

    function _key(address token) internal view returns (PoolKey memory) {
        return PoolKey(Currency.wrap(address(0)), Currency.wrap(token), 500, 10, IHooks(address(hook)));
    }

    // ------------------------------------------------------------- launch

    function test_constructing_against_an_address_with_no_code_reverts() public {
        // A pad built against a codeless hook or locker reverts on every launch with a bare decode failure
        // and can never be fixed, so the constructor is the only place that can name the problem.
        vm.expectRevert(abi.encodeWithSelector(NextPad.BadHookAddress.selector, address(0xBEEF)));
        new NextPad(IPoolManager(address(pm)), locker, NextPadHook(payable(address(0xBEEF))));

        vm.expectRevert(abi.encodeWithSelector(NextPad.BadLockerAddress.selector, address(0xBEEF)));
        new NextPad(IPoolManager(address(pm)), EmberLocker(payable(address(0xBEEF))), hook);

        vm.expectRevert(abi.encodeWithSelector(NextPad.BadPoolManagerAddress.selector, address(0xBEEF)));
        new NextPad(IPoolManager(address(0xBEEF)), locker, hook);

        // The real ones still construct.
        NextPad fresh = new NextPad(IPoolManager(address(pm)), locker, hook);
        assertEq(address(fresh.hook()), address(hook));
        assertEq(address(fresh.locker()), address(locker));
    }

    function test_launch_records_the_game_fields() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        NextPad.Launch memory l = pad.launchOf(poolId);
        assertEq(l.token, token);
        assertEq(l.passportId, keccak256("passport-1"));
        assertEq(l.placeId, keccak256("kochi"));
        assertEq(l.handle, keccak256("nxt"));

        (address c, address fr, uint16 feeBps, uint64 launchBlock, uint128 capStart, bytes32 pass, bytes32 place, bytes32 handle) =
            hook.launchOf(poolId);
        assertEq(c, creator);
        assertEq(fr, creator);
        assertEq(feeBps, 295); // 300 total less the 5 bps pool tier
        assertEq(launchBlock, block.number);
        assertEq(capStart, uint128((SUPPLY * 50) / 10_000), "cap is derived from the seed");
        assertEq(pass, keccak256("passport-1"));
        assertEq(place, keccak256("kochi"));
        assertEq(handle, keccak256("nxt"));

        NextPad.Launch[] memory forPlace = pad.launchesForPlace(keccak256("kochi"));
        assertEq(forPlace.length, 1, "the game can find coins by place");
    }

    function test_cap_too_small_reverts_before_a_pool_exists() public {
        // A seed so small against the FDV that a block's share is under ten of the site's smallest trades.
        NextPad.LaunchParams memory p = _params(SUPPLY, 100, creator);
        p.seedTokens = 1e15; // 0.001 tokens seeded
        vm.prank(creator);
        vm.expectRevert();
        pad.launch(p);
        assertEq(pad.launchCount(), 0, "no pool was created");
    }

    // ------------------------------------------------------------- the cap

    function test_first_buy_that_would_take_the_opening_is_refused() public {
        (address token,) = _launch(SUPPLY, 300, creator);
        PoolKey memory key = _key(token);
        // 1 OKB against a 10 OKB opening takes about a tenth of the supply; the block allows half a percent.
        vm.expectRevert();
        trader.buy{value: 1 ether}(key, 1 ether, buyer2);
    }

    function test_two_buyers_in_one_block_share_the_cap() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        PoolKey memory key = _key(token);

        trader.buy{value: 0.03 ether}(key, 0.03 ether, buyer2);
        uint256 used = hook.boughtThisBlock(poolId);
        assertGt(used, 0, "the first buy counted against the block");

        // A second buyer in the same block is capped by what is left, not by a per-address limit.
        vm.expectRevert();
        trader.buy{value: 0.03 ether}(key, 0.03 ether, address(0xCAFE));
    }

    function test_cap_is_gone_after_the_window() public {
        (address token,) = _launch(SUPPLY, 300, creator);
        PoolKey memory key = _key(token);
        vm.roll(block.number + 30);
        uint256 out = trader.buy{value: 1 ether}(key, 1 ether, buyer2);
        assertGt(out, 0, "after 30 blocks a large buy goes through");
    }

    function test_cap_decays_between_blocks() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        uint256 at0 = hook.capAt(poolId, block.number);
        uint256 at9 = hook.capAt(poolId, block.number + 9);
        uint256 at20 = hook.capAt(poolId, block.number + 20);
        uint256 at30 = hook.capAt(poolId, block.number + 30);
        assertEq(at9, at0, "full strength for the first ten blocks");
        assertGt(at20, at0, "widening after that");
        // The window widens by a twentieth of the starting cap every block and stops at twice that cap on
        // the last capped block - it does not run out to the whole seed. Pinned so the arithmetic and the
        // docstring above it cannot drift apart again.
        assertEq(hook.capAt(poolId, block.number + 10), (at0 * 21) / 20, "a twentieth wider on the first decaying block");
        assertEq(hook.capAt(poolId, block.number + 29), at0 * 2, "exactly twice the starting cap on block 29");
        assertEq(at30, type(uint256).max, "gone at thirty");
    }

    // ------------------------------------------------------------- fees

    function test_creator_fee_accrues_in_the_hook_and_anyone_can_claim() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        trader.buy{value: 0.03 ether}(_key(token), 0.03 ether, buyer2);

        uint256 accrued = hook.accrued(poolId, address(0));
        assertGt(accrued, 0, "fee accrued in the quote asset, in the hook");

        uint256 before = creator.balance;
        vm.prank(address(0xDEAD)); // a stranger runs the claim
        (uint256 a0,) = hook.claim(poolId);
        assertEq(a0, accrued, "the claim paid what had accrued");
        assertEq(creator.balance - before, accrued, "and it went to the fee recipient");
        assertEq(hook.accrued(poolId, address(0)), 0, "nothing left accrued");
    }

    function test_a_recipient_that_refuses_money_does_not_brick_the_pool() public {
        Refuses refusing = new Refuses();
        (address token, bytes32 poolId) = _launch(SUPPLY, 100, address(refusing));

        uint256 out = trader.buy{value: 0.03 ether}(_key(token), 0.03 ether, buyer2);
        assertGt(out, 0, "the swap went through even though the recipient refuses money");

        uint256 accrued = hook.accrued(poolId, address(0));
        (uint256 a0,) = hook.claim(poolId);
        assertEq(a0, 0, "the claim did not pay a refusing recipient");
        assertEq(hook.accrued(poolId, address(0)), accrued, "and the fees are still there for them");
    }

    function test_launch_refuses_a_total_that_pays_the_creator_nothing() public {
        // The 10,000 tier is 1%: a 300 bps total would go entirely to the LPs and pay the creator nothing.
        NextPad.LaunchParams memory p = _params(SUPPLY, 50, creator);
        p.fee = 10_000;
        p.tickSpacing = 200;
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(NextPad.FeeSplitTooSmall.selector, uint16(50), uint16(100)));
        pad.launch(p);
    }

    function test_launch_refuses_a_fee_above_the_hooks_cap() public {
        // The hook clamps what it stores to MAX_FEE_BPS, so a larger number would be charged as the cap while
        // launchOf and the Launched event kept the number that was typed: a permanent overstatement on an
        // immutable record, in the one figure a creator reads back. The launch is refused with both numbers.
        NextPad.LaunchParams memory p = _params(SUPPLY, 2000, creator);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(NextPad.FeeAboveCap.selector, uint16(2000), hook.MAX_FEE_BPS()));
        pad.launch(p);

        // One over the cap is refused too, so the boundary is the hook's constant and not a round number.
        p = _params(SUPPLY, 501, creator);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(NextPad.FeeAboveCap.selector, uint16(501), hook.MAX_FEE_BPS()));
        pad.launch(p);
    }

    function test_the_cap_itself_is_accepted_and_charged_in_full() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 500, creator);
        (,, uint16 hookFeeBps,,,,,) = hook.launchOf(poolId);
        assertEq(hookFeeBps, 495, "500 total less the 5 bps pool tier, stored in full");
        assertEq(pad.launchOf(poolId).creatorFeeBps, 500, "the record says the number that was charged");

        trader.buy{value: 0.03 ether}(_key(token), 0.03 ether, buyer2);
        assertEq(hook.accrued(poolId, address(0)), (0.03 ether * 495) / 10_000, "the hook took its whole slice");
    }

    function test_a_zero_fee_launch_is_allowed_and_accrues_nothing() public {
        // Free to trade on purpose: the pool tier is the whole cost to the buyer and the creator takes nothing.
        (address token, bytes32 poolId) = _launch(SUPPLY, 0, creator);
        (,, uint16 hookFeeBps,,,,,) = hook.launchOf(poolId);
        assertEq(hookFeeBps, 0, "the hook takes nothing");

        uint256 out = trader.buy{value: 0.03 ether}(_key(token), 0.03 ether, buyer2);
        assertGt(out, 0, "the swap still works");
        assertEq(hook.accrued(poolId, address(0)), 0, "nothing accrued in the quote asset");
        assertEq(address(hook).balance, 0, "and the hook holds nothing");
    }

    function test_swaps_work_at_the_smallest_legal_total() public {
        // 6 bps total on the 500 tier: 5 for the pool, 1 for the creator. The boundary that still pays them.
        (address token,) = _launch(SUPPLY, 6, creator);
        uint256 out = trader.buy{value: 0.03 ether}(_key(token), 0.03 ether, buyer2);
        assertGt(out, 0);
    }

    /// @dev The manager holds no quote asset at hook time, so the fee cannot be taken. The swap must still
    /// complete, with no fee recorded and the buyer's tokens arriving.
    function test_swap_completes_when_the_fee_cannot_be_taken() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        uint256 out = trader.buyWithLateSettle{value: 0.03 ether}(_key(token), 0.03 ether, buyer2);
        assertGt(out, 0, "the swap went through");
        assertEq(hook.accrued(poolId, address(0)), 0, "no fee was taken, and none was recorded");
        assertEq(IERC20(token).balanceOf(buyer2), out, "the buyer got the tokens");
    }

    /// @dev Delta accounting: what the buyer paid, what the hook took, and what the pool kept must add up.
    function test_deltas_add_up_across_a_fee_swap() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        uint256 tokensBefore = IERC20(token).balanceOf(address(pm));
        uint256 amountIn = 0.03 ether;
        uint256 out = trader.buy{value: amountIn}(_key(token), amountIn, buyer2);

        uint256 fee = (amountIn * 295) / 10_000;
        assertEq(hook.accrued(poolId, address(0)), fee, "fee is exactly the bps of what was paid");
        assertEq(address(hook).balance, fee, "and the hook holds exactly that");
        assertEq(address(pm).balance, amountIn - fee, "the manager kept the input less the creator fee");
        assertEq(tokensBefore - IERC20(token).balanceOf(address(pm)), out, "the pool released exactly the buyer's tokens");
        assertEq(IERC20(token).balanceOf(buyer2), out, "and the buyer holds exactly that");

        // Claiming moves the hook's balance to the creator and leaves the pool untouched.
        uint256 creatorBefore = creator.balance;
        uint256 pmBefore = address(pm).balance;
        hook.claim(poolId);
        assertEq(creator.balance - creatorBefore, fee, "the creator was paid the fee");
        assertEq(address(hook).balance, 0, "the hook keeps nothing");
        assertEq(address(pm).balance, pmBefore, "the claim did not touch the pool");
    }

    /// @dev A sell inside a capped block: not counted against the cap, not blocked by it, and the creator
    /// earns in the token on the way out the way they earn in the quote asset on the way in.
    function test_a_sell_in_a_capped_block_is_neither_counted_nor_blocked() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        PoolKey memory key = _key(token);
        uint256 got = trader.buy{value: 0.03 ether}(key, 0.03 ether, address(trader));
        uint256 usedBefore = hook.boughtThisBlock(poolId);
        assertGt(usedBefore, 0, "the buy counted against the block");

        uint256 ethOut = trader.sell(key, got / 2, address(trader));
        assertGt(ethOut, 0, "the sell went through inside the capped block");
        assertEq(hook.boughtThisBlock(poolId), usedBefore, "a sell does not count against the cap");

        assertGt(hook.accrued(poolId, address(0)), 0, "quote fee accrued on the buy");
        assertGt(hook.accrued(poolId, token), 0, "token fee accrued on the sell");
    }

    /// @dev Both currencies are claimable, and the claim pays the recipient in both.
    function test_claim_pays_both_currencies() public {
        (address token, bytes32 poolId) = _launch(SUPPLY, 300, creator);
        PoolKey memory key = _key(token);
        uint256 got = trader.buy{value: 0.03 ether}(key, 0.03 ether, address(trader));
        trader.sell(key, got / 2, address(trader));

        uint256 feeQuote = hook.accrued(poolId, address(0));
        uint256 feeToken = hook.accrued(poolId, token);
        assertGt(feeQuote, 0);
        assertGt(feeToken, 0);

        uint256 ethBefore = creator.balance;
        uint256 tokBefore = IERC20(token).balanceOf(creator);
        (uint256 a0, uint256 a1) = hook.claim(poolId);
        assertEq(a0, feeQuote, "paid the quote side");
        assertEq(a1, feeToken, "paid the token side");
        assertEq(creator.balance - ethBefore, feeQuote);
        assertEq(IERC20(token).balanceOf(creator) - tokBefore, feeToken);
        assertEq(hook.accrued(poolId, address(0)), 0);
        assertEq(hook.accrued(poolId, token), 0);
    }
}
