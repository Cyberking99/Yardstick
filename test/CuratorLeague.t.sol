// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {YardstickBase} from "./YardstickBase.sol";
import {YardstickHook} from "../src/YardstickHook.sol";
import {CuratorLeague} from "../src/CuratorLeague.sol";

contract CuratorLeagueTest is YardstickBase {
    using StateLibrary for IPoolManager;

    CuratorLeague league;
    address carol = makeAddr("carol"); // a second curator
    address dave = makeAddr("dave"); // a third curator who shows up late

    function setUp() public override {
        super.setUp();
        league = new CuratorLeague(hook, 1 days);
        _fund(carol, 1_000_000e18);
        _fund(dave, 1_000_000e18);
        vm.startPrank(bob);
        IERC20(Currency.unwrap(currency0)).approve(address(league), type(uint256).max);
        IERC20(Currency.unwrap(currency1)).approve(address(league), type(uint256).max);
        vm.stopPrank();
    }

    function _tick() internal view returns (int24 tick) {
        (, tick,,) = poolManager.getSlot0(poolId);
    }

    /// @dev Two vaults on the same pool. The market drops out of both benchmark ranges; `curator` follows it and
    ///      `carol` stays put.
    function _runSeason() internal returns (uint256 follower, uint256 passive) {
        follower = _createVault();
        vm.prank(carol);
        passive = hook.createVault(poolKey, RANGE_LOWER, RANGE_UPPER, 1_000);
        _deposit(alice, follower, 5e18);
        _deposit(alice, passive, 5e18);

        _skip(60);
        _swap(true, 150e18);
        _skip(1 hours);

        int24 mark = hook.twapTick(poolId, TWAP_WINDOW);
        int24 center = (mark - TICK_SPACING + 1) / TICK_SPACING * TICK_SPACING;
        (uint256 t0,) = hook.vaultTotals(follower);
        vm.prank(curator);
        hook.rebalance(follower, center - 600, center + 600, true, t0 / 2);

        _churn(30, 10e18);
        _skip(1 days);
    }

    function test_leaderboard_ranksByAlpha() public {
        (uint256 follower, uint256 passive) = _runSeason();
        CuratorLeague.Standing[] memory board = league.leaderboard(poolId);
        assertEq(board.length, 2);
        assertEq(board[0].vaultId, follower);
        assertEq(board[0].curator, curator);
        assertEq(board[1].vaultId, passive);
        assertGt(board[0].alpha, board[1].alpha);
        assertTrue(board[0].eligible && board[1].eligible);
    }

    function test_deposit_routesToLeaderAndRefundsLeftovers() public {
        (uint256 follower, uint256 passive) = _runSeason();
        (uint256 b0, uint256 b1) = _balances(bob);

        vm.prank(bob);
        (uint256 vaultId, uint256 shares, uint256 used0, uint256 used1) =
            league.deposit(poolId, 10e18, 10e18, 0, bob);

        assertEq(vaultId, follower);
        assertEq(hook.balanceOf(bob, follower), shares);
        assertEq(hook.balanceOf(bob, passive), 0);
        (uint256 a0, uint256 a1) = _balances(bob);
        assertEq(b0 - a0, used0, "only the tokens the vault used are spent");
        assertEq(b1 - a1, used1, "only the tokens the vault used are spent");
        assertEq(currency0.balanceOf(address(league)), 0);
        assertEq(currency1.balanceOf(address(league)), 0);
    }

    function test_newVaultCannotJumpTheQueue() public {
        (uint256 follower,) = _runSeason();
        int24 mark = hook.twapTick(poolId, TWAP_WINDOW);
        int24 center = (mark - TICK_SPACING + 1) / TICK_SPACING * TICK_SPACING;
        vm.prank(dave);
        uint256 fresh = hook.createVault(poolKey, center - 600, center + 600, 0);
        _deposit(alice, fresh, 5e18);

        CuratorLeague.Standing[] memory board = league.leaderboard(poolId);
        assertEq(board[board.length - 1].vaultId, fresh);
        assertFalse(board[board.length - 1].eligible);
        assertEq(league.leader(poolId), follower);
    }

    function test_leader_revertsWithoutEligibleVaults() public {
        _createVault();
        vm.expectRevert(CuratorLeague.NoEligibleVault.selector);
        league.leader(poolId);
    }
}
