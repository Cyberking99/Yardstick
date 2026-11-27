// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {HookMiner} from "@uniswap/v4-periphery/src/utils/HookMiner.sol";

import {BaseScript} from "./base/BaseScript.sol";

import {YardstickHook} from "../src/YardstickHook.sol";
import {CuratorLeague} from "../src/CuratorLeague.sol";
import {EpochSettler} from "../src/EpochSettler.sol";

/// @notice Mines a hook address with the right permission flags, then deploys YardstickHook, CuratorLeague and the EpochSettler upkeep.
/// @dev Optional env vars (seconds): EPOCH_LENGTH (default 1 day), TWAP_WINDOW (default 10 min),
///      MIN_TRACK_RECORD (default 1 day). Use shorter values for a live demo on a testnet.
contract DeployYardstickScript is BaseScript {
    function run() public returns (YardstickHook hook, CuratorLeague league, EpochSettler settler) {
        uint32 epochLength = uint32(vm.envOr("EPOCH_LENGTH", uint256(1 days)));
        uint32 twapWindow = uint32(vm.envOr("TWAP_WINDOW", uint256(10 minutes)));
        uint32 minTrackRecord = uint32(vm.envOr("MIN_TRACK_RECORD", uint256(1 days)));

        uint160 flags = uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG);
        bytes memory constructorArgs = abi.encode(poolManager, epochLength, twapWindow);
        (address hookAddress, bytes32 salt) =
            HookMiner.find(CREATE2_FACTORY, flags, type(YardstickHook).creationCode, constructorArgs);

        vm.startBroadcast();
        hook = new YardstickHook{salt: salt}(poolManager, epochLength, twapWindow);
        league = new CuratorLeague(hook, minTrackRecord);
        settler = new EpochSettler(hook);
        vm.stopBroadcast();

        require(address(hook) == hookAddress, "DeployYardstickScript: hook address mismatch");
    }
}
