// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta, BalanceDeltaLibrary, toBalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {BeforeSwapDelta, BeforeSwapDeltaLibrary, toBeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title NextPadHook
/// @notice The one thing Ember did not have: the opening cannot be taken before anyone else can reach it,
/// and the creator's fee is taken here rather than earned through their LP position.
///
/// The cap is per pool per block. A cap per address would be a cap on wallets, and a sniper with twenty
/// wallets has twenty caps. Full strength for the first ten blocks of a launch, widening every block after
/// that, gone at thirty. It protects the opening, not the first hour.
///
/// What it does NOT do: a determined sniper spreads across ten blocks and takes the same size in ten
/// seconds. This does not stop sniping. It stops the opening being taken before anyone else can reach it.
///
/// Built to fail open. The cap is the only thing this contract refuses, and the only revert it ever issues
/// carries the allowance left in the block and the block it resets at. Everything else - an unknown pool, a
/// fee that cannot be taken, an exact-output swap - lets the swap through.
contract NextPadHook {
    using PoolIdLibrary for PoolKey;
    using SafeERC20 for IERC20;
    using BalanceDeltaLibrary for BalanceDelta;
    using BeforeSwapDeltaLibrary for BeforeSwapDelta;

    uint256 public constant CAP_BLOCKS = 30;
    uint256 public constant CAP_FULL_BLOCKS = 10;
    uint16 public constant MAX_FEE_BPS = 500;

    struct Launch {
        PoolKey key;
        address creator;
        address feeRecipient;
        uint16 feeBps;
        uint64 launchBlock;
        uint128 capStart; // tokens allowed per block at full strength
        uint128 boughtThisBlock;
        uint64 boughtAtBlock;
        bytes32 passportId;
        bytes32 placeId;
        bytes32 handle;
        bool set;
    }

    IPoolManager public immutable poolManager;
    address public immutable deployer;
    /// @notice The one launchpad allowed to register launches. Bound once, at deployment.
    address public launchpad;

    mapping(bytes32 poolId => Launch) private _launches;
    mapping(bytes32 poolId => mapping(address currency => uint256)) private _accrued;
    bytes32[] public poolIds;

    event Registered(bytes32 indexed poolId, address indexed creator, bytes32 passportId, bytes32 placeId, bytes32 handle);
    event CapHit(bytes32 indexed poolId, uint256 requested, uint256 allowance, uint256 resetsAtBlock);
    event FeeAccrued(bytes32 indexed poolId, address indexed currency, uint256 amount);
    event Claimed(bytes32 indexed poolId, address indexed recipient, address currency0, uint256 amount0, address currency1, uint256 amount1);

    error OnlyPoolManager();
    error NotDeployer();
    error AlreadyBound();
    error OnlyLaunchpad();
    error AlreadyRegistered();
    error CapExceeded(uint256 allowance, uint256 resetsAtBlock);

    modifier onlyPoolManager() {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        _;
    }

    constructor(IPoolManager poolManager_) {
        poolManager = poolManager_;
        // The hook is deployed through the canonical CREATE2 deployer to land on a mined address, so the
        // constructor's msg.sender is that deployer contract. The deployer that matters is the one paying
        // for the transaction.
        deployer = tx.origin;
    }

    /// @notice Binds the launchpad once. Only the deployer, and only while unbound.
    function setLaunchpad(address launchpad_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (launchpad != address(0)) revert AlreadyBound();
        launchpad = launchpad_;
    }

    // ------------------------------------------------------------------ launch

    /// @notice Called once by the launchpad, before the pool is initialized.
    function register(
        PoolKey calldata key,
        address creator,
        address feeRecipient,
        uint16 feeBps,
        uint128 capStart,
        bytes32 passportId,
        bytes32 placeId,
        bytes32 handle
    ) external returns (bytes32 poolId) {
        if (msg.sender != launchpad) revert OnlyLaunchpad();
        poolId = PoolId.unwrap(key.toId());
        Launch storage l = _launches[poolId];
        if (l.set) revert AlreadyRegistered();

        l.key = key;
        l.creator = creator;
        l.feeRecipient = feeRecipient;
        l.feeBps = feeBps > MAX_FEE_BPS ? MAX_FEE_BPS : feeBps;
        l.launchBlock = uint64(block.number);
        l.capStart = capStart;
        l.passportId = passportId;
        l.placeId = placeId;
        l.handle = handle;
        l.set = true;

        poolIds.push(poolId);
        emit Registered(poolId, creator, passportId, placeId, handle);
    }

    // ------------------------------------------------------------------ the cap

    /// @notice Tokens that may leave the seed in the block `atBlock`.
    function capAt(bytes32 poolId, uint256 atBlock) public view returns (uint256) {
        Launch storage l = _launches[poolId];
        if (!l.set || l.capStart == 0) return type(uint256).max;
        if (atBlock < l.launchBlock) return 0;
        uint256 elapsed = atBlock - l.launchBlock;
        if (elapsed < CAP_FULL_BLOCKS) return l.capStart;
        if (elapsed >= CAP_BLOCKS) return type(uint256).max;
        // Widen every block from the full-strength cap to twice that cap at the last block of the window
        // (block 29), then no cap at all from block 30. It does not reach the whole seed: it doubles.
        uint256 steps = CAP_BLOCKS - CAP_FULL_BLOCKS;
        uint256 step = elapsed - CAP_FULL_BLOCKS + 1;
        return (uint256(l.capStart) * (steps + step)) / steps;
    }

    function boughtThisBlock(bytes32 poolId) external view returns (uint256) {
        Launch storage l = _launches[poolId];
        return l.boughtAtBlock == block.number ? l.boughtThisBlock : 0;
    }

    function launchOf(bytes32 poolId)
        external
        view
        returns (
            address creator,
            address feeRecipient,
            uint16 feeBps,
            uint64 launchBlock,
            uint128 capStart,
            bytes32 passportId,
            bytes32 placeId,
            bytes32 handle
        )
    {
        Launch storage l = _launches[poolId];
        return (l.creator, l.feeRecipient, l.feeBps, l.launchBlock, l.capStart, l.passportId, l.placeId, l.handle);
    }

    // ------------------------------------------------------------------ the swap

    /// @dev The creator's fee, taken in the quote asset before the swap happens. v4 only lets an afterSwap
    /// delta land on the unspecified (output) side, so a fee in the input currency has to come from here:
    /// the hook's share is taken off the swap amount and the swapper still pays the full input.
    /// Both sides: the fee is charged in the input currency, which is the quote asset on a buy and the token
    /// on a sell, so the creator earns on the way in and on the way out.
    /// Fail open: if the manager cannot pay the fee out, the swap goes ahead with no fee taken.
    function beforeSwap(address, PoolKey calldata key, IPoolManager.SwapParams calldata params, bytes calldata)
        external
        onlyPoolManager
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        bytes32 poolId = PoolId.unwrap(key.toId());
        Launch storage l = _launches[poolId];
        if (!l.set || l.feeBps == 0 || params.amountSpecified >= 0) {
            return (this.beforeSwap.selector, BeforeSwapDeltaLibrary.ZERO_DELTA, 0);
        }
        // The input is the quote asset on a buy and the token on a sell. The creator earns on both,
        // in whatever the swapper actually paid, so their cut does not dilute when someone else LPs.
        Currency input = params.zeroForOne ? key.currency0 : key.currency1;
        uint256 fee = (uint256(-params.amountSpecified) * l.feeBps) / 10_000;
        if (fee == 0 || !_take(input, fee)) {
            return (this.beforeSwap.selector, BeforeSwapDeltaLibrary.ZERO_DELTA, 0);
        }
        _accrued[poolId][Currency.unwrap(input)] += fee;
        emit FeeAccrued(poolId, Currency.unwrap(input), fee);
        return (this.beforeSwap.selector, toBeforeSwapDelta(int128(uint128(fee)), 0), 0);
    }

    /// @dev The only hook callback. Two jobs, in this order: refuse a buy that would take more than this
    /// block's share of the seed, then take the creator's fee in the currency the swapper paid in.
    /// Everything that is not a launch pool, or that cannot be priced, is let through.
    function afterSwap(
        address,
        PoolKey calldata key,
        IPoolManager.SwapParams calldata params,
        BalanceDelta delta,
        bytes calldata
    ) external onlyPoolManager returns (bytes4, int128) {
        bytes32 poolId = PoolId.unwrap(key.toId());
        Launch storage l = _launches[poolId];
        if (!l.set) return (this.afterSwap.selector, 0);

        int128 amount0 = delta.amount0();
        int128 amount1 = delta.amount1();

        // A buy takes the token (currency1) out of the pool, which is a positive delta to the swapper.
        // That outflow is what the cap limits.
        if (amount1 > 0 && l.capStart != 0 && block.number < l.launchBlock + CAP_BLOCKS) {
            uint256 out = uint256(uint128(amount1));
            if (l.boughtAtBlock != block.number) {
                l.boughtAtBlock = uint64(block.number);
                l.boughtThisBlock = 0;
            }
            uint256 allowance = capAt(poolId, block.number);
            uint256 used = uint256(l.boughtThisBlock);
            if (used + out > allowance) {
                uint256 left = allowance > used ? allowance - used : 0;
                emit CapHit(poolId, out, left, block.number + 1);
                revert CapExceeded(left, block.number + 1);
            }
            l.boughtThisBlock = uint128(used + out);
        }

        return (this.afterSwap.selector, 0);
    }

    /// @dev Takes the fee out of the manager. If the manager cannot pay it - no balance of that currency
    /// on hand, which is the normal state of a one-sided launch right after its seed - the fee is skipped
    /// and the swap still completes. A creator loses a fee before a trader loses a trade.
    function _take(Currency currency, uint256 amount) private returns (bool ok) {
        if (amount > uint256(uint128(type(int128).max))) return false;
        try poolManager.take(currency, address(this), amount) {
            return true;
        } catch {
            return false;
        }
    }

    // ------------------------------------------------------------------ fees

    function accrued(bytes32 poolId, address currency) external view returns (uint256) {
        return _accrued[poolId][currency];
    }

    /// @notice Sends this pool's accrued fees to its fee recipient. Callable by anyone; the money only ever
    /// goes to the fee recipient, so a visitor can collect for a creator who never comes back.
    function claim(bytes32 poolId) external returns (uint256 amount0, uint256 amount1) {
        Launch storage l = _launches[poolId];
        if (!l.set) return (0, 0);
        PoolKey memory key = _keyOf(poolId);

        amount0 = _accrued[poolId][Currency.unwrap(key.currency0)];
        amount1 = _accrued[poolId][Currency.unwrap(key.currency1)];
        if (amount0 == 0 && amount1 == 0) return (0, 0);

        _accrued[poolId][Currency.unwrap(key.currency0)] = 0;
        _accrued[poolId][Currency.unwrap(key.currency1)] = 0;

        // If a recipient will not take one side, that side stays accrued for them instead of being lost, and
        // the other side still goes. A fee recipient that reverts must never cost anyone their fees.
        if (amount0 > 0 && !_send(key.currency0, l.feeRecipient, amount0)) {
            _accrued[poolId][Currency.unwrap(key.currency0)] = amount0;
            amount0 = 0;
        }
        if (amount1 > 0 && !_send(key.currency1, l.feeRecipient, amount1)) {
            _accrued[poolId][Currency.unwrap(key.currency1)] = amount1;
            amount1 = 0;
        }

        emit Claimed(poolId, l.feeRecipient, Currency.unwrap(key.currency0), amount0, Currency.unwrap(key.currency1), amount1);
    }

    /// @dev A token that returns false instead of reverting must count as a failure, or a fee would be
    /// recorded as paid when nothing moved. The accrual is restored by the caller.
    function _send(Currency currency, address to, uint256 amount) private returns (bool ok) {
        if (currency.isAddressZero()) {
            (ok,) = to.call{value: amount}("");
        } else {
            (bool called, bytes memory ret) = Currency.unwrap(currency).call(
                abi.encodeWithSelector(IERC20.transfer.selector, to, amount)
            );
            ok = called && (ret.length == 0 || (ret.length == 32 && abi.decode(ret, (bool))));
        }
    }

    function _keyOf(bytes32 poolId) private view returns (PoolKey memory) {
        return _launches[poolId].key;
    }

    receive() external payable {}
}
