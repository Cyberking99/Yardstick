// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";

import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IUniswapV4Router04} from "hookmate/interfaces/router/IUniswapV4Router04.sol";
import {AddressConstants} from "hookmate/constants/AddressConstants.sol";

import {YardstickHook} from "../src/YardstickHook.sol";
import {EpochSettler} from "../src/EpochSettler.sol";

/// @notice Gives the live demo a real track record: the curator of vault A narrows its range around the price,
///         then round-trip swaps generate fees. A narrow range earns more fees per unit of value than the
///         ±600 benchmark, so vault A shows alpha above 1 while vault B (still on the benchmark range) stays near 1.
///         Finally EpochSettler.performUpkeep settles every due vault, the same call Chainlink Automation makes.
/// @dev Reads PRIVATE_KEY (forge loads .env) and deployments/<chainId>.json. The signer must be vault A's curator
///      and hold the demo tokens with router approval (true for the SetupDemo deployer).
///      Env: REBALANCE (default true), ROUND_TRIPS (default 20), SWAP_AMOUNT (default 3e18), SETTLE (default true),
///      NARROW_TICKS (default 120).
contract DemoActivityScript is Script {
    using stdJson for string;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        string memory json = vm.readFile(string.concat("deployments/", vm.toString(block.chainid), ".json"));
        YardstickHook hook = YardstickHook(json.readAddress(".hook"));
        EpochSettler settler = EpochSettler(json.readAddress(".settler"));
        uint256 vaultA = json.readUint(".vaultA");
        uint256 vaultB = json.readUint(".vaultB");
        PoolKey memory key = PoolKey(
            Currency.wrap(json.readAddress(".token0")),
            Currency.wrap(json.readAddress(".token1")),
            3000,
            60,
            IHooks(address(hook))
        );
        IUniswapV4Router04 router = IUniswapV4Router04(payable(AddressConstants.getV4SwapRouterAddress(block.chainid)));

        bool doRebalance = vm.envOr("REBALANCE", true);
        uint256 roundTrips = vm.envOr("ROUND_TRIPS", uint256(20));
        uint256 swapAmount = vm.envOr("SWAP_AMOUNT", uint256(3e18));
        bool doSettle = vm.envOr("SETTLE", true);
        int24 narrow = int24(int256(vm.envOr("NARROW_TICKS", uint256(120))));

        vm.startBroadcast(pk);

        if (doRebalance) {
            // Symmetric range around the 1:1 price, so the token ratio barely changes and no swap is needed.
            hook.rebalance(vaultA, -narrow, narrow, false, 0);
            console2.log("Vault A rebalanced to +/- ticks:", uint256(int256(narrow)));
        }

        address me = vm.addr(pk);
        for (uint256 i; i < roundTrips; ++i) {
            router.swapExactTokensForTokens(swapAmount, 0, true, key, "", me, block.timestamp + 600);
            router.swapExactTokensForTokens(swapAmount, 0, false, key, "", me, block.timestamp + 600);
        }
        console2.log("Round-trip swaps:", roundTrips);

        if (doSettle) {
            uint256[] memory ids = new uint256[](2);
            (ids[0], ids[1]) = (vaultA, vaultB);
            settler.performUpkeep(abi.encode(ids));
            console2.log("Settled vaults via EpochSettler.performUpkeep");
        }

        vm.stopBroadcast();

        for (uint256 v = vaultA; v <= vaultB; ++v) {
            YardstickHook.Performance memory p = hook.performance(v);
            console2.log("vault", v);
            console2.log("  alpha (1e18 = benchmark)", p.alpha);
        }
    }
}
