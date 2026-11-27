// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Vm} from "forge-std/Vm.sol";

import {YardstickBase} from "./YardstickBase.sol";
import {YardstickHook} from "../src/YardstickHook.sol";
import {EpochSettler} from "../src/EpochSettler.sol";

contract EpochSettlerTest is YardstickBase {
    EpochSettler settler;
    bytes checkData;
    address keeper = makeAddr("chainlinkForwarder");

    function setUp() public override {
        super.setUp();
        settler = new EpochSettler(hook);
        checkData = abi.encode(poolId);
    }

    function _check() internal view returns (bool needed, uint256[] memory ids, bytes memory performData) {
        (needed, performData) = settler.checkUpkeep(checkData);
        ids = abi.decode(performData, (uint256[]));
    }

    function test_checkUpkeep_falseWithoutVaults() public view {
        (bool needed, uint256[] memory ids,) = _check();
        assertFalse(needed);
        assertEq(ids.length, 0);
    }

    function test_checkUpkeep_falseBeforeEpochEnds() public {
        _deposit(alice, _createVault(), 10e18);
        _skip(EPOCH_LENGTH - 1);
        (bool needed,,) = _check();
        assertFalse(needed);
    }

    function test_checkUpkeep_skipsVaultsWithoutDeposits() public {
        uint256 funded = _createVault();
        _createVault(); // never receives a deposit
        _deposit(alice, funded, 10e18);
        _skip(EPOCH_LENGTH);

        (bool needed, uint256[] memory ids,) = _check();
        assertTrue(needed);
        assertEq(ids.length, 1);
        assertEq(ids[0], funded);
    }

    function test_performUpkeep_settlesAllDueVaultsAndResetsEpoch() public {
        uint256 a = _createVault();
        uint256 b = _createVault();
        _deposit(alice, a, 10e18);
        _deposit(alice, b, 10e18);
        _churn(10, 10e18);
        _skip(EPOCH_LENGTH);

        (bool needed, uint256[] memory ids, bytes memory performData) = _check();
        assertTrue(needed);
        assertEq(ids.length, 2);

        vm.recordLogs();
        vm.prank(keeper);
        settler.performUpkeep(performData);

        uint256 settledEvents;
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(hook) && logs[i].topics[0] == YardstickHook.Settled.selector) ++settledEvents;
        }
        assertEq(settledEvents, 2);
        assertEq(hook.getVault(a).lastSettled, vm.getBlockTimestamp());
        assertEq(hook.getVault(b).lastSettled, vm.getBlockTimestamp());

        (needed,,) = _check();
        assertFalse(needed, "nothing due until the next epoch ends");
    }

    function test_performUpkeep_revertsOnStaleData() public {
        _deposit(alice, _createVault(), 10e18);
        _skip(EPOCH_LENGTH);
        (,, bytes memory performData) = _check();
        settler.performUpkeep(performData);

        // Replaying the same data, or settling someone else's vault early, does nothing.
        vm.expectRevert(EpochSettler.NothingToSettle.selector);
        settler.performUpkeep(performData);
    }

    function test_performUpkeep_ignoresVaultsNotDue() public {
        uint256 early = _createVault();
        _deposit(alice, early, 10e18);
        _skip(EPOCH_LENGTH);
        uint256 late = _createVault();
        _deposit(alice, late, 10e18); // its epoch starts now

        uint256[] memory ids = new uint256[](2);
        (ids[0], ids[1]) = (late, early);
        settler.performUpkeep(abi.encode(ids));

        assertEq(hook.getVault(early).lastSettled, vm.getBlockTimestamp());
        assertEq(hook.getVault(late).lastSettled, vm.getBlockTimestamp(), "unchanged: set at its first deposit");
        assertFalse(settler.isDue(late));
    }

    function test_dueVaults_capsAtMaxBatch() public {
        uint256 total = settler.MAX_BATCH() + 2;
        for (uint256 i; i < total; ++i) {
            _deposit(alice, _createVault(), 1e18);
        }
        _skip(EPOCH_LENGTH);

        (, uint256[] memory ids, bytes memory performData) = _check();
        assertEq(ids.length, settler.MAX_BATCH());
        settler.performUpkeep(performData);

        // The remainder is picked up by the next upkeep.
        (bool needed, uint256[] memory rest,) = _check();
        assertTrue(needed);
        assertEq(rest.length, 2);
    }
}
