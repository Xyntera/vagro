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
import {Position} from "@uniswap/v4-core/src/libraries/Position.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {EmberToken} from "../src/EmberToken.sol";
import {EmberLocker} from "../src/EmberLocker.sol";
import {EmberLaunchpad} from "../src/EmberLaunchpad.sol";

/// @dev Buys a token with native OKB: pays currency0 into the pool and takes currency1 out.
contract Trader {
    IPoolManager public immutable pm;

    constructor(IPoolManager pm_) {
        pm = pm_;
    }

    function buy(PoolKey calldata key, uint256 amountIn, address to) external payable returns (uint256 out) {
        return abi.decode(pm.unlock(abi.encode(key, amountIn, to)), (uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(pm), "only pool manager");
        if (abi.decode(data, (uint8)) == 2) {
            (uint8 a, PoolKey memory k, int24 lo, int24 hi, uint128 liq) =
                abi.decode(data, (uint8, PoolKey, int24, int24, uint128));
            a;
            pm.modifyLiquidity(
                k,
                IPoolManager.ModifyLiquidityParams({
                    tickLower: lo,
                    tickUpper: hi,
                    liquidityDelta: -int256(uint256(liq)),
                    salt: bytes32(0)
                }),
                ""
            );
            return abi.encode(uint256(0));
        }
        (PoolKey memory key, uint256 amountIn, address to) = abi.decode(data, (PoolKey, uint256, address));

        BalanceDelta delta = pm.swap(
            key,
            IPoolManager.SwapParams({
                zeroForOne: true,
                amountSpecified: -int256(amountIn),
                sqrtPriceLimitX96: 4295128740
            }),
            ""
        );

        if (delta.amount0() < 0) {
            uint256 owed = uint256(uint128(-delta.amount0()));
            pm.sync(key.currency0);
            pm.settle{value: owed}();
        }
        uint256 out;
        if (delta.amount1() > 0) {
            out = uint256(uint128(delta.amount1()));
            pm.take(key.currency1, to, out);
        }
        return abi.encode(out);
    }

    function remove(PoolKey calldata key, int24 lo, int24 hi, uint128 liq) external {
        pm.unlock(abi.encode(uint8(2), key, lo, hi, liq));
    }

    receive() external payable {}
}

contract EmberTest is Test {
    using PoolIdLibrary for PoolKey;

    PoolManager pm;
    EmberLocker locker;
    EmberLaunchpad pad;
    Trader trader;

    address creator = address(0xC0FFEE);
    address treasury = address(0xBEEF);
    address stranger = address(0xBAD);

    uint256 constant SUPPLY = 1_000_000_000e18;

    function setUp() public {
        pm = new PoolManager(address(this));
        locker = new EmberLocker(IPoolManager(address(pm)));
        pad = new EmberLaunchpad(IPoolManager(address(pm)), locker);
        locker.setLaunchpad(address(pad));
        trader = new Trader(IPoolManager(address(pm)));
        vm.deal(address(trader), 100 ether);
        pad.setAllowed(creator, true);
        vm.deal(address(this), 100 ether);
    }

    function _params(uint16 taxBps, uint256 seedTokens) internal view returns (EmberLaunchpad.LaunchParams memory p) {
        p = EmberLaunchpad.LaunchParams({
            name: "Ember Test",
            symbol: "EMBT",
            supply: SUPPLY,
            contractURI: "ipfs://ember/meta.json",
            fee: 30_000,
            tickSpacing: 200,
            seedTokens: seedTokens,
            openingFdv: 100e18,
            taxBps: taxBps,
            taxRecipient: treasury,
            feeRecipient: creator
        });
    }

    function _launch(uint16 taxBps, uint256 seedTokens) internal returns (address token, bytes32 poolId) {
        vm.prank(creator);
        return pad.launch(_params(taxBps, seedTokens));
    }

    // ---------------------------------------------------------------- launch

    function test_launch_creates_token_and_pool() public {
        uint256 seed = SUPPLY / 2;
        (address token, bytes32 poolId) = _launch(0, seed);

        EmberToken t = EmberToken(token);
        assertEq(t.name(), "Ember Test");
        assertEq(t.symbol(), "EMBT");
        assertEq(t.decimals(), 18);
        assertEq(t.totalSupply(), SUPPLY);
        assertEq(t.contractURI(), "ipfs://ember/meta.json");
        assertEq(t.taxBps(), 0);
        assertEq(t.balanceOf(creator), SUPPLY - seed, "unseeded supply goes to the creator");
        // The seed is not the locker's balance: it is the locker's position, and the tokens now sit in the
        // PoolManager. Only rounding dust stays behind.
        assertApproxEqAbs(t.balanceOf(address(pm)), seed, 1e6, "the seed is in the pool");
        assertLt(t.balanceOf(address(locker)), 1e6, "only dust stays in the locker");

        // The pool exists at the opening price, with the locker as its hooks address.
        (uint160 sqrtPriceX96, int24 tick,,) = StateLibrary.getSlot0(pm, PoolId.wrap(poolId));
        assertGt(sqrtPriceX96, 0, "pool initialized");
        EmberLaunchpad.Launch memory l = pad.launchOf(poolId);
        assertEq(l.token, token);
        assertEq(l.creator, creator);
        assertEq(l.feeRecipient, creator);
        assertEq(TickMath.getTickAtSqrtPrice(sqrtPriceX96) >= l.tickUpper, true, "price at or above the seed's top");
        assertGt(tick, l.tickLower);
    }

    function test_launch_position_is_the_seed() public {
        uint256 seed = SUPPLY / 4;
        (, bytes32 poolId) = _launch(0, seed);
        EmberLaunchpad.Launch memory l = pad.launchOf(poolId);

        bytes32 positionId = Position.calculatePositionKey(address(locker), l.tickLower, l.tickUpper, bytes32(0));
        uint128 liquidity = StateLibrary.getPositionLiquidity(pm, PoolId.wrap(poolId), positionId);
        assertGt(liquidity, 0, "the locker owns the seed");
    }

    function test_same_name_and_symbol_can_be_launched_twice() public {
        (address a,) = _launch(0, SUPPLY);
        (address b,) = _launch(0, SUPPLY);
        assertTrue(a != b, "two separate tokens");
        assertEq(EmberToken(a).name(), EmberToken(b).name());
        assertEq(EmberToken(a).symbol(), EmberToken(b).symbol());
        assertEq(pad.launchCount(), 2);
    }

    // ---------------------------------------------------------------- token properties

    function test_plain_token_has_no_tax() public {
        (address token,) = _launch(0, SUPPLY / 2);
        EmberToken t = EmberToken(token);

        vm.prank(creator);
        t.transfer(stranger, 1000e18);
        assertEq(t.balanceOf(stranger), 1000e18, "no tax on a plain token");
    }

    function test_taxed_token_takes_three_percent_on_transfers() public {
        (address token,) = _launch(300, SUPPLY / 2);
        EmberToken t = EmberToken(token);

        // The mint paid no tax. What the factory sent on to the creator is an ordinary transfer, so it does.
        assertEq(t.balanceOf(creator), (SUPPLY / 2) * 97 / 100, "the unseeded half reached the creator net of tax");
        assertEq(t.taxBps(), 300);

        uint256 before = t.balanceOf(treasury);
        vm.expectEmit(true, true, false, true, token);
        emit EmberToken.TransferTax(creator, stranger, 30e18);
        vm.prank(creator);
        t.transfer(stranger, 1000e18);

        assertEq(t.balanceOf(stranger), 970e18, "recipient gets 97%");
        assertEq(t.balanceOf(treasury) - before, 30e18, "treasury gets 3%");
    }

    function test_taxed_token_does_not_tax_the_pool() public {
        (address token, bytes32 poolId) = _launch(300, SUPPLY / 2);
        EmberToken t = EmberToken(token);

        uint256 out = trader.buy{value: 1 ether}(_key(token), 1 ether, stranger);
        assertGt(out, 0, "bought something");

        // The pool sent exactly what it quoted: transfers to and from the PoolManager are exempt.
        uint256 before = t.balanceOf(treasury);
        trader.buy{value: 1 ether}(_key(token), 1 ether, stranger);
        assertEq(t.balanceOf(treasury), before, "no tax was taken on the trade");
    }

    function test_token_has_no_mint_no_owner() public {
        (address token,) = _launch(0, SUPPLY);
        // mint(address,uint256) and owner() and pause() must not exist.
        (bool ok,) = token.call(abi.encodeWithSignature("mint(address,uint256)", stranger, 1e18));
        assertFalse(ok, "no mint");
        (ok,) = token.call(abi.encodeWithSignature("owner()"));
        assertFalse(ok, "no owner");
        (ok,) = token.call(abi.encodeWithSignature("setTaxBps(uint16)", 0));
        assertFalse(ok, "no tax setter");
    }

    // ---------------------------------------------------------------- lock and fees

    function test_liquidity_is_locked_and_cannot_be_removed() public {
        (address token, bytes32 poolId) = _launch(300, SUPPLY);
        EmberLaunchpad.Launch memory l = pad.launchOf(poolId);
        bytes32 positionId = Position.calculatePositionKey(address(locker), l.tickLower, l.tickUpper, bytes32(0));

        uint128 before = StateLibrary.getPositionLiquidity(pm, PoolId.wrap(poolId), positionId);
        assertGt(before, 0);

        trader.buy{value: 1 ether}(_key(token), 1 ether, stranger);
        trader.buy{value: 1 ether}(_key(token), 1 ether, stranger);

        assertEq(
            StateLibrary.getPositionLiquidity(pm, PoolId.wrap(poolId), positionId), before, "liquidity unchanged"
        );

        // Nobody else can touch that position: a stranger's own position at the same ticks is empty, so
        // asking to remove liquidity from it reverts.
        vm.expectRevert();
        trader.remove(_key(token), l.tickLower, l.tickUpper, before);
    }

    function test_creator_fees_accrue_and_anyone_can_claim() public {
        (address token, bytes32 poolId) = _launch(0, SUPPLY);
        uint256 feesBefore = creator.balance;

        trader.buy{value: 2 ether}(_key(token), 2 ether, stranger);

        EmberLaunchpad.Launch memory l = pad.launchOf(poolId);
        bytes32 positionId = Position.calculatePositionKey(address(locker), l.tickLower, l.tickUpper, bytes32(0));
        uint128 liqBefore = StateLibrary.getPositionLiquidity(pm, PoolId.wrap(poolId), positionId);

        // A stranger runs the claim; the money still goes to the creator.
        vm.prank(stranger);
        (uint256 amount0, uint256 amount1) = locker.claim(poolId);

        assertGt(amount0, 0, "fees accrued in OKB");
        assertEq(creator.balance - feesBefore, amount0, "the fee recipient was paid");
        assertEq(amount1, 0, "no token-side fees on a buy");
        assertEq(
            StateLibrary.getPositionLiquidity(pm, PoolId.wrap(poolId), positionId), liqBefore, "claim took no liquidity"
        );
    }

    function test_trade_fee_is_three_percent_and_goes_to_the_creator() public {
        (address token, bytes32 poolId) = _launch(0, SUPPLY);
        uint256 before = creator.balance;

        trader.buy{value: 1 ether}(_key(token), 1 ether, stranger);

        vm.prank(stranger);
        (uint256 amount0,) = locker.claim(poolId);

        // 3% of 1 OKB, less the rounding the pool keeps.
        assertApproxEqAbs(amount0, 0.03 ether, 1e12, "3% of the trade");
        assertApproxEqAbs(creator.balance - before, 0.03 ether, 1e12, "and it is the creator's");
    }

    function test_plain_launch_sends_the_whole_unseeded_supply() public {
        uint256 seed = SUPPLY / 4;
        (address token,) = _launch(0, seed);
        assertEq(EmberToken(token).balanceOf(creator), SUPPLY - seed, "untaxed: the creator gets all of it");
    }

    // ---------------------------------------------------------------- gate

    function test_stranger_cannot_launch_until_opened() public {
        EmberLaunchpad.LaunchParams memory p = _params(0, SUPPLY);
        vm.prank(stranger);
        vm.expectRevert(EmberLaunchpad.LaunchClosed.selector);
        pad.launch(p);

        pad.openForever();
        vm.prank(stranger);
        (address token,) = pad.launch(p);
        assertTrue(token != address(0));
    }

    function test_bad_parameters_revert() public {
        EmberLaunchpad.LaunchParams memory p = _params(0, SUPPLY + 1);
        vm.prank(creator);
        vm.expectRevert(EmberLaunchpad.BadSeed.selector);
        pad.launch(p);

        p = _params(0, 0);
        vm.prank(creator);
        vm.expectRevert(EmberLaunchpad.BadSeed.selector);
        pad.launch(p);

        p = _params(0, SUPPLY);
        p.fee = 1234;
        p.tickSpacing = 7;
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(EmberLaunchpad.BadFeeTier.selector, 1234, int24(7)));
        pad.launch(p);
    }

    function _key(address token) internal view returns (PoolKey memory) {
        return PoolKey(Currency.wrap(address(0)), Currency.wrap(token), 30_000, 200, IHooks(address(0)));
    }
}
