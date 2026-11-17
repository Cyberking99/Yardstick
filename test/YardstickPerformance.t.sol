// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {YardstickBase} from "./YardstickBase.sol";
import {YardstickHook} from "../src/YardstickHook.sol";

contract YardstickPerformanceTest is YardstickBase {
    function _churn(uint256 rounds, uint256 size) internal {
        for (uint256 i; i < rounds; ++i) {
            _skip(60);
            _swap(true, size);
            _skip(60);
            _swap(false, size);
        }
    }

    function test_performance_startsAtOne() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        YardstickHook.Performance memory p = hook.performance(id);
        assertApproxEqRel(p.vaultIndex, 1e18, 1e12);
        assertApproxEqRel(p.benchIndex, 1e18, 1e12);
        assertApproxEqRel(p.alpha, 1e18, 1e12);
        assertEq(p.highWaterMark, 1e18);
    }

    function test_performance_passiveCuratorMatchesBenchmark() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        _churn(20, 10e18);

        YardstickHook.Performance memory p = hook.performance(id);
        assertGt(p.benchIndex, 1e18, "benchmark earned fees");
        assertGt(p.vaultIndex, 1e18, "vault earned fees");
        // Same range, never moved: the only difference is the vault compounding its fees.
        assertApproxEqRel(p.alpha, 1e18, 0.001e18);
    }

    function test_performance_benchmarkIncludesImpermanentLoss() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        _skip(60);
        _swap(true, 300e18); // large move down, mostly out of the vault's range
        _skip(1 hours); // let the TWAP catch up

        YardstickHook.Performance memory p = hook.performance(id);
        assertLt(p.benchIndex, 1e18, "passive LP lost value to the price move");
        assertLt(p.vaultIndex, 1e18, "vault lost value to the price move");
        assertApproxEqRel(p.alpha, 1e18, 0.001e18, "both suffered the same IL");
    }

    function test_performance_ignoresSameBlockPriceManipulation() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        _skip(1 hours);
        YardstickHook.Performance memory before = hook.performance(id);

        _swap(false, 400e18); // push the price up hard in this block
        YardstickHook.Performance memory afterPush = hook.performance(id);
        // The push pays real swap fees (~0.15% to the vault), which count. The price move itself does not.
        assertApproxEqRel(afterPush.vaultIndex, before.vaultIndex, 0.005e18);
        assertApproxEqRel(afterPush.benchIndex, before.benchIndex, 0.005e18);
        assertApproxEqRel(afterPush.alpha, before.alpha, 0.001e18);
    }

    function test_settle_revertsBeforeEpochEnds() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        _skip(EPOCH_LENGTH - 1);
        vm.expectRevert(YardstickHook.EpochNotOver.selector);
        hook.settle(id);
    }

    function test_settle_revertsWithoutDeposits() public {
        uint256 id = _createVault();
        vm.expectRevert(YardstickHook.NoDeposits.selector);
        hook.settle(id);
    }

    function test_settle_passiveCuratorEarnsAlmostNothing() public {
        uint256 id = _createVault();
        _deposit(alice, id, 100e18);
        _churn(20, 10e18);
        _skip(EPOCH_LENGTH);

        uint256 supply = hook.getVault(id).totalSupply;
        uint256 feeShares = hook.settle(id);
        // At most 20% of the ~0.1% compounding edge.
        assertLe(feeShares, supply / 1_000);
        assertEq(hook.balanceOf(curator, id), feeShares);
    }

    function test_createVault_revertsWhenFeeTooHigh() public {
        vm.prank(curator);
        vm.expectRevert(YardstickHook.FeeTooHigh.selector);
        hook.createVault(poolKey, RANGE_LOWER, RANGE_UPPER, 5_001);
    }
}
