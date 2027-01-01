// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title EmberLocker
/// @notice Holds every launch's seed position inside Uniswap v4 and does nothing else.
///
/// The position is the pool's only liquidity at launch: the whole seeded supply, one-sided in the token,
/// running from the opening price down to the bottom of the tick range. It is owned by this contract,
/// which has no function that removes liquidity, moves a position or transfers anything but the accrued
/// fees. There is no NFT to transfer, approve or sell, and no owner to ask.
///
/// Fees are never pushed inside a swap: a fee recipient that reverts on receive would brick the pool for
/// everyone. They accrue in the position instead, and `claim` sends them to the launch's fee recipient.
/// `claim` is permissionless - anyone can call it, the money only ever goes to the fee recipient.
contract EmberLocker {
    using PoolIdLibrary for PoolKey;
    using SafeERC20 for IERC20;

    struct Launch {
        PoolKey key;
        int24 tickLower;
        int24 tickUpper;
        address creator;
        address feeRecipient;
        uint128 liquidity;
        bool seeded;
    }

    IPoolManager public immutable poolManager;
    address public immutable deployer;
    /// @notice The one launchpad allowed to register and seed. Bound once, at deployment.
    address public launchpad;

    mapping(bytes32 poolId => Launch) private _launches;
    bytes32[] public poolIds;

    event LaunchpadSet(address indexed launchpad);
    event Seeded(bytes32 indexed poolId, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 tokensUsed);
    event FeesClaimed(bytes32 indexed poolId, address indexed recipient, uint256 amount0, uint256 amount1);

    error NotLaunchpad();
    error NotDeployer();
    error AlreadyBound();
    error NotPoolManager();
    error AlreadyRegistered();
    error AlreadySeeded();
    error NotSeeded();
    error UnknownAction();

    constructor(IPoolManager poolManager_) {
        poolManager = poolManager_;
        deployer = msg.sender;
    }

    /// @notice Binds the launchpad once. Only the deployer, and only while unbound.
    function setLaunchpad(address launchpad_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (launchpad != address(0)) revert AlreadyBound();
        launchpad = launchpad_;
        emit LaunchpadSet(launchpad_);
    }

    /// @notice Called by the launchpad before the pool is initialized.
    function register(PoolKey calldata key, int24 tickLower, int24 tickUpper, address creator, address feeRecipient)
        external
        returns (bytes32 poolId)
    {
        if (msg.sender != launchpad) revert NotLaunchpad();
        poolId = PoolId.unwrap(key.toId());
        if (_launches[poolId].creator != address(0)) revert AlreadyRegistered();

        Launch storage l = _launches[poolId];
        l.key = key;
        l.tickLower = tickLower;
        l.tickUpper = tickUpper;
        l.creator = creator;
        l.feeRecipient = feeRecipient;

        poolIds.push(poolId);
    }

    /// @notice Called by the launchpad once, right after the pool is initialized. The locker must already
    /// hold `tokenAmount` of the token; only what the pool asks for is used and the rest stays here.
    function seed(bytes32 poolId, uint128 liquidity, uint256 tokenAmount) external {
        if (msg.sender != launchpad) revert NotLaunchpad();
        Launch storage l = _launches[poolId];
        if (l.creator == address(0)) revert NotSeeded();
        if (l.seeded) revert AlreadySeeded();
        l.seeded = true;
        l.liquidity = liquidity;

        bytes memory result = poolManager.unlock(abi.encode(uint8(1), poolId, liquidity, tokenAmount));
        (uint256 used) = abi.decode(result, (uint256));
        emit Seeded(poolId, l.tickLower, l.tickUpper, liquidity, used);
    }

    /// @notice Sends this pool's accrued trading fees to the launch's fee recipient. Callable by anyone.
    function claim(bytes32 poolId) external returns (uint256 amount0, uint256 amount1) {
        Launch storage l = _launches[poolId];
        if (!l.seeded) revert NotSeeded();

        bytes memory result = poolManager.unlock(abi.encode(uint8(2), poolId));
        (amount0, amount1) = abi.decode(result, (uint256, uint256));
        emit FeesClaimed(poolId, l.feeRecipient, amount0, amount1);
    }

    function launchInfo(bytes32 poolId)
        external
        view
        returns (
            PoolKey memory key,
            int24 tickLower,
            int24 tickUpper,
            address creator,
            address feeRecipient,
            uint128 liquidity,
            bool seeded
        )
    {
        Launch storage l = _launches[poolId];
        return (l.key, l.tickLower, l.tickUpper, l.creator, l.feeRecipient, l.liquidity, l.seeded);
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        uint8 action = abi.decode(data, (uint8));

        if (action == 1) {
            (uint8 a, bytes32 poolId, uint128 liquidity, uint256 tokenAmount) =
                abi.decode(data, (uint8, bytes32, uint128, uint256));
            a; // silence unused warning
            return _seed(poolId, liquidity, tokenAmount);
        }
        if (action == 2) {
            (, bytes32 poolId) = abi.decode(data, (uint8, bytes32));
            return _claim(poolId);
        }
        revert UnknownAction();
    }

    function _seed(bytes32 poolId, uint128 liquidity, uint256 tokenAmount) private returns (bytes memory) {
        Launch storage l = _launches[poolId];

        (BalanceDelta delta,) = poolManager.modifyLiquidity(
            l.key,
            IPoolManager.ModifyLiquidityParams({
                tickLower: l.tickLower,
                tickUpper: l.tickUpper,
                liquidityDelta: int256(uint256(liquidity)),
                salt: bytes32(0)
            }),
            ""
        );

        // A one-sided seed in the token owes nothing in the quote currency.
        int128 owed0 = delta.amount0();
        int128 owed1 = delta.amount1();
        if (owed0 < 0) {
            uint256 amount0 = uint256(uint128(-owed0));
            poolManager.sync(l.key.currency0);
            poolManager.settle{value: amount0}();
        }

        uint256 used;
        if (owed1 < 0) {
            used = uint256(uint128(-owed1));
            require(used <= tokenAmount, "seed exceeds balance");
            poolManager.sync(l.key.currency1);
            IERC20(Currency.unwrap(l.key.currency1)).safeTransfer(address(poolManager), used);
            poolManager.settle();
        }

        return abi.encode(used);
    }

    function _claim(bytes32 poolId) private returns (bytes memory) {
        Launch storage l = _launches[poolId];

        // A zero liquidity delta pokes the position: it collects nothing and returns the fees it earned.
        (, BalanceDelta fees) = poolManager.modifyLiquidity(
            l.key,
            IPoolManager.ModifyLiquidityParams({
                tickLower: l.tickLower,
                tickUpper: l.tickUpper,
                liquidityDelta: 0,
                salt: bytes32(0)
            }),
            ""
        );

        uint256 amount0;
        uint256 amount1;
        if (fees.amount0() > 0) {
            amount0 = uint256(uint128(fees.amount0()));
            poolManager.take(l.key.currency0, l.feeRecipient, amount0);
        }
        if (fees.amount1() > 0) {
            amount1 = uint256(uint128(fees.amount1()));
            poolManager.take(l.key.currency1, l.feeRecipient, amount1);
        }

        return abi.encode(amount0, amount1);
    }

    receive() external payable {}
}
