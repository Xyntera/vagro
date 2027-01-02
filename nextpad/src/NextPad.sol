// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {EmberToken} from "./EmberToken.sol";
import {EmberLocker} from "./EmberLocker.sol";
import {NextPadHook} from "./NextPadHook.sol";

/// @title NextPad
/// @notice A launch that lands in a world. Same one-transaction shape as Ember - token, pool, locked seed -
/// plus a hook that protects the opening and takes the creator's fee directly.
///
/// The launch carries the creator's passport, the place the coin belongs to and a handle the game can read,
/// from the first launch. Those cannot be retrofitted onto a pool that is already trading.
contract NextPad {
    using PoolIdLibrary for PoolKey;
    using SafeERC20 for IERC20;

    uint256 private constant Q96 = 1 << 96;
    uint160 private constant MIN_SQRT_RATIO = 4295128739;
    uint160 private constant MAX_SQRT_RATIO = 1461446703485210103287273052203988822378723970342;

    /// @dev Full-strength cap: half a percent of the seed per block for the first ten blocks.
    uint256 public constant CAP_START_BPS = 50;
    /// @dev The smallest trade the site offers, in wei of OKB. The derived cap must cover ten of these.
    uint256 public constant MIN_TRADE_WEI = 0.0001 ether;

    /// @dev Launch defaults, read by the site so a creator cannot stack two fees by accident.
    /// The buyer pays DEFAULT_CREATOR_FEE_BPS once: the pool's tier comes out of it and the hook takes the
    /// rest. The pool tier is the small one because at open the creator's locked seed is the only liquidity,
    /// and 0.05% pays an outside LP for the service without eating the creator's share.
    uint24 public constant DEFAULT_POOL_FEE = 500; // 0.05%
    int24 public constant DEFAULT_TICK_SPACING = 10;
    uint16 public constant DEFAULT_CREATOR_FEE_BPS = 300; // 3% total, paid once by the buyer

    struct LaunchParams {
        string name;
        string symbol;
        uint256 supply;
        string contractURI;
        uint24 fee;
        int24 tickSpacing;
        uint256 seedTokens;
        uint256 openingFdv;
        uint16 taxBps;
        uint16 creatorFeeBps;
        address taxRecipient;
        address feeRecipient;
        bytes32 passportId;
        bytes32 placeId;
        bytes32 handle;
    }

    struct Launch {
        address token;
        address creator;
        address feeRecipient;
        bytes32 poolId;
        uint24 fee;
        uint16 creatorFeeBps;
        uint256 supply;
        uint256 seeded;
        uint256 openingFdv;
        int24 tickLower;
        int24 tickUpper;
        uint64 launchedAt;
        bytes32 passportId;
        bytes32 placeId;
        bytes32 handle;
    }

    IPoolManager public immutable poolManager;
    EmberLocker public immutable locker;
    NextPadHook public immutable hook;
    address public immutable deployer;

    bool public open;
    mapping(address => bool) public allowed;

    Launch[] private _launches;
    mapping(bytes32 => uint256) private _indexByPoolId;
    mapping(bytes32 => address) public tokenOf;

    event Launched(
        address indexed creator,
        address indexed token,
        bytes32 indexed poolId,
        bytes32 passportId,
        bytes32 placeId,
        bytes32 handle,
        uint24 fee,
        uint16 creatorFeeBps,
        uint256 supply,
        uint256 seeded,
        uint256 capPerBlock,
        address feeRecipient
    );
    event Opened();

    error LaunchClosed();
    error NotDeployer();
    error BadSupply();
    error BadSeed();
    error BadFdv();
    error BadFeeTier(uint24 fee, int24 tickSpacing);
    error CapTooSmall(uint256 capPerBlock, uint256 minimum);
    error BadHookAddress(address hook);
    error BadLockerAddress(address locker);
    error BadPoolManagerAddress(address poolManager);
    error LockerNotBound();
    error BadCurrencyOrder(address currency0, address currency1);
    error FeeSplitTooSmall(uint16 totalBps, uint16 poolBps);
    /// @notice The creator's number is above the ceiling the hook will charge, so the record would say one
    /// thing and the buyer would pay another.
    error FeeAboveCap(uint16 chosen, uint16 cap);

    constructor(IPoolManager poolManager_, EmberLocker locker_, NextPadHook hook_) {
        // A pad built against an address with no code reverts on every launch with a bare ABI decode
        // failure: no error name, no number, nothing a creator can act on, and no way to fix it afterwards
        // because the pad is immutable. The deploy script cannot hit this, a manual deploy or a mistyped
        // address can. One check at construction, nothing at launch.
        if (address(poolManager_).code.length == 0) revert BadPoolManagerAddress(address(poolManager_));
        if (address(hook_).code.length == 0) revert BadHookAddress(address(hook_));
        if (address(locker_).code.length == 0) revert BadLockerAddress(address(locker_));
        poolManager = poolManager_;
        locker = locker_;
        hook = hook_;
        deployer = msg.sender;
    }

    // ------------------------------------------------------------------ launch

    function launch(LaunchParams calldata p) external returns (address token, bytes32 poolId) {
        if (!open && !allowed[msg.sender] && msg.sender != deployer) revert LaunchClosed();
        if (p.supply == 0) revert BadSupply();
        if (p.seedTokens == 0 || p.seedTokens > p.supply) revert BadSeed();
        if (p.openingFdv == 0) revert BadFdv();
        if (!_knownTier(p.fee, p.tickSpacing)) revert BadFeeTier(p.fee, p.tickSpacing);
        // Before anything is deployed: the number the creator typed has to be a number the hook can charge.
        _checkFeeCap(p);
        if (p.creatorFeeBps != 0 && p.creatorFeeBps <= uint16(p.fee / 100)) {
            revert FeeSplitTooSmall(p.creatorFeeBps, uint16(p.fee / 100));
        }

        address taxRecipient = p.taxRecipient == address(0) ? msg.sender : p.taxRecipient;
        address feeRecipient = p.feeRecipient == address(0) ? msg.sender : p.feeRecipient;

        token = address(
            new EmberToken(
                p.name, p.symbol, p.supply, p.contractURI, p.taxBps, taxRecipient, address(poolManager), address(locker)
            )
        );

        // The hook's cap counts tokens leaving the pool as amount1, which is only the buy side if the token
        // is currency1 and the quote is currency0. Assert it here rather than leave it implicit in a hook
        // that would silently count sells on a differently ordered pool.
        PoolKey memory key = PoolKey(
            Currency.wrap(address(0)), Currency.wrap(token), p.fee, p.tickSpacing, IHooks(address(hook))
        );
        if (!key.currency0.isAddressZero() || Currency.unwrap(key.currency1) != token) {
            revert BadCurrencyOrder(Currency.unwrap(key.currency0), Currency.unwrap(key.currency1));
        }

        (uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint128 liquidity) =
            _plan(p.supply, p.seedTokens, p.openingFdv, p.tickSpacing);

        // The cap is derived, never typed, and it must be able to carry a real trade: a cap below ten of the
        // smallest trades the site offers would make a coin unbuyable at launch, which is worse than a snipe.
        uint128 capPerBlock = uint128((p.seedTokens * CAP_START_BPS) / 10_000);
        uint256 capInQuote = (uint256(capPerBlock) * p.openingFdv) / p.supply;
        if (capInQuote < MIN_TRADE_WEI * 10) revert CapTooSmall(capInQuote, MIN_TRADE_WEI * 10);

        poolId = PoolId.unwrap(key.toId());
        _build(key, poolId, token, p, feeRecipient, sqrtPriceX96, tickLower, tickUpper, liquidity, capPerBlock);
    }

    /// @dev Split out of launch() only because the launch frame ran out of stack; the order here is the order
    /// of the transaction and matters: register with the hook and the locker, initialize, then seed.
    function _build(
        PoolKey memory key,
        bytes32 poolId,
        address token,
        LaunchParams calldata p,
        address feeRecipient,
        uint160 sqrtPriceX96,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity,
        uint128 capPerBlock
    ) private {
        hook.register(key, msg.sender, feeRecipient, _hookFeeBps(p), capPerBlock, p.passportId, p.placeId, p.handle);
        locker.register(key, tickLower, tickUpper, msg.sender, feeRecipient);
        poolManager.initialize(key, sqrtPriceX96);

        IERC20(token).safeTransfer(address(locker), p.seedTokens);
        locker.seed(poolId, liquidity, p.seedTokens);

        uint256 rest = p.supply - p.seedTokens;
        if (rest > 0) IERC20(token).safeTransfer(msg.sender, rest);

        _record(msg.sender, token, poolId, p, feeRecipient, tickLower, tickUpper, capPerBlock);
    }

    function _record(
        address creator,
        address token,
        bytes32 poolId,
        LaunchParams calldata p,
        address feeRecipient,
        int24 tickLower,
        int24 tickUpper,
        uint128 capPerBlock
    ) private {
        _launches.push(
            Launch({
                token: token,
                creator: creator,
                feeRecipient: feeRecipient,
                poolId: poolId,
                fee: p.fee,
                creatorFeeBps: p.creatorFeeBps,
                supply: p.supply,
                seeded: p.seedTokens,
                openingFdv: p.openingFdv,
                tickLower: tickLower,
                tickUpper: tickUpper,
                launchedAt: uint64(block.timestamp),
                passportId: p.passportId,
                placeId: p.placeId,
                handle: p.handle
            })
        );
        _indexByPoolId[poolId] = _launches.length;
        tokenOf[poolId] = token;

        emit Launched(
            creator,
            token,
            poolId,
            p.passportId,
            p.placeId,
            p.handle,
            p.fee,
            p.creatorFeeBps,
            p.supply,
            p.seedTokens,
            uint256(capPerBlock),
            feeRecipient
        );
    }

    // ------------------------------------------------------------------ views for the game and the site

    function launchCount() external view returns (uint256) {
        return _launches.length;
    }

    function launchAt(uint256 index) external view returns (Launch memory) {
        return _launches[index];
    }

    function launchOf(bytes32 poolId) external view returns (Launch memory) {
        return _launches[_indexByPoolId[poolId] - 1];
    }

    function launchesPaged(uint256 offset, uint256 limit) external view returns (Launch[] memory page) {
        uint256 total = _launches.length;
        if (offset >= total) return new Launch[](0);
        uint256 end = offset + limit > total ? total : offset + limit;
        page = new Launch[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = _launches[i];
        }
    }

    /// @notice What the game reads: every coin launched for a place, so it can show them in-world.
    function launchesForPlace(bytes32 placeId) external view returns (Launch[] memory found) {
        uint256 total = _launches.length;
        uint256 n;
        for (uint256 i = 0; i < total; i++) if (_launches[i].placeId == placeId) n++;
        found = new Launch[](n);
        uint256 j;
        for (uint256 i = 0; i < total; i++) if (_launches[i].placeId == placeId) found[j++] = _launches[i];
    }

    // ------------------------------------------------------------------ gate

    function setAllowed(address account, bool ok) external {
        if (msg.sender != deployer) revert NotDeployer();
        allowed[account] = ok;
    }

    function openForever() external {
        if (msg.sender != deployer) revert NotDeployer();
        open = true;
        emit Opened();
    }

    // ------------------------------------------------------------------ maths

    function _plan(uint256 supply, uint256 seedTokens, uint256 openingFdv, int24 tickSpacing)
        private
        pure
        returns (uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint128 liquidity)
    {
        uint256 priceX18 = (supply * 1e18) / openingFdv;
        require(priceX18 > 0, "price out of range");
        uint256 squared = Math.mulDiv(priceX18, 1 << 192, 1e18);
        sqrtPriceX96 = uint160(Math.sqrt(squared));
        require(sqrtPriceX96 >= MIN_SQRT_RATIO && sqrtPriceX96 < MAX_SQRT_RATIO, "price out of range");

        int24 tick = TickMath.getTickAtSqrtPrice(sqrtPriceX96);
        tickUpper = _floorAlign(tick, tickSpacing);
        tickLower = TickMath.minUsableTick(tickSpacing);
        require(tickUpper > tickLower, "range too small");

        uint160 sqrtA = TickMath.getSqrtPriceAtTick(tickLower);
        uint160 sqrtB = TickMath.getSqrtPriceAtTick(tickUpper);
        uint256 liq = FullMath.mulDiv(seedTokens, Q96, uint256(sqrtB - sqrtA));
        require(liq > 0 && liq <= type(uint128).max, "liquidity out of range");
        liquidity = uint128(liq);
    }

    function _floorAlign(int24 tick, int24 spacing) private pure returns (int24) {
        int24 compressed = tick / spacing;
        if (tick < 0 && tick % spacing != 0) compressed--;
        return compressed * spacing;
    }

    /// @dev The hook clamps what it stores to MAX_FEE_BPS, so a larger creatorFeeBps would be charged as the
    /// cap while launchOf(poolId).creatorFeeBps and the Launched event kept the number that was typed - a
    /// permanent overstatement on an immutable struct, in the one figure a creator reads back. Refusing here
    /// names both numbers instead of quietly charging one and recording the other. The cap is read from the
    /// hook's own constant so the two cannot drift apart.
    function _checkFeeCap(LaunchParams calldata p) private view {
        uint16 cap = hook.MAX_FEE_BPS();
        if (p.creatorFeeBps > cap) revert FeeAboveCap(p.creatorFeeBps, cap);
    }

    /// @dev The hook's slice of the creator's one number. v4 fee units are hundredths of a bip, so a pool
    /// fee of 500 is 5 bps. The hook takes total - pool, so the buyer pays exactly `creatorFeeBps`.
    function _hookFeeBps(LaunchParams calldata p) private pure returns (uint16) {
        // Zero is a choice, not an accident: a free-to-trade coin pays the pool tier and nothing to the
        // creator, and that is legitimate. Anything else at or below the pool tier would be a creator who
        // typed a number and received nothing, so it is refused with both numbers named.
        if (p.creatorFeeBps == 0) return 0;
        uint16 poolBps = uint16(p.fee / 100);
        if (p.creatorFeeBps <= poolBps) revert FeeSplitTooSmall(p.creatorFeeBps, poolBps);
        return p.creatorFeeBps - poolBps;
    }

    function _knownTier(uint24 fee, int24 tickSpacing) private pure returns (bool) {
        if (fee == 30_000 && tickSpacing == 200) return true;
        if (fee == 10_000 && tickSpacing == 200) return true;
        if (fee == 500 && tickSpacing == 10) return true;
        return false;
    }
}
