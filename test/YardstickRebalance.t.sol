// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";

import {YardstickBase} from "./YardstickBase.sol";
import {YardstickHook} from "../src/YardstickHook.sol";

contract YardstickRebalanceTest is YardstickBase {
    using StateLibrary for IPoolManager;

    function _tick() internal view returns (int24 tick) {
        (, tick,,) = poolManager.getSlot0(poolId);
    }

    /// @dev Range of +/- `halfWidth` ticks around the current TWAP tick, aligned to the tick spacing.
    function _rangeAroundMark(int24 halfWidth) internal view returns (int24 lower, int24 upper) {
        int24 mark = hook.twapTick(poolId, TWAP_WINDOW);
        int24 center = mark / TICK_SPACING * TICK_SPACING;
        if (mark < 0 && mark % TICK_SPACING != 0) center -= TICK_SPACING;
        return (center - halfWidth, center + halfWidth + TICK_SPACING);
    }


    function _valueInToken1(uint256 vaultId) internal view returns (uint256) {
        (uint256 t0, uint256 t1) = hook.vaultTotals(vaultId);
        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(poolId);
        uint256 price = uint256(sqrtPriceX96) * uint256(sqrtPriceX96) >> 96;
        return (t0 * price >> 96) + t1;
    }

    // ---------------------------------------------------------------- guards

    function test_rebalance_onlyCurator() public {
        uint256 id = _createVault();
        _deposit(alice, id, 10e18);
        vm.prank(alice);
        vm.expectRevert(YardstickHook.NotCurator.selector);
        hook.rebalance(id, -300, 300, false, 0);
    }

    function test_rebalance_enforcesCooldown() public {
        uint256 id = _createVault();
        _deposit(alice, id, 10e18);
        vm.prank(curator);
        hook.rebalance(id, -300, 300, false, 0);

        _skip(30 minutes);
        vm.prank(curator);
        vm.expectRevert(YardstickHook.RebalanceCooldown.selector);
        hook.rebalance(id, -600, 600, false, 0);

        _skip(30 minutes);
        vm.prank(curator);
        hook.rebalance(id, -600, 600, false, 0);
    }

    function test_rebalance_revertsWhenSpotIsPushedAwayFromTwap() public {
        uint256 id = _createVault();
        _deposit(alice, id, 10e18);
        _skip(1 hours);
        _swap(true, 100e18); // push spot far below the TWAP in this block
        vm.prank(curator);
        vm.expectRevert(YardstickHook.PriceDeviation.selector);
        hook.rebalance(id, -300, 300, false, 0);
    }

    function test_rebalance_rangeMustContainTwap() public {
        uint256 id = _createVault();
        _deposit(alice, id, 10e18);
        vm.prank(curator);
        vm.expectRevert(YardstickHook.InvalidRange.selector);
        hook.rebalance(id, 600, 1200, false, 0);
    }

    function test_rebalance_swapCannotMovePricePastTwapBand() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        (uint256 t0,) = hook.vaultTotals(id);
        vm.prank(curator);
        hook.rebalance(id, -300, 300, true, t0); // tries to dump everything
        assertGe(_tick(), -hook.MAX_TWAP_DEVIATION());
    }

    // ---------------------------------------------------------------- accounting

    function test_rebalance_keepsValueAndBenchmark() public {
        uint256 id = _createVault();
        _deposit(alice, id, 10e18);
        uint256 valueBefore = _valueInToken1(id);
        uint256 benchBefore = hook.performance(id).benchValue;

        vm.prank(curator);
        hook.rebalance(id, -300, 300, false, 0);

        YardstickHook.Vault memory v = hook.getVault(id);
        assertEq(v.tickLower, -300);
        assertEq(v.tickUpper, 300);
        assertEq(v.benchLower, RANGE_LOWER, "benchmark never moves");
        assertEq(v.benchUpper, RANGE_UPPER, "benchmark never moves");
        assertEq(hook.dustLiquidity(id), hook.DUST_LIQUIDITY());
        assertApproxEqRel(_valueInToken1(id), valueBefore, 1e12, "moving liquidity creates or destroys no value");
        assertEq(hook.performance(id).benchValue, benchBefore);
    }

    function test_rebalance_thenWithdrawReturnsEverything() public {
        uint256 id = _createVault();
        uint256 shares = _deposit(alice, id, 10e18);
        vm.prank(curator);
        hook.rebalance(id, -300, 300, false, 0);

        uint256 value = _valueInToken1(id);
        vm.prank(alice);
        (uint256 out0, uint256 out1) = hook.withdraw(id, shares, 0, 0, alice);
        assertApproxEqRel(out0 + out1, value, 1e14);
    }

    // ---------------------------------------------------------------- demo scenarios

    /// @notice The price leaves the benchmark range. A good curator follows it, keeps earning fees and gets paid.
    function test_scenario_goodCuratorBeatsBenchmarkAndGetsPaid() public {
        uint256 id = _createVault();
        _deposit(alice, id, 5e18);

        _skip(60);
        _swap(true, 150e18); // the market moves well below the benchmark range
        _skip(1 hours);
        assertLt(_tick(), RANGE_LOWER);

        // Curator re-centers on the new price, swapping about half the (all-token0) vault into token1.
        (int24 lower, int24 upper) = _rangeAroundMark(600);
        (uint256 t0,) = hook.vaultTotals(id);
        vm.prank(curator);
        hook.rebalance(id, lower, upper, true, t0 / 2);

        _churn(30, 10e18); // trading continues around the new price
        (lower, upper) = (hook.getVault(id).tickLower, hook.getVault(id).tickUpper);
        assertTrue(_tick() >= lower && _tick() < upper, "price stayed in the curator's range");

        _skip(EPOCH_LENGTH);
        YardstickHook.Performance memory p = hook.performance(id);
        assertGt(p.alpha, 1.001e18, "curator beat the passive benchmark");

        uint256 feeShares = hook.settle(id);
        assertGt(feeShares, 0, "curator is paid for the outperformance");
        assertEq(hook.balanceOf(curator, id), feeShares);
        uint256 hwm = hook.getVault(id).highWaterMark;
        assertGt(hwm, 1e18);
        assertLt(hwm, p.alpha, "mark is set at post-fee alpha");

        // No further outperformance next epoch: no meaningful further fee. (Alpha still drifts by dust as the
        // TWAP moves, because the vault and the benchmark hold different token mixes.)
        _skip(EPOCH_LENGTH);
        assertLe(hook.settle(id), hook.getVault(id).totalSupply / 1e12);
    }

    /// @notice A curator bets on a narrow range, the price drifts out of it, and the passive benchmark wins.
    function test_scenario_badCuratorTrailsBenchmarkAndEarnsNothing() public {
        uint256 id = _createVault();
        _deposit(alice, id, 5e18);

        vm.prank(curator);
        hook.rebalance(id, -60, 60, false, 0);

        _skip(60);
        _swap(true, 15e18); // price drifts down, out of the narrow range but inside the benchmark range
        assertLt(_tick(), -60);
        assertGt(_tick(), RANGE_LOWER);
        _churn(30, 2e18);

        _skip(EPOCH_LENGTH);
        YardstickHook.Performance memory p = hook.performance(id);
        assertLt(p.alpha, 1e18, "passive benchmark beat the curator");
        assertEq(hook.settle(id), 0, "no performance fee");
        assertEq(hook.balanceOf(curator, id), 0);
    }
}
