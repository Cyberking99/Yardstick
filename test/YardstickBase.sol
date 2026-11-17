// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";

import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Constants} from "@uniswap/v4-core/test/utils/Constants.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";

import {EasyPosm} from "./utils/libraries/EasyPosm.sol";
import {BaseTest} from "./utils/BaseTest.sol";

import {YardstickHook} from "../src/YardstickHook.sol";

/// @notice Shared setup: a Yardstick pool at price 1:1 with deep full-range liquidity from a third party.
abstract contract YardstickBase is BaseTest {
    using EasyPosm for IPositionManager;
    using PoolIdLibrary for PoolKey;

    Currency currency0;
    Currency currency1;
    PoolKey poolKey;
    PoolId poolId;
    YardstickHook hook;

    address curator = makeAddr("curator");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    int24 constant TICK_SPACING = 60;
    int24 constant RANGE_LOWER = -600;
    int24 constant RANGE_UPPER = 600;
    uint32 constant EPOCH_LENGTH = 1 days;
    uint32 constant TWAP_WINDOW = 10 minutes;
    uint16 constant PERF_FEE_BPS = 2_000;

    function setUp() public virtual {
        deployArtifactsAndLabel();
        (currency0, currency1) = deployCurrencyPair();

        address flags = address(uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG) ^ (0x4444 << 144));
        deployCodeTo(
            "YardstickHook.sol:YardstickHook", abi.encode(poolManager, EPOCH_LENGTH, TWAP_WINDOW), flags
        );
        hook = YardstickHook(flags);
        vm.label(address(hook), "YardstickHook");

        poolKey = PoolKey(currency0, currency1, 3000, TICK_SPACING, IHooks(hook));
        poolId = poolKey.toId();
        poolManager.initialize(poolKey, Constants.SQRT_PRICE_1_1);

        // Third-party full-range liquidity so swaps have depth.
        positionManager.mint(
            poolKey,
            TickMath.minUsableTick(TICK_SPACING),
            TickMath.maxUsableTick(TICK_SPACING),
            1_000e18,
            type(uint256).max,
            type(uint256).max,
            address(this),
            block.timestamp,
            Constants.ZERO_BYTES
        );

        address[3] memory users = [curator, alice, bob];
        for (uint256 i; i < users.length; ++i) {
            _fund(users[i], 1_000_000e18);
        }
    }

    function _fund(address user, uint256 amount) internal {
        MockERC20(Currency.unwrap(currency0)).mint(user, amount);
        MockERC20(Currency.unwrap(currency1)).mint(user, amount);
        vm.startPrank(user);
        MockERC20(Currency.unwrap(currency0)).approve(address(hook), type(uint256).max);
        MockERC20(Currency.unwrap(currency1)).approve(address(hook), type(uint256).max);
        vm.stopPrank();
    }

    function _createVault() internal returns (uint256 vaultId) {
        vm.prank(curator);
        vaultId = hook.createVault(poolKey, RANGE_LOWER, RANGE_UPPER, PERF_FEE_BPS);
    }

    function _deposit(address user, uint256 vaultId, uint256 amount) internal returns (uint256 shares) {
        vm.prank(user);
        (shares,,) = hook.deposit(vaultId, amount, amount, 0, user);
    }

    /// @dev via-IR caches block.timestamp within a function, so tests must read time through the cheatcode.
    function _skip(uint256 secondsToSkip) internal {
        vm.warp(vm.getBlockTimestamp() + secondsToSkip);
    }

    /// @return amountOut Tokens received from the swap.
    function _swap(bool zeroForOne, uint256 amountIn) internal returns (uint256 amountOut) {
        BalanceDelta delta = swapRouter.swapExactTokensForTokens({
            amountIn: amountIn,
            amountOutMin: 0,
            zeroForOne: zeroForOne,
            poolKey: poolKey,
            hookData: Constants.ZERO_BYTES,
            receiver: address(this),
            deadline: vm.getBlockTimestamp() + 1
        });
        amountOut = uint256(int256(zeroForOne ? delta.amount1() : delta.amount0()));
    }

    /// @dev Round trips that sell `size` token0 and buy back with exactly what was received, so the price stays
    ///      put (apart from fees) while LPs in range earn fees.
    function _churn(uint256 rounds, uint256 size) internal {
        for (uint256 i; i < rounds; ++i) {
            _skip(60);
            uint256 out = _swap(true, size);
            _skip(60);
            _swap(false, out);
        }
    }

    function _balances(address user) internal view returns (uint256, uint256) {
        return (currency0.balanceOf(user), currency1.balanceOf(user));
    }
}
