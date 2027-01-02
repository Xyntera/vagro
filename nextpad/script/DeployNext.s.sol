// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {NextPadHook} from "../src/NextPadHook.sol";
import {NextPad} from "../src/NextPad.sol";
import {EmberLocker} from "../src/EmberLocker.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Trader} from "./ProofNext.s.sol";

/// @notice Dry run: deploy the hook at a mined address and the pad, on a fork of X Layer mainnet.
contract DeployNext is Script {
    address constant PM = 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32;
    address constant LOCKER = 0x569e75cb9238dA74Ecc87A1152237C4730b132EF;
    address constant DEPLOYER = 0x44c5048F2e0F548894Ae2c2360F00faA08f20867;
    /// @dev forge deploys `new X{salt:}` through the canonical CREATE2 deployer, so the mined address
    /// has to be computed against that, not against the sender.
    address constant CREATE2 = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    function run() external {
        vm.startBroadcast(DEPLOYER);
        bytes memory code = abi.encodePacked(type(NextPadHook).creationCode, abi.encode(PM));
        bytes32 hash = keccak256(code);
        bytes32 salt;
        address predicted;
        // SALT_SEED moves the search off a salt whose address is already taken. It exists because this
        // script now runs a launch and a trade as well: on a fork of mainnet after a real deploy, salt 0
        // mines the hook address that is already on chain and the CREATE2 collides. Pass a fresh seed.
        uint256 seedStart = vm.envOr("SALT_SEED", uint256(0));
        for (uint256 i = seedStart; i < seedStart + 500_000; i++) {
            salt = bytes32(i);
            predicted = vm.computeCreate2Address(salt, hash, CREATE2);
            if (uint160(predicted) & 0x3FFF == 0xC8) break;
        }
        // The loop breaks on a mined address whose low bits are 0xC8, but if nothing in its range matched it
        // would fall through and deploy at the last salt anyway. A hook without beforeSwapReturnsDelta takes
        // its fee through take() and has the delta ignored, leaving the pool short by every fee it took, so
        // the flag is asserted on the deployed address rather than trusted from the search.
        NextPadHook hook = new NextPadHook{salt: salt}(IPoolManager(PM));
        require(address(hook) == predicted, "salt mismatch");
        require(uint160(address(hook)) & 0x3FFF == 0xC8, "hook flags missing");
        // The Ember locker at LOCKER is already bound to the Ember launchpad for good, and setLaunchpad
        // refuses a second binding, so NextPad gets its own locker. It is the same code, permissionless.
        EmberLocker locker = new EmberLocker(IPoolManager(PM));
        NextPad pad = new NextPad(IPoolManager(PM), locker, hook);
        hook.setLaunchpad(address(pad));
        locker.setLaunchpad(address(pad));
        // A deploy that binds and stops proves two thirds of the path. It cannot see a pad that deploys
        // and then fails every launch, which is exactly what the Ember locker binding did to the first
        // version of this script. So the run ends with a real launch and a real buy: if the pad cannot
        // launch, this fails on the fork instead of on mainnet.
        // The addresses it prints are fork addresses and depend on the deployer's nonce, so they are shape
        // only - the live ones come from the broadcast.
        NextPad.LaunchParams memory p = NextPad.LaunchParams({
            name: "Next Fork Test",
            symbol: "NXTF",
            supply: 1_000_000_000e18,
            contractURI: "https://www.vagro.xyz",
            fee: 500,
            tickSpacing: 10,
            seedTokens: 1_000_000_000e18,
            openingFdv: 10e18,
            taxBps: 0,
            creatorFeeBps: 300,
            taxRecipient: address(0),
            feeRecipient: address(0),
            passportId: bytes32("fork-passport"),
            placeId: bytes32("fork-place"),
            handle: bytes32("forkhandle")
        });
        (address token, bytes32 poolId) = pad.launch(p);
        Trader trader = new Trader(IPoolManager(PM));
        uint256 out = trader.buy{value: 0.0003 ether}(
            PoolKey(Currency.wrap(address(0)), Currency.wrap(token), 500, 10, IHooks(address(hook))),
            0.0003 ether,
            DEPLOYER
        );

        vm.stopBroadcast();
        console.log("launched token", token);
        console.logBytes32(poolId);
        console.log("bought on the fork", out);
        console.log("fee accrued", hook.accrued(poolId, address(0)));
        console.log("salt", uint256(salt));
        console.log("hook", address(hook));
        console.log("locker", address(locker));
        console.log("pad", address(pad));
    }
}
