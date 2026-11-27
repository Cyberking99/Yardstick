// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// @notice Chainlink Automation's custom-logic upkeep interface, copied to avoid pulling in the full Chainlink package.
/// @dev Matches smartcontractkit/chainlink `AutomationCompatibleInterface`. Automation nodes simulate `checkUpkeep`
///      offchain and, when it returns true, send `performUpkeep(performData)` onchain.
interface AutomationCompatibleInterface {
    function checkUpkeep(bytes calldata checkData) external returns (bool upkeepNeeded, bytes memory performData);

    function performUpkeep(bytes calldata performData) external;
}
