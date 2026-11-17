// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";

import {YardstickBase} from "./YardstickBase.sol";
import {TwapOracle} from "../src/base/TwapOracle.sol";

contract YardstickOracleTest is YardstickBase {
    using StateLibrary for IPoolManager;

    function _tick() internal view returns (int24 tick) {
        (, tick,,) = poolManager.getSlot0(poolId);
    }

    function test_twap_zeroWindowIsSpot() public view {
        assertEq(hook.twapTick(poolId, 0), _tick());
    }

    function test_twap_revertsBeforeEnoughHistory() public {
        vm.warp(block.timestamp + 100);
        vm.expectRevert(TwapOracle.OracleTooYoung.selector);
        hook.twapTick(poolId, 1_000);
    }

    function test_twap_isTimeWeighted() public {
        vm.warp(block.timestamp + 100); // 100s at tick 0
        _swap(false, 100e18); // push the price up
        int24 moved = _tick();
        assertGt(moved, 0);
        vm.warp(block.timestamp + 100); // 100s at the new tick

        int24 twap = hook.twapTick(poolId, 200);
        assertApproxEqAbs(int256(twap), int256(moved) / 2, 1);
        assertEq(hook.twapTick(poolId, 100), moved);
    }

    function test_twap_resistsSameBlockManipulation() public {
        vm.warp(block.timestamp + 600);
        _swap(true, 400e18); // large push down in this block
        assertLt(_tick(), -1_000);
        // The 10-minute average still reads the pre-manipulation price.
        assertEq(hook.twapTick(poolId, 600), 0);
    }

    function test_twap_interpolatesAcrossManyObservations() public {
        int256 weightedSum;
        for (uint256 i; i < 10; ++i) {
            vm.warp(block.timestamp + 30);
            weightedSum += int256(_tick()) * 30;
            _swap(i % 2 == 0, 20e18);
        }
        vm.warp(block.timestamp + 30);
        weightedSum += int256(_tick()) * 30;

        assertApproxEqAbs(int256(hook.twapTick(poolId, 330)), weightedSum / 330, 1);
    }
}
