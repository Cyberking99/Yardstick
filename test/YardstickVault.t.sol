// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";

import {YardstickBase} from "./YardstickBase.sol";
import {YardstickHook} from "../src/YardstickHook.sol";

contract YardstickVaultTest is YardstickBase {
    using StateLibrary for IPoolManager;

    function test_createVault_storesRangeAndBenchmark() public {
        uint256 id = _createVault();
        YardstickHook.Vault memory v = hook.getVault(id);
        assertEq(v.curator, curator);
        assertEq(v.tickLower, RANGE_LOWER);
        assertEq(v.tickUpper, RANGE_UPPER);
        assertEq(v.benchLower, RANGE_LOWER);
        assertEq(v.benchUpper, RANGE_UPPER);
        assertEq(hook.vaultCount(), 1);
    }

    function test_createVault_initializesBenchmarkTicksWithDust() public {
        uint256 id = _createVault();
        assertEq(hook.dustLiquidity(id), hook.DUST_LIQUIDITY());
        (uint128 grossLower,) = poolManager.getTickLiquidity(poolId, RANGE_LOWER);
        (uint128 grossUpper,) = poolManager.getTickLiquidity(poolId, RANGE_UPPER);
        assertEq(grossLower, hook.DUST_LIQUIDITY());
        assertEq(grossUpper, hook.DUST_LIQUIDITY());
    }

    function test_createVault_revertsWhenRangeNotCentered() public {
        vm.prank(curator);
        vm.expectRevert(YardstickHook.RangeNotCentered.selector);
        hook.createVault(poolKey, -60, 1200, PERF_FEE_BPS); // current tick 0 sits far below the middle

        vm.prank(curator);
        vm.expectRevert(YardstickHook.RangeNotCentered.selector);
        hook.createVault(poolKey, 60, 600, PERF_FEE_BPS); // current tick outside the range
    }

    function test_createVault_revertsOnBadTicks() public {
        vm.prank(curator);
        vm.expectRevert(YardstickHook.InvalidRange.selector);
        hook.createVault(poolKey, -610, 600, PERF_FEE_BPS);
    }

    function test_firstDeposit_locksMinimumShares() public {
        uint256 id = _createVault();
        uint256 shares = _deposit(alice, id, 100e18);
        assertEq(hook.balanceOf(address(0xdEaD), id), hook.MIN_SHARES());
        assertEq(hook.getVault(id).totalSupply, shares + hook.MIN_SHARES());
        assertGt(hook.getVault(id).liquidity, 0);
    }

    function test_depositWithdraw_roundTripLosesOnlyDust() public {
        uint256 id = _createVault();
        (uint256 a0, uint256 a1) = _balances(alice);
        uint256 shares = _deposit(alice, id, 100e18);

        vm.prank(alice);
        hook.withdraw(id, shares, 0, 0, alice);

        (uint256 b0, uint256 b1) = _balances(alice);
        assertApproxEqAbs(b0, a0, 1e6, "token0 round trip");
        assertApproxEqAbs(b1, a1, 1e6, "token1 round trip");
        assertLe(b0, a0, "never withdraw more than deposited");
        assertLe(b1, a1, "never withdraw more than deposited");
    }

    function test_withdraw_neverTouchesDust() public {
        uint256 id = _createVault();
        uint256 shares = _deposit(alice, id, 100e18);
        vm.prank(alice);
        hook.withdraw(id, shares, 0, 0, alice);
        assertEq(hook.dustLiquidity(id), hook.DUST_LIQUIDITY());
    }

    function test_feesAccrueToDepositors() public {
        uint256 id = _createVault();
        uint256 shares = _deposit(alice, id, 100e18);

        for (uint256 i; i < 5; ++i) {
            _swap(true, 5e18);
            _swap(false, 5e18);
        }

        (uint256 t0, uint256 t1) = hook.vaultTotals(id);
        (uint256 a0, uint256 a1) = _balances(alice);
        vm.prank(alice);
        (uint256 out0, uint256 out1) = hook.withdraw(id, shares, 0, 0, alice);
        (uint256 b0, uint256 b1) = _balances(alice);

        assertEq(b0 - a0, out0);
        assertEq(b1 - a1, out1);
        // Alice owns almost the whole vault, so she gets almost all of its value, fees included.
        assertApproxEqRel(out0 + out1, t0 + t1, 1e12);
        assertGt(out0 + out1, 200e18, "earned fees on top of 200e18 deposited");
    }

    function test_secondDepositor_doesNotDiluteFirst() public {
        uint256 id = _createVault();
        uint256 aliceShares = _deposit(alice, id, 100e18);
        for (uint256 i; i < 5; ++i) {
            _swap(true, 5e18);
            _swap(false, 5e18);
        }

        (uint256 t0, uint256 t1) = hook.vaultTotals(id);
        uint256 supply = hook.getVault(id).totalSupply;
        uint256 aliceValueBefore = (t0 + t1) * aliceShares / supply;

        _deposit(bob, id, 100e18);

        (t0, t1) = hook.vaultTotals(id);
        supply = hook.getVault(id).totalSupply;
        uint256 aliceValueAfter = (t0 + t1) * aliceShares / supply;
        assertGe(aliceValueAfter + 2, aliceValueBefore, "bob's deposit must not dilute alice");
    }

    function test_directDonation_doesNotChangeSharePrice() public {
        uint256 id = _createVault();
        _deposit(alice, id, 1e18);
        (uint256 t0, uint256 t1) = hook.vaultTotals(id);

        // An attacker sends tokens straight to the hook; vault accounting ignores them.
        vm.startPrank(bob);
        currency0.transfer(address(hook), 50e18);
        currency1.transfer(address(hook), 50e18);
        vm.stopPrank();

        (uint256 u0, uint256 u1) = hook.vaultTotals(id);
        assertEq(u0, t0);
        assertEq(u1, t1);
    }

    function test_withdraw_revertsOnInsufficientShares() public {
        uint256 id = _createVault();
        uint256 shares = _deposit(alice, id, 10e18);
        vm.prank(bob);
        vm.expectRevert(YardstickHook.InsufficientShares.selector);
        hook.withdraw(id, shares, 0, 0, bob);
    }

    function testFuzz_depositWithdraw_neverProfitsWithoutFees(uint256 amount) public {
        amount = bound(amount, 1e12, 500_000e18);
        uint256 id = _createVault();
        _deposit(bob, id, 1e18); // someone else is already in the vault

        (uint256 a0, uint256 a1) = _balances(alice);
        uint256 shares = _deposit(alice, id, amount);
        vm.prank(alice);
        hook.withdraw(id, shares, 0, 0, alice);
        (uint256 b0, uint256 b1) = _balances(alice);

        assertLe(b0, a0);
        assertLe(b1, a1);
    }
}
