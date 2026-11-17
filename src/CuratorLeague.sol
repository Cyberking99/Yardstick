// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";

import {YardstickHook} from "./YardstickHook.sol";

/// @title CuratorLeague
/// @notice Ranks a pool's curator vaults by measured alpha and routes new deposits to the leader.
/// @dev Reputation here is not a vote or an attestation: it is each vault's onchain performance against its own
///      passive benchmark. Only vaults with deposits and a minimum track record are eligible, so a freshly created
///      vault cannot jump the queue. Existing capital is never moved; only new deposits follow the ranking.
contract CuratorLeague is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Standing {
        uint256 vaultId;
        address curator;
        bool eligible;
        uint16 performanceFeeBps;
        uint256 alpha;
        uint256 vaultIndex;
        uint256 benchIndex;
        uint256 totalSupply;
    }

    YardstickHook public immutable hook;
    /// @notice Minimum age before a vault can receive routed deposits.
    uint32 public immutable minTrackRecord;

    event Routed(PoolId indexed poolId, uint256 indexed vaultId, address indexed depositor, uint256 shares);

    error NoEligibleVault();

    constructor(YardstickHook _hook, uint32 _minTrackRecord) {
        hook = _hook;
        minTrackRecord = _minTrackRecord;
    }

    /// @notice Every vault on the pool, best alpha first. Ineligible vaults sort after eligible ones.
    function leaderboard(PoolId poolId) public view returns (Standing[] memory standings) {
        uint256[] memory ids = hook.vaultsOf(poolId);
        standings = new Standing[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            YardstickHook.Vault memory v = hook.getVault(ids[i]);
            YardstickHook.Performance memory p = hook.performance(ids[i]);
            standings[i] = Standing({
                vaultId: ids[i],
                curator: v.curator,
                eligible: v.navPerShareStart > 0 && block.timestamp >= uint256(v.createdAt) + minTrackRecord,
                performanceFeeBps: v.performanceFeeBps,
                alpha: p.alpha,
                vaultIndex: p.vaultIndex,
                benchIndex: p.benchIndex,
                totalSupply: v.totalSupply
            });
        }
        // Insertion sort: leagues are small.
        for (uint256 i = 1; i < standings.length; ++i) {
            Standing memory s = standings[i];
            uint256 j = i;
            while (j > 0 && _ranksAbove(s, standings[j - 1])) {
                standings[j] = standings[j - 1];
                --j;
            }
            standings[j] = s;
        }
    }

    /// @notice The eligible vault with the highest alpha.
    function leader(PoolId poolId) public view returns (uint256 vaultId) {
        Standing[] memory standings = leaderboard(poolId);
        if (standings.length == 0 || !standings[0].eligible) revert NoEligibleVault();
        return standings[0].vaultId;
    }

    /// @notice Deposit into the pool's current leader. Unused tokens are returned.
    /// @dev Approve this contract for both tokens. Shares are minted directly to `to`.
    function deposit(PoolId poolId, uint256 amount0Max, uint256 amount1Max, uint256 minShares, address to)
        external
        nonReentrant
        returns (uint256 vaultId, uint256 shares, uint256 amount0, uint256 amount1)
    {
        vaultId = leader(poolId);
        YardstickHook.Vault memory v = hook.getVault(vaultId);
        IERC20 token0 = IERC20(Currency.unwrap(v.key.currency0));
        IERC20 token1 = IERC20(Currency.unwrap(v.key.currency1));

        token0.safeTransferFrom(msg.sender, address(this), amount0Max);
        token1.safeTransferFrom(msg.sender, address(this), amount1Max);
        token0.forceApprove(address(hook), amount0Max);
        token1.forceApprove(address(hook), amount1Max);

        (shares, amount0, amount1) = hook.deposit(vaultId, amount0Max, amount1Max, minShares, to);

        token0.forceApprove(address(hook), 0);
        token1.forceApprove(address(hook), 0);
        if (amount0Max > amount0) token0.safeTransfer(msg.sender, amount0Max - amount0);
        if (amount1Max > amount1) token1.safeTransfer(msg.sender, amount1Max - amount1);

        emit Routed(poolId, vaultId, to, shares);
    }

    function _ranksAbove(Standing memory a, Standing memory b) internal pure returns (bool) {
        if (a.eligible != b.eligible) return a.eligible;
        return a.alpha > b.alpha;
    }
}
