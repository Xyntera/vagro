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

/// @title EmberLaunchpad
/// @notice One transaction creates a coin and its market.
///
/// What a launch does, in order: deploy the token, initialize its Uniswap v4 pool against native OKB at the
/// opening price, hand the seeded supply to the locker as one one-sided position running from the opening
/// price down to the bottom of the range, and send whatever supply was not seeded to the creator.
///
/// What it deliberately does not do: take a fee. There is no protocol cut, no owner, no upgrade path and no
/// way to change a launch after it happens.
contract EmberLaunchpad {
    using PoolIdLibrary for PoolKey;
    using SafeERC20 for IERC20;

    uint256 private constant Q96 = 1 << 96;
    uint160 private constant MIN_SQRT_RATIO = 4295128739;
    uint160 private constant MAX_SQRT_RATIO = 1461446703485210103287273052203988822378723970342;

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
        address taxRecipient;
        address feeRecipient;
    }

    struct Launch {
        address token;
        address creator;
        address feeRecipient;
        bytes32 poolId;
        uint24 fee;
        uint16 taxBps;
        uint256 supply;
        uint256 seeded;
        uint256 openingFdv;
        int24 tickLower;
        int24 tickUpper;
        uint64 launchedAt;
    }

    IPoolManager public immutable poolManager;
    EmberLocker public immutable locker;
    address public immutable deployer;

    /// @notice Once true it can never go back to false: from then on anyone may launch.
    bool public open;
    mapping(address => bool) public allowed;

    Launch[] private _launches;
    mapping(bytes32 => uint256) private _indexByPoolId; // poolId => index + 1
    mapping(address => uint256[]) private _byCreator;

    event TokenLaunched(
        address indexed creator,
        address indexed token,
        bytes32 indexed poolId,
        uint24 fee,
        uint16 taxBps,
        uint256 supply,
        uint256 seeded,
        uint256 openingFdv,
        int24 tickLower,
        int24 tickUpper,
        address feeRecipient
    );
    event LaunchesOpened();
    event Allowed(address indexed account, bool allowed);

    error LaunchClosed();
    error NotDeployer();
    error BadSupply();
    error BadSeed();
    error BadFdv();
    error BadFeeTier(uint24 fee, int24 tickSpacing);
    error HookBitsSet(address locker);
    error LockerNotBound();

    constructor(IPoolManager poolManager_, EmberLocker locker_) {
        poolManager = poolManager_;
        locker = locker_;
        deployer = msg.sender;
    }

    // ---------------------------------------------------------------------
    // Launch
    // ---------------------------------------------------------------------

    function launch(LaunchParams calldata p) external returns (address token, bytes32 poolId) {
        if (!open && !allowed[msg.sender] && msg.sender != deployer) revert LaunchClosed();
        if (locker.launchpad() != address(this)) revert LockerNotBound();
        if (p.supply == 0) revert BadSupply();
        if (p.seedTokens == 0 || p.seedTokens > p.supply) revert BadSeed();
        if (p.openingFdv == 0) revert BadFdv();
        if (!_knownTier(p.fee, p.tickSpacing)) revert BadFeeTier(p.fee, p.tickSpacing);

        address taxRecipient = p.taxRecipient == address(0) ? msg.sender : p.taxRecipient;
        address feeRecipient = p.feeRecipient == address(0) ? msg.sender : p.feeRecipient;

        token = address(
            new EmberToken(
                p.name,
                p.symbol,
                p.supply,
                p.contractURI,
                p.taxBps,
                taxRecipient,
                address(poolManager),
                address(locker)
            )
        );

        // No hooks on the pool: the locker owns the position as an ordinary v4 LP, which is all the lock
        // needs. A hooks address has to carry callback flags, and a hook that does nothing is a liability.
        PoolKey memory key =
            PoolKey(Currency.wrap(address(0)), Currency.wrap(token), p.fee, p.tickSpacing, IHooks(address(0)));

        (uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint128 liquidity) =
            _plan(p.supply, p.seedTokens, p.openingFdv, p.tickSpacing);

        poolId = PoolId.unwrap(key.toId());

        locker.register(key, tickLower, tickUpper, msg.sender, feeRecipient);
        poolManager.initialize(key, sqrtPriceX96);

        // The seed goes to the locker whole, then into the pool. Anything the pool does not need stays in
        // the locker as dust; it can never be taken out again.
        IERC20(token).safeTransfer(address(locker), p.seedTokens);
        locker.seed(poolId, liquidity, p.seedTokens);

        uint256 rest = p.supply - p.seedTokens;
        if (rest > 0) IERC20(token).safeTransfer(msg.sender, rest);

        _record(msg.sender, token, poolId, p, feeRecipient, tickLower, tickUpper);
    }

    function _record(
        address creator,
        address token,
        bytes32 poolId,
        LaunchParams calldata p,
        address feeRecipient,
        int24 tickLower,
        int24 tickUpper
    ) private {
        uint256 index = _launches.length;
        Launch memory rec = Launch({
            token: token,
            creator: creator,
            feeRecipient: feeRecipient,
            poolId: poolId,
            fee: p.fee,
            taxBps: p.taxBps,
            supply: p.supply,
            seeded: p.seedTokens,
            openingFdv: p.openingFdv,
            tickLower: tickLower,
            tickUpper: tickUpper,
            launchedAt: uint64(block.timestamp)
        });
        _launches.push(rec);
        _indexByPoolId[poolId] = index + 1;
        _byCreator[creator].push(index);
        _emitLaunched(creator, rec);
    }

    function _emitLaunched(address creator, Launch memory r) private {
        emit TokenLaunched(
            creator,
            r.token,
            r.poolId,
            r.fee,
            r.taxBps,
            r.supply,
            r.seeded,
            r.openingFdv,
            r.tickLower,
            r.tickUpper,
            r.feeRecipient
        );
    }

    // ---------------------------------------------------------------------
    // Views for the site
    // ---------------------------------------------------------------------

    function launchCount() external view returns (uint256) {
        return _launches.length;
    }

    function launchAt(uint256 index) external view returns (Launch memory) {
        return _launches[index];
    }

    function launchOf(bytes32 poolId) external view returns (Launch memory) {
        return _launches[_indexByPoolId[poolId] - 1];
    }

    function launchesByCreator(address creator) external view returns (uint256[] memory) {
        return _byCreator[creator];
    }

    function launchesPaged(uint256 offset, uint256 limit) external view returns (Launch[] memory page) {
        uint256 total = _launches.length;
        if (offset >= total) return new Launch[](0);
        uint256 end = offset + limit;
        if (end > total) end = total;
        page = new Launch[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = _launches[i];
        }
    }

    // ---------------------------------------------------------------------
    // Gate
    // ---------------------------------------------------------------------

    function setAllowed(address account, bool ok) external {
        if (msg.sender != deployer) revert NotDeployer();
        allowed[account] = ok;
        emit Allowed(account, ok);
    }

    /// @notice One way. After this there is no way to stop anyone launching.
    function openForever() external {
        if (msg.sender != deployer) revert NotDeployer();
        open = true;
        emit LaunchesOpened();
    }

    // ---------------------------------------------------------------------
    // Opening price and seed maths
    // ---------------------------------------------------------------------

    /// @dev The pool is token/OKB with native OKB as currency0, so the price is raw token per raw OKB and it
    /// falls as people buy. The seed is one position from the bottom of the tick range up to the opening
    /// tick, which holds the token only at that price and converts to OKB as buyers push the price down.
    function _plan(uint256 supply, uint256 seedTokens, uint256 openingFdv, int24 tickSpacing)
        private
        pure
        returns (uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint128 liquidity)
    {
        // price = raw tokens per raw OKB. `openingFdv` is what the whole supply is worth in wei of OKB.
        // Both are raw units, so the ratio needs no decimal adjustment; the 1e18 keeps the division exact.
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
        require(sqrtB > sqrtA, "range too small");

        uint256 liq = FullMath.mulDiv(seedTokens, Q96, uint256(sqrtB - sqrtA));
        require(liq > 0 && liq <= type(uint128).max, "liquidity out of range");
        liquidity = uint128(liq);
    }

    function _floorAlign(int24 tick, int24 spacing) private pure returns (int24) {
        int24 compressed = tick / spacing;
        if (tick < 0 && tick % spacing != 0) compressed--;
        return compressed * spacing;
    }

    function _knownTier(uint24 fee, int24 tickSpacing) private pure returns (bool) {
        if (fee == 30_000 && tickSpacing == 200) return true; // 3%: the launchpad's tier
        if (fee == 500 && tickSpacing == 10) return true;
        if (fee == 3000 && tickSpacing == 60) return true;
        if (fee == 10_000 && tickSpacing == 200) return true;
        return false;
    }
}
