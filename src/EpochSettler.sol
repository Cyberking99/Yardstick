// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";

import {AutomationCompatibleInterface} from "./interfaces/AutomationCompatibleInterface.sol";
import {YardstickHook} from "./YardstickHook.sol";

/// @title EpochSettler
/// @notice Chainlink Automation upkeep that settles every Yardstick vault on a pool when its epoch ends.
/// @dev Register one custom-logic upkeep per pool with `checkData = abi.encode(poolId)`.
///      `settle` is permissionless and does its own checks, so this contract needs no access control: anyone calling
///      `performUpkeep` early or with stale data just settles nothing and reverts. It also holds no funds.
contract EpochSettler is AutomationCompatibleInterface {
    /// @notice Upper bound on vaults settled per upkeep, to keep performUpkeep within the gas limit.
    uint256 public constant MAX_BATCH = 10;

    YardstickHook public immutable hook;

    event SettleFailed(uint256 indexed vaultId, bytes reason);

    error NothingToSettle();

    constructor(YardstickHook _hook) {
        hook = _hook;
    }

    /// @notice True when the vault has deposits and its epoch is over, i.e. `hook.settle` would not revert early.
    function isDue(uint256 vaultId) public view returns (bool) {
        YardstickHook.Vault memory v = hook.getVault(vaultId);
        return v.navPerShareStart != 0 && block.timestamp >= uint256(v.lastSettled) + hook.epochLength();
    }

    /// @notice Vaults on `poolId` that are due, up to MAX_BATCH.
    function dueVaults(PoolId poolId) public view returns (uint256[] memory due) {
        uint256[] memory ids = hook.vaultsOf(poolId);
        due = new uint256[](ids.length < MAX_BATCH ? ids.length : MAX_BATCH);
        uint256 n;
        for (uint256 i; i < ids.length && n < due.length; ++i) {
            if (isDue(ids[i])) due[n++] = ids[i];
        }
        assembly ("memory-safe") {
            mstore(due, n)
        }
    }

    /// @inheritdoc AutomationCompatibleInterface
    function checkUpkeep(bytes calldata checkData)
        external
        view
        override
        returns (bool upkeepNeeded, bytes memory performData)
    {
        uint256[] memory due = dueVaults(abi.decode(checkData, (PoolId)));
        upkeepNeeded = due.length > 0;
        performData = abi.encode(due);
    }

    /// @inheritdoc AutomationCompatibleInterface
    /// @dev Rechecks each vault, so stale or crafted performData cannot settle anything early. One failing vault does
    ///      not block the others.
    function performUpkeep(bytes calldata performData) external override {
        uint256[] memory ids = abi.decode(performData, (uint256[]));
        uint256 settled;
        for (uint256 i; i < ids.length && i < MAX_BATCH; ++i) {
            if (!isDue(ids[i])) continue;
            try hook.settle(ids[i]) {
                ++settled;
            } catch (bytes memory reason) {
                emit SettleFailed(ids[i], reason);
            }
        }
        if (settled == 0) revert NothingToSettle();
    }
}
