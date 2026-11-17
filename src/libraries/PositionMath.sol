// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {FixedPoint128} from "@uniswap/v4-core/src/libraries/FixedPoint128.sol";

/// @notice Helpers for valuing concentrated-liquidity positions.
library PositionMath {
    /// @notice Token amounts held by `liquidity` in [tickLower, tickUpper) at `sqrtPriceX96`.
    function amountsForLiquidity(uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint128 liquidity, bool roundUp)
        internal
        pure
        returns (uint256 amount0, uint256 amount1)
    {
        uint160 sqrtA = TickMath.getSqrtPriceAtTick(tickLower);
        uint160 sqrtB = TickMath.getSqrtPriceAtTick(tickUpper);
        if (sqrtPriceX96 <= sqrtA) {
            amount0 = SqrtPriceMath.getAmount0Delta(sqrtA, sqrtB, liquidity, roundUp);
        } else if (sqrtPriceX96 < sqrtB) {
            amount0 = SqrtPriceMath.getAmount0Delta(sqrtPriceX96, sqrtB, liquidity, roundUp);
            amount1 = SqrtPriceMath.getAmount1Delta(sqrtA, sqrtPriceX96, liquidity, roundUp);
        } else {
            amount1 = SqrtPriceMath.getAmount1Delta(sqrtA, sqrtB, liquidity, roundUp);
        }
    }

    /// @notice Fees earned by `liquidity` between two fee-growth-inside readings.
    /// @dev Fee growth is allowed to wrap, matching Uniswap's own accounting.
    function feesEarned(uint256 feeGrowthNowX128, uint256 feeGrowthThenX128, uint128 liquidity)
        internal
        pure
        returns (uint256)
    {
        uint256 growth;
        unchecked {
            growth = feeGrowthNowX128 - feeGrowthThenX128;
        }
        return FullMath.mulDiv(growth, liquidity, FixedPoint128.Q128);
    }
}
