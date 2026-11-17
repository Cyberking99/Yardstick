// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";

/// @title TwapOracle
/// @notice Minimal per-pool tick accumulator in the style of Uniswap v3's oracle.
/// @dev Only swaps move the price, so the tick read just before a swap is the tick that has been in effect since the
///      previous observation. Writing it then (at most once per block) gives an exact time-weighted accumulator, and
///      a price pushed inside one block contributes almost nothing to the average.
abstract contract TwapOracle {
    uint16 public constant ORACLE_CARDINALITY = 256;

    struct Observation {
        uint32 timestamp;
        int56 tickCumulative;
    }

    struct OracleState {
        uint16 index; // slot of the newest observation
        uint16 count; // number of filled slots
    }

    mapping(PoolId => Observation[ORACLE_CARDINALITY]) internal _observations;
    mapping(PoolId => OracleState) internal _oracle;

    error OracleNotInitialized();
    error OracleTooYoung();

    function _oracleInit(PoolId poolId) internal {
        _observations[poolId][0] = Observation(uint32(block.timestamp), 0);
        _oracle[poolId] = OracleState({index: 0, count: 1});
    }

    /// @dev Call before any price change, with the tick in effect since the newest observation.
    function _oracleWrite(PoolId poolId, int24 tickBeforeSwap) internal {
        OracleState memory s = _oracle[poolId];
        if (s.count == 0) return;
        Observation memory newest = _observations[poolId][s.index];
        if (newest.timestamp == uint32(block.timestamp)) return;

        uint16 next = uint16((uint256(s.index) + 1) % ORACLE_CARDINALITY);
        _observations[poolId][next] = Observation({
            timestamp: uint32(block.timestamp),
            tickCumulative: newest.tickCumulative
                + int56(tickBeforeSwap) * int56(uint56(block.timestamp - newest.timestamp))
        });
        s.index = next;
        if (s.count < ORACLE_CARDINALITY) s.count++;
        _oracle[poolId] = s;
    }

    /// @notice Seconds of price history available for a pool.
    function _oracleAge(PoolId poolId) internal view returns (uint32) {
        OracleState memory s = _oracle[poolId];
        if (s.count == 0) return 0;
        uint256 oldest = s.count < ORACLE_CARDINALITY ? 0 : (uint256(s.index) + 1) % ORACLE_CARDINALITY;
        return uint32(block.timestamp) - _observations[poolId][oldest].timestamp;
    }

    /// @notice Arithmetic mean tick over the last `secondsAgo` seconds.
    /// @param currentTick The pool's current tick, which has been in effect since the newest observation.
    function _consult(PoolId poolId, uint32 secondsAgo, int24 currentTick) internal view returns (int24) {
        OracleState memory s = _oracle[poolId];
        if (s.count == 0) revert OracleNotInitialized();
        if (secondsAgo == 0) return currentTick;

        uint32 nowTs = uint32(block.timestamp);
        if (secondsAgo > nowTs) revert OracleTooYoung();
        int56 delta = _cumulativeAt(poolId, s, nowTs, currentTick)
            - _cumulativeAt(poolId, s, nowTs - secondsAgo, currentTick);
        int56 mean = delta / int56(uint56(secondsAgo));
        // Round toward negative infinity, as Uniswap's OracleLibrary does.
        if (delta < 0 && delta % int56(uint56(secondsAgo)) != 0) mean--;
        return int24(mean);
    }

    function _cumulativeAt(PoolId poolId, OracleState memory s, uint32 target, int24 currentTick)
        private
        view
        returns (int56)
    {
        Observation[ORACLE_CARDINALITY] storage obs = _observations[poolId];
        Observation memory newest = obs[s.index];
        if (target >= newest.timestamp) {
            return newest.tickCumulative + int56(currentTick) * int56(uint56(target - newest.timestamp));
        }

        // Walk backwards to the pair of observations around `target` and interpolate.
        uint16 i = s.index;
        for (uint256 n = 1; n < s.count; ++n) {
            uint16 prev = i == 0 ? ORACLE_CARDINALITY - 1 : i - 1;
            Observation memory before = obs[prev];
            if (before.timestamp <= target) {
                Observation memory afterObs = obs[i];
                int56 tickInBetween = (afterObs.tickCumulative - before.tickCumulative)
                    / int56(uint56(afterObs.timestamp - before.timestamp));
                return before.tickCumulative + tickInBetween * int56(uint56(target - before.timestamp));
            }
            i = prev;
        }
        revert OracleTooYoung();
    }
}
