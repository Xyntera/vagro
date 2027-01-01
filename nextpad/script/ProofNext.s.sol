// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {NextPad} from "../src/NextPad.sol";
import {NextPadHook} from "../src/NextPadHook.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract Trader {
    IPoolManager public immutable pm;
    constructor(IPoolManager pm_) { pm = pm_; }

    function buy(PoolKey calldata key, uint256 amountIn, address to) external payable returns (uint256) {
        return abi.decode(pm.unlock(abi.encode(key, amountIn, to)), (uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(pm), "only pm");
        (PoolKey memory key, uint256 amountIn, address to) = abi.decode(data, (PoolKey, uint256, address));
        pm.settle{value: amountIn}();
        BalanceDelta d = pm.swap(
            key,
            IPoolManager.SwapParams({zeroForOne: true, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: 4295128740}),
            ""
        );
        if (d.amount0() < 0) {
            uint256 owed = uint256(uint128(-d.amount0()));
            if (owed > amountIn) pm.settle{value: owed - amountIn}();
        }
        uint256 out = uint256(uint128(d.amount1()));
        pm.take(key.currency1, to, out);
        return abi.encode(out);
    }

    receive() external payable {}
}

/// @notice One proof launch through the live pad, then one buy through its pool.
contract ProofNext is Script {
    address constant PM = 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32;
    address constant PAD = 0x6bc33EE9c8fa19110d500Eae15120A6EFe2c3Fdb;
    address constant HOOK = 0x573655882d7996F729A6B13E60fd5809034dc0c8;
    address constant DEPLOYER = 0x44c5048F2e0F548894Ae2c2360F00faA08f20867;

    function run() external {
        vm.startBroadcast(DEPLOYER);

        NextPad pad = NextPad(PAD);
        NextPad.LaunchParams memory p = NextPad.LaunchParams({
            name: "Next Test",
            symbol: "NXT",
            supply: 1_000_000_000e18,
            contractURI: "https://www.vagro.xyz",
            fee: 30_000,
            tickSpacing: 200,
            seedTokens: 1_000_000_000e18,
            openingFdv: 10e18,
            taxBps: 0,
            creatorFeeBps: 100,
            taxRecipient: address(0),
            feeRecipient: address(0),
            passportId: bytes32("passport-1"),
            placeId: bytes32("kochi"),
            handle: bytes32("nexttest")
        });
        (address token, bytes32 poolId) = pad.launch(p);

        Trader trader = new Trader(IPoolManager(PM));
        uint256 out = trader.buy{value: 0.0003 ether}(
            PoolKey(Currency.wrap(address(0)), Currency.wrap(token), 30_000, 200, IHooks(HOOK)),
            0.0003 ether,
            DEPLOYER
        );

        vm.stopBroadcast();

        console.log("token", token);
        console.logBytes32(poolId);
        console.log("trader", address(trader));
        console.log("bought", out);
        console.log("token balance", IERC20(token).balanceOf(DEPLOYER));
        console.log("accrued okb", NextPadHook(payable(HOOK)).accrued(poolId, address(0)));
    }
}
