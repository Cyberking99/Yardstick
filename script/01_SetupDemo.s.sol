// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";
import {IPermit2} from "permit2/src/interfaces/IPermit2.sol";

import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {Constants} from "@uniswap/v4-core/test/utils/Constants.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {HookMiner} from "@uniswap/v4-periphery/src/utils/HookMiner.sol";
import {AddressConstants} from "hookmate/constants/AddressConstants.sol";

import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";

import {YardstickHook} from "../src/YardstickHook.sol";
import {CuratorLeague} from "../src/CuratorLeague.sol";
import {EpochSettler} from "../src/EpochSettler.sol";

/// @notice One-shot testnet demo: deploys Yardstick (hook, league, EpochSettler upkeep), two test tokens, a pool with liquidity and two curator vaults.
/// @dev Reads PRIVATE_KEY from the environment (forge loads .env). Short periods suit a live demo:
///      EPOCH_LENGTH (default 1h), TWAP_WINDOW (default 5 min), MIN_TRACK_RECORD (default 1h).
///      Writes addresses to deployments/<chainId>.json.
contract SetupDemoScript is Script {
    using PoolIdLibrary for PoolKey;

    int24 constant TICK_SPACING = 60;
    uint24 constant LP_FEE = 3000;

    struct Deployment {
        YardstickHook hook;
        CuratorLeague league;
        EpochSettler settler;
        MockERC20 token0;
        MockERC20 token1;
        PoolKey key;
        uint256 vaultA;
        uint256 vaultB;
    }

    function run() external returns (Deployment memory d) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        IPoolManager poolManager = IPoolManager(AddressConstants.getPoolManagerAddress(block.chainid));
        IPositionManager positionManager =
            IPositionManager(payable(AddressConstants.getPositionManagerAddress(block.chainid)));
        IPermit2 permit2 = IPermit2(AddressConstants.getPermit2Address());
        address swapRouter = AddressConstants.getV4SwapRouterAddress(block.chainid);

        uint32 epochLength = uint32(vm.envOr("EPOCH_LENGTH", uint256(1 hours)));
        uint32 twapWindow = uint32(vm.envOr("TWAP_WINDOW", uint256(5 minutes)));
        uint32 minTrackRecord = uint32(vm.envOr("MIN_TRACK_RECORD", uint256(1 hours)));

        bytes memory args = abi.encode(poolManager, epochLength, twapWindow);
        (address expectedHook, bytes32 salt) = HookMiner.find(
            CREATE2_FACTORY,
            uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG),
            type(YardstickHook).creationCode,
            args
        );

        vm.startBroadcast(pk);

        // 1. Contracts
        d.hook = new YardstickHook{salt: salt}(poolManager, epochLength, twapWindow);
        require(address(d.hook) == expectedHook, "hook address mismatch");
        d.league = new CuratorLeague(d.hook, minTrackRecord);
        d.settler = new EpochSettler(d.hook);

        // 2. Test tokens
        MockERC20 a = new MockERC20("Yardstick Demo A", "YDA", 18);
        MockERC20 b = new MockERC20("Yardstick Demo B", "YDB", 18);
        (d.token0, d.token1) = address(a) < address(b) ? (a, b) : (b, a);
        MockERC20[2] memory tokens = [d.token0, d.token1];
        for (uint256 i; i < 2; ++i) {
            tokens[i].mint(deployer, 10_000_000e18);
            tokens[i].approve(address(permit2), type(uint256).max);
            tokens[i].approve(address(d.hook), type(uint256).max);
            tokens[i].approve(swapRouter, type(uint256).max);
            permit2.approve(address(tokens[i]), address(positionManager), type(uint160).max, type(uint48).max);
        }

        // 3. Pool at 1:1 with deep full-range liquidity
        d.key = PoolKey(
            Currency.wrap(address(d.token0)), Currency.wrap(address(d.token1)), LP_FEE, TICK_SPACING, IHooks(d.hook)
        );
        poolManager.initialize(d.key, Constants.SQRT_PRICE_1_1);
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(
            d.key,
            TickMath.minUsableTick(TICK_SPACING),
            TickMath.maxUsableTick(TICK_SPACING),
            uint256(1_000e18),
            type(uint128).max,
            type(uint128).max,
            deployer,
            Constants.ZERO_BYTES
        );
        params[1] = abi.encode(d.key.currency0, d.key.currency1);
        positionManager.modifyLiquidities(
            abi.encode(abi.encodePacked(uint8(Actions.MINT_POSITION), uint8(Actions.SETTLE_PAIR)), params),
            block.timestamp + 1 hours
        );

        // 4. Two curator vaults on the same benchmark range, with deposits
        d.vaultA = d.hook.createVault(d.key, -600, 600, 2_000);
        d.vaultB = d.hook.createVault(d.key, -600, 600, 1_000);
        d.hook.deposit(d.vaultA, 5e18, 5e18, 0, deployer);
        d.hook.deposit(d.vaultB, 5e18, 5e18, 0, deployer);

        vm.stopBroadcast();

        _record(d);
    }

    function _record(Deployment memory d) internal {
        string memory o = "deployment";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeAddress(o, "hook", address(d.hook));
        vm.serializeAddress(o, "league", address(d.league));
        vm.serializeAddress(o, "settler", address(d.settler));
        vm.serializeBytes(o, "upkeepCheckData", abi.encode(d.key.toId()));
        vm.serializeAddress(o, "token0", address(d.token0));
        vm.serializeAddress(o, "token1", address(d.token1));
        vm.serializeBytes32(o, "poolId", PoolId.unwrap(d.key.toId()));
        vm.serializeUint(o, "vaultA", d.vaultA);
        string memory json = vm.serializeUint(o, "vaultB", d.vaultB);
        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, path);
        console2.log("Deployment written to", path);
    }
}
