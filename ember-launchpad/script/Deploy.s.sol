// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";

import {EmberLocker} from "../src/EmberLocker.sol";
import {EmberLaunchpad} from "../src/EmberLaunchpad.sol";

/// @notice Deploys Ember on X Layer: the locker, the launchpad, the binding between them, and EMBER
/// as the first launch through it.
/// Usage: PRIVATE_KEY=0x... forge script script/Deploy.s.sol --rpc-url https://rpc.xlayer.tech --broadcast
contract Deploy is Script {
    address constant POOL_MANAGER = 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        IPoolManager pm = IPoolManager(vm.envOr("POOL_MANAGER", POOL_MANAGER));

        vm.startBroadcast(pk);

        EmberLocker locker = new EmberLocker(pm);
        EmberLaunchpad pad = new EmberLaunchpad(pm, locker);
        locker.setLaunchpad(address(pad));

        EmberLaunchpad.LaunchParams memory p = EmberLaunchpad.LaunchParams({
            name: "Ember",
            symbol: "EMBER",
            supply: 1_000_000_000e18,
            contractURI: "https://www.vagro.xyz",
            fee: 30_000,
            tickSpacing: 200,
            seedTokens: 1_000_000_000e18,
            openingFdv: 10e18,
            taxBps: 0,
            taxRecipient: address(0),
            feeRecipient: address(0)
        });

        (address token, bytes32 poolId) = pad.launch(p);

        vm.stopBroadcast();

        console2.log("pool manager", address(pm));
        console2.log("locker      ", address(locker));
        console2.log("launchpad   ", address(pad));
        console2.log("EMBER token ", token);
        console2.logBytes32(poolId);
    }
}
