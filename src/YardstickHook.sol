// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {BaseHook} from "@openzeppelin/uniswap-hooks/src/base/BaseHook.sol";
import {CurrencySettler} from "@openzeppelin/uniswap-hooks/src/utils/CurrencySettler.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {ERC6909} from "@uniswap/v4-core/src/ERC6909.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {IPoolManager, ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {BeforeSwapDelta, BeforeSwapDeltaLibrary} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {LiquidityAmounts} from "@uniswap/v4-periphery/src/libraries/LiquidityAmounts.sol";

import {PositionMath} from "./libraries/PositionMath.sol";
import {TwapOracle} from "./base/TwapOracle.sol";

/// @title YardstickHook
/// @notice Curator-managed liquidity vaults on a Uniswap v4 pool, each measured against a passive benchmark.
/// @dev All vault liquidity is owned by this hook, one position per vault (salt = vault id). Each vault also
///      keeps a permanent dust position at its benchmark range so that range's fee-growth accounting stays
///      accurate even when nobody else provides liquidity there. Shares are ERC-6909 tokens with id = vault id.
///      Vault balances are tracked internally, so tokens sent directly to the hook cannot inflate share prices.
contract YardstickHook is BaseHook, ERC6909, IUnlockCallback, ReentrancyGuard, TwapOracle {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    using CurrencySettler for Currency;
    using SafeERC20 for IERC20;

    /// @notice Liquidity kept forever at each vault's benchmark range.
    uint128 public constant DUST_LIQUIDITY = 1e9;
    /// @notice Shares locked on the first deposit to block share-price inflation attacks.
    uint256 public constant MIN_SHARES = 1e3;
    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;
    /// @notice Notional liquidity of the virtual passive benchmark position.
    uint128 public constant BENCH_LIQUIDITY = 1e18;
    /// @notice Highest performance fee a curator may set, in basis points.
    uint16 public constant MAX_PERFORMANCE_FEE_BPS = 5_000;
    uint256 internal constant ONE = 1e18;
    /// @notice Minimum time between curator rebalances.
    uint32 public constant REBALANCE_COOLDOWN = 1 hours;
    /// @notice Largest allowed gap between spot and TWAP ticks when rebalancing (~2%).
    int24 public constant MAX_TWAP_DEVIATION = 200;

    /// @notice Minimum time between performance settlements.
    uint32 public immutable epochLength;
    /// @notice Averaging window for the price used to value vaults and benchmarks.
    uint32 public immutable twapWindow;

    struct Vault {
        PoolKey key;
        address curator;
        int24 tickLower;
        int24 tickUpper;
        int24 benchLower;
        int24 benchUpper;
        uint128 liquidity;
        uint256 idle0;
        uint256 idle1;
        uint256 totalSupply;
        uint256 benchFeeGrowth0StartX128;
        uint256 benchFeeGrowth1StartX128;
        uint64 createdAt;
        // Performance tracking (set on the first deposit)
        uint16 performanceFeeBps;
        uint64 lastSettled;
        uint256 navPerShareStart; // token1 value per 1e18 shares
        uint256 benchValueStart; // token1 value of the benchmark position
        uint256 highWaterMark; // highest post-fee alpha, 1e18 = matched the benchmark
        uint64 lastRebalanced;
    }

    /// @notice Snapshot of a vault's performance against its benchmark.
    struct Performance {
        uint256 navPerShare;
        uint256 benchValue;
        uint256 vaultIndex; // 1e18 = unchanged since start
        uint256 benchIndex; // 1e18 = unchanged since start
        uint256 alpha; // vaultIndex / benchIndex, 1e18 = matched the benchmark
        uint256 highWaterMark;
    }

    enum Action {
        CREATE,
        DEPOSIT,
        WITHDRAW,
        REBALANCE
    }

    mapping(uint256 vaultId => Vault) internal _vaults;
    uint256 public vaultCount;
    mapping(PoolId => bool) public isYardstickPool;
    mapping(PoolId => uint256[]) internal _poolVaults;

    event VaultCreated(uint256 indexed vaultId, PoolId indexed poolId, address indexed curator, int24 tickLower, int24 tickUpper);
    event Deposit(uint256 indexed vaultId, address indexed owner, uint256 shares, uint256 amount0, uint256 amount1);
    event Rebalanced(uint256 indexed vaultId, int24 tickLower, int24 tickUpper, uint128 liquidity);
    event Settled(uint256 indexed vaultId, uint256 alpha, uint256 vaultIndex, uint256 benchIndex, uint256 feeShares);
    event Withdraw(uint256 indexed vaultId, address indexed owner, address to, uint256 shares, uint256 amount0, uint256 amount1);

    error PoolNotYardstick();
    error NativeCurrencyUnsupported();
    error InvalidRange();
    error RangeNotCentered();
    error UnknownVault();
    error ZeroShares();
    error InsufficientShares();
    error Slippage();
    error IdleShortfall();
    error FeeTooHigh();
    error EpochNotOver();
    error NoDeposits();
    error NotCurator();
    error RebalanceCooldown();
    error PriceDeviation();

    constructor(IPoolManager _poolManager, uint32 _epochLength, uint32 _twapWindow) BaseHook(_poolManager) {
        epochLength = _epochLength;
        twapWindow = _twapWindow;
    }

    function getHookPermissions() public pure override returns (Hooks.Permissions memory p) {
        p.afterInitialize = true;
        p.beforeSwap = true;
    }

    function _afterInitialize(address, PoolKey calldata key, uint160, int24) internal override returns (bytes4) {
        PoolId poolId = key.toId();
        isYardstickPool[poolId] = true;
        _oracleInit(poolId);
        return this.afterInitialize.selector;
    }

    /// @dev Records the tick in effect since the last observation before this swap moves the price.
    function _beforeSwap(address, PoolKey calldata key, SwapParams calldata, bytes calldata)
        internal
        override
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        PoolId poolId = key.toId();
        (, int24 tick,,) = poolManager.getSlot0(poolId);
        _oracleWrite(poolId, tick);
        return (this.beforeSwap.selector, BeforeSwapDeltaLibrary.ZERO_DELTA, 0);
    }

    // ------------------------------------------------------------------
    // Vault lifecycle
    // ------------------------------------------------------------------

    /// @notice Create a curator vault. Its starting range also becomes its fixed benchmark range.
    /// @dev The range must contain the current tick, roughly centered, so a curator cannot pick a benchmark that is
    ///      already set up to fail. The caller pays for the tiny dust position.
    function createVault(PoolKey calldata key, int24 tickLower, int24 tickUpper, uint16 performanceFeeBps)
        external
        nonReentrant
        returns (uint256 vaultId)
    {
        PoolId poolId = key.toId();
        if (address(key.hooks) != address(this) || !isYardstickPool[poolId]) revert PoolNotYardstick();
        if (key.currency0.isAddressZero()) revert NativeCurrencyUnsupported();
        _validateRange(key.tickSpacing, tickLower, tickUpper);
        if (performanceFeeBps > MAX_PERFORMANCE_FEE_BPS) revert FeeTooHigh();

        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(poolId);
        // Center check uses the time-averaged tick, so a price push cannot make an off-center benchmark look fair.
        int24 tick = _markTick(poolId);
        if (tick < tickLower || tick >= tickUpper) revert RangeNotCentered();
        int24 width = tickUpper - tickLower;
        int24 mid = tickLower + width / 2;
        int24 offset = tick > mid ? tick - mid : mid - tick;
        if (offset > width / 4) revert RangeNotCentered();

        vaultId = ++vaultCount;
        Vault storage v = _vaults[vaultId];
        v.key = key;
        v.curator = msg.sender;
        v.tickLower = tickLower;
        v.tickUpper = tickUpper;
        v.benchLower = tickLower;
        v.benchUpper = tickUpper;
        v.createdAt = uint64(block.timestamp);
        v.performanceFeeBps = performanceFeeBps;
        _poolVaults[poolId].push(vaultId);

        (uint256 dust0, uint256 dust1) =
            PositionMath.amountsForLiquidity(sqrtPriceX96, tickLower, tickUpper, DUST_LIQUIDITY, true);
        _pull(v, msg.sender, dust0 + 1, dust1 + 1);

        poolManager.unlock(abi.encode(Action.CREATE, vaultId, bytes("")));

        // Snapshot only after the dust exists: an uninitialized tick has no meaningful fee-growth-outside value.
        (v.benchFeeGrowth0StartX128, v.benchFeeGrowth1StartX128) =
            poolManager.getFeeGrowthInside(poolId, tickLower, tickUpper);

        emit VaultCreated(vaultId, poolId, msg.sender, tickLower, tickUpper);
    }

    /// @notice Deposit tokens into a vault for shares. Later deposits must match the vault's current token mix.
    /// @dev Deposits are proportional to vault holdings (not priced by an oracle), so moving the pool price before
    ///      depositing does not change the value per share.
    function deposit(uint256 vaultId, uint256 amount0Max, uint256 amount1Max, uint256 minShares, address to)
        external
        nonReentrant
        returns (uint256 shares, uint256 amount0, uint256 amount1)
    {
        Vault storage v = _vault(vaultId);
        uint256 supply = v.totalSupply;

        if (supply == 0) {
            (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(v.key.toId());
            uint128 liquidity = LiquidityAmounts.getLiquidityForAmounts(
                sqrtPriceX96,
                TickMath.getSqrtPriceAtTick(v.tickLower),
                TickMath.getSqrtPriceAtTick(v.tickUpper),
                amount0Max,
                amount1Max
            );
            if (liquidity <= MIN_SHARES) revert ZeroShares();
            (amount0, amount1) = PositionMath.amountsForLiquidity(sqrtPriceX96, v.tickLower, v.tickUpper, liquidity, true);
            if (amount0 > amount0Max || amount1 > amount1Max) revert Slippage();
            shares = liquidity - MIN_SHARES;
            _mintShares(v, vaultId, DEAD, MIN_SHARES);
        } else {
            (uint256 total0, uint256 total1) = vaultTotals(vaultId);
            shares = type(uint256).max;
            if (total0 > 0) shares = FullMath.mulDiv(amount0Max, supply, total0);
            if (total1 > 0) {
                uint256 s1 = FullMath.mulDiv(amount1Max, supply, total1);
                if (s1 < shares) shares = s1;
            }
            if (shares == 0 || shares == type(uint256).max) revert ZeroShares();
            amount0 = FullMath.mulDivRoundingUp(total0, shares, supply);
            amount1 = FullMath.mulDivRoundingUp(total1, shares, supply);
        }
        if (shares < minShares) revert Slippage();

        _pull(v, msg.sender, amount0, amount1);
        poolManager.unlock(abi.encode(Action.DEPOSIT, vaultId, bytes("")));
        _mintShares(v, vaultId, to, shares);
        if (supply == 0) _startTracking(v, vaultId);

        emit Deposit(vaultId, to, shares, amount0, amount1);
    }

    /// @notice Burn shares for a pro-rata slice of the vault's position, collected fees and idle balances.
    function withdraw(uint256 vaultId, uint256 shares, uint256 amount0Min, uint256 amount1Min, address to)
        external
        nonReentrant
        returns (uint256 amount0, uint256 amount1)
    {
        Vault storage v = _vault(vaultId);
        if (shares == 0) revert ZeroShares();
        if (balanceOf[msg.sender][vaultId] < shares) revert InsufficientShares();

        bytes memory result =
            poolManager.unlock(abi.encode(Action.WITHDRAW, vaultId, abi.encode(shares, v.totalSupply)));
        (amount0, amount1) = abi.decode(result, (uint256, uint256));
        if (amount0 < amount0Min || amount1 < amount1Min) revert Slippage();

        _burn(msg.sender, vaultId, shares);
        v.totalSupply -= shares;
        v.idle0 -= amount0;
        v.idle1 -= amount1;
        if (amount0 > 0) IERC20(Currency.unwrap(v.key.currency0)).safeTransfer(to, amount0);
        if (amount1 > 0) IERC20(Currency.unwrap(v.key.currency1)).safeTransfer(to, amount1);

        emit Withdraw(vaultId, msg.sender, to, shares, amount0, amount1);
    }

    /// @notice Move the vault's liquidity to a new range. Only the curator, at most once per cooldown.
    /// @dev The new range must contain the TWAP tick, and spot must be within MAX_TWAP_DEVIATION of it, so a curator
    ///      cannot push the price, rebalance at a bad rate and push it back. The benchmark range never moves.
    ///      An optional exact-input swap (sized offchain) converts idle tokens toward the new range's ratio. It is
    ///      price-limited to the same TWAP band, so it can never move the pool more than MAX_TWAP_DEVIATION.
    /// @param zeroForOne Swap direction for the optional rebalancing swap.
    /// @param swapAmountIn Exact input amount for the swap, 0 for none.
    function rebalance(uint256 vaultId, int24 tickLower, int24 tickUpper, bool zeroForOne, uint256 swapAmountIn)
        external
        nonReentrant
    {
        Vault storage v = _vault(vaultId);
        if (msg.sender != v.curator) revert NotCurator();
        if (v.lastRebalanced != 0 && block.timestamp < uint256(v.lastRebalanced) + REBALANCE_COOLDOWN) {
            revert RebalanceCooldown();
        }
        _validateRange(v.key.tickSpacing, tickLower, tickUpper);

        PoolId poolId = v.key.toId();
        int24 mark = _markTick(poolId);
        (, int24 spot,,) = poolManager.getSlot0(poolId);
        if (spot > mark + MAX_TWAP_DEVIATION || spot < mark - MAX_TWAP_DEVIATION) revert PriceDeviation();
        if (mark < tickLower || mark >= tickUpper) revert InvalidRange();

        poolManager.unlock(
            abi.encode(
                Action.REBALANCE, vaultId, abi.encode(tickLower, tickUpper, mark, zeroForOne, swapAmountIn)
            )
        );
        v.lastRebalanced = uint64(block.timestamp);

        emit Rebalanced(vaultId, tickLower, tickUpper, v.liquidity);
    }

    // ------------------------------------------------------------------
    // Performance
    // ------------------------------------------------------------------

    /// @notice Settle the performance fee for the epoch. Anyone can call it once the epoch is over.
    /// @dev If alpha (vault return over benchmark return) is above the high-water mark, the curator is paid
    ///      `performanceFeeBps` of the outperformance in newly minted shares, and the mark moves to the post-fee alpha.
    function settle(uint256 vaultId) external nonReentrant returns (uint256 feeShares) {
        Vault storage v = _vault(vaultId);
        if (v.navPerShareStart == 0) revert NoDeposits();
        if (block.timestamp < uint256(v.lastSettled) + epochLength) revert EpochNotOver();

        Performance memory p = performance(vaultId);
        if (p.alpha > v.highWaterMark && v.performanceFeeBps > 0) {
            // Fraction of the vault the curator earns: fee rate x share of current value that is outperformance.
            uint256 feeFraction = FullMath.mulDiv(p.alpha - v.highWaterMark, uint256(v.performanceFeeBps) * ONE, p.alpha * 10_000);
            feeShares = FullMath.mulDiv(v.totalSupply, feeFraction, ONE - feeFraction);
            if (feeShares > 0) _mintShares(v, vaultId, v.curator, feeShares);
            v.highWaterMark = FullMath.mulDiv(p.alpha, ONE - feeFraction, ONE);
        } else if (p.alpha > v.highWaterMark) {
            v.highWaterMark = p.alpha;
        }
        v.lastSettled = uint64(block.timestamp);

        emit Settled(vaultId, p.alpha, p.vaultIndex, p.benchIndex, feeShares);
    }

    /// @notice Current performance of a vault against its passive benchmark, valued at the time-averaged price.
    function performance(uint256 vaultId) public view returns (Performance memory p) {
        Vault storage v = _vaults[vaultId];
        if (v.navPerShareStart == 0) return p;
        uint160 sqrtMark = TickMath.getSqrtPriceAtTick(_markTick(v.key.toId()));
        p.navPerShare = _navPerShare(v, vaultId, sqrtMark);
        p.benchValue = _benchValue(v, sqrtMark);
        p.vaultIndex = FullMath.mulDiv(p.navPerShare, ONE, v.navPerShareStart);
        p.benchIndex = FullMath.mulDiv(p.benchValue, ONE, v.benchValueStart);
        p.alpha = FullMath.mulDiv(p.vaultIndex, ONE, p.benchIndex);
        p.highWaterMark = v.highWaterMark;
    }

    /// @dev Called on the first deposit: the benchmark starts fresh at the same moment as the vault's share price.
    function _startTracking(Vault storage v, uint256 vaultId) internal {
        PoolId poolId = v.key.toId();
        (v.benchFeeGrowth0StartX128, v.benchFeeGrowth1StartX128) =
            poolManager.getFeeGrowthInside(poolId, v.benchLower, v.benchUpper);
        uint160 sqrtMark = TickMath.getSqrtPriceAtTick(_markTick(poolId));
        v.navPerShareStart = _navPerShare(v, vaultId, sqrtMark);
        v.benchValueStart = _benchValue(v, sqrtMark);
        v.highWaterMark = ONE;
        v.lastSettled = uint64(block.timestamp);
    }

    /// @dev Time-averaged tick over `twapWindow`, or over all history if the pool is younger than that.
    function _markTick(PoolId poolId) internal view returns (int24) {
        uint32 age = _oracleAge(poolId);
        return twapTick(poolId, age < twapWindow ? age : twapWindow);
    }

    /// @dev Token1 value of everything the vault owns per 1e18 shares, with the position valued at `sqrtMark`.
    function _navPerShare(Vault storage v, uint256 vaultId, uint160 sqrtMark) internal view returns (uint256) {
        (uint256 p0, uint256 p1) =
            PositionMath.amountsForLiquidity(sqrtMark, v.tickLower, v.tickUpper, v.liquidity, false);
        (uint256 f0, uint256 f1) = _uncollectedFees(v, v.key.toId(), vaultId);
        uint256 nav = _valueInToken1(v.idle0 + p0 + f0, v.idle1 + p1 + f1, sqrtMark);
        return FullMath.mulDiv(nav, ONE, v.totalSupply);
    }

    /// @dev Token1 value of the passive benchmark: BENCH_LIQUIDITY held in the benchmark range since tracking began,
    ///      including the fees it would have earned. Valued at `sqrtMark`, so impermanent loss is included.
    function _benchValue(Vault storage v, uint160 sqrtMark) internal view returns (uint256) {
        (uint256 a0, uint256 a1) =
            PositionMath.amountsForLiquidity(sqrtMark, v.benchLower, v.benchUpper, BENCH_LIQUIDITY, false);
        (uint256 g0, uint256 g1) = poolManager.getFeeGrowthInside(v.key.toId(), v.benchLower, v.benchUpper);
        a0 += PositionMath.feesEarned(g0, v.benchFeeGrowth0StartX128, BENCH_LIQUIDITY);
        a1 += PositionMath.feesEarned(g1, v.benchFeeGrowth1StartX128, BENCH_LIQUIDITY);
        return _valueInToken1(a0, a1, sqrtMark);
    }

    function _valueInToken1(uint256 amount0, uint256 amount1, uint160 sqrtPriceX96) internal pure returns (uint256) {
        uint256 priceX96 = FullMath.mulDiv(sqrtPriceX96, sqrtPriceX96, 1 << 96);
        return FullMath.mulDiv(amount0, priceX96, 1 << 96) + amount1;
    }

    // ------------------------------------------------------------------
    // Unlock callback
    // ------------------------------------------------------------------

    function unlockCallback(bytes calldata data) external onlyPoolManager returns (bytes memory) {
        (Action action, uint256 vaultId, bytes memory params) = abi.decode(data, (Action, uint256, bytes));
        Vault storage v = _vaults[vaultId];

        if (action == Action.CREATE) {
            _modify(v, v.benchLower, v.benchUpper, _dustSalt(vaultId), int256(uint256(DUST_LIQUIDITY)));
            return "";
        }

        _collectFees(v, vaultId);

        if (action == Action.DEPOSIT) {
            _deployIdle(v, vaultId);
            return "";
        }

        if (action == Action.REBALANCE) {
            if (v.liquidity > 0) {
                _modify(v, v.tickLower, v.tickUpper, _vaultSalt(vaultId), -int256(uint256(v.liquidity)));
                v.liquidity = 0;
            }
            (int24 newLower, int24 newUpper, int24 mark, bool zeroForOne, uint256 swapAmountIn) =
                abi.decode(params, (int24, int24, int24, bool, uint256));
            if (swapAmountIn > 0) _rebalanceSwap(v, mark, zeroForOne, swapAmountIn);
            (v.tickLower, v.tickUpper) = (newLower, newUpper);
            _deployIdle(v, vaultId);
            return "";
        }

        // WITHDRAW: the user's slice of idle balances (now including all collected fees) plus their liquidity.
        (uint256 shares, uint256 supply) = abi.decode(params, (uint256, uint256));
        uint256 out0 = FullMath.mulDiv(v.idle0, shares, supply);
        uint256 out1 = FullMath.mulDiv(v.idle1, shares, supply);
        uint128 liquidityOut = uint128(FullMath.mulDiv(v.liquidity, shares, supply));
        if (liquidityOut > 0) {
            uint256 before0 = v.idle0;
            uint256 before1 = v.idle1;
            _modify(v, v.tickLower, v.tickUpper, _vaultSalt(vaultId), -int256(uint256(liquidityOut)));
            v.liquidity -= liquidityOut;
            out0 += v.idle0 - before0;
            out1 += v.idle1 - before1;
        }
        return abi.encode(out0, out1);
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    /// @notice Time-weighted mean tick of a Yardstick pool over the last `secondsAgo` seconds.
    function twapTick(PoolId poolId, uint32 secondsAgo) public view returns (int24) {
        (, int24 tick,,) = poolManager.getSlot0(poolId);
        return _consult(poolId, secondsAgo, tick);
    }

    /// @notice All vault ids created on a pool.
    function vaultsOf(PoolId poolId) external view returns (uint256[] memory) {
        return _poolVaults[poolId];
    }

    function getVault(uint256 vaultId) external view returns (Vault memory) {
        return _vaults[vaultId];
    }

    /// @notice Everything the vault owns at the current pool price: position principal, uncollected fees, idle.
    function vaultTotals(uint256 vaultId) public view returns (uint256 total0, uint256 total1) {
        Vault storage v = _vaults[vaultId];
        PoolId poolId = v.key.toId();
        total0 = v.idle0;
        total1 = v.idle1;
        if (v.liquidity == 0) return (total0, total1);

        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(poolId);
        (uint256 p0, uint256 p1) =
            PositionMath.amountsForLiquidity(sqrtPriceX96, v.tickLower, v.tickUpper, v.liquidity, false);
        (uint256 f0, uint256 f1) = _uncollectedFees(v, poolId, vaultId);
        total0 += p0 + f0;
        total1 += p1 + f1;
    }

    function dustLiquidity(uint256 vaultId) external view returns (uint128) {
        Vault storage v = _vaults[vaultId];
        return poolManager.getPositionLiquidity(
            v.key.toId(), _positionKey(v.benchLower, v.benchUpper, _dustSalt(vaultId))
        );
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    function _validateRange(int24 tickSpacing, int24 tickLower, int24 tickUpper) internal pure {
        if (
            tickLower >= tickUpper || tickLower < TickMath.minUsableTick(tickSpacing)
                || tickUpper > TickMath.maxUsableTick(tickSpacing) || tickLower % tickSpacing != 0
                || tickUpper % tickSpacing != 0
        ) revert InvalidRange();
    }

    function _vault(uint256 vaultId) internal view returns (Vault storage v) {
        v = _vaults[vaultId];
        if (v.curator == address(0)) revert UnknownVault();
    }

    function _vaultSalt(uint256 vaultId) internal pure returns (bytes32) {
        return bytes32(vaultId);
    }

    function _dustSalt(uint256 vaultId) internal pure returns (bytes32) {
        return keccak256(abi.encode("yardstick.dust", vaultId));
    }

    function _positionKey(int24 tickLower, int24 tickUpper, bytes32 salt) internal view returns (bytes32) {
        return keccak256(abi.encodePacked(address(this), tickLower, tickUpper, salt));
    }

    function _mintShares(Vault storage v, uint256 vaultId, address to, uint256 shares) internal {
        _mint(to, vaultId, shares);
        v.totalSupply += shares;
    }

    function _pull(Vault storage v, address from, uint256 amount0, uint256 amount1) internal {
        if (amount0 > 0) IERC20(Currency.unwrap(v.key.currency0)).safeTransferFrom(from, address(this), amount0);
        if (amount1 > 0) IERC20(Currency.unwrap(v.key.currency1)).safeTransferFrom(from, address(this), amount1);
        v.idle0 += amount0;
        v.idle1 += amount1;
    }

    function _uncollectedFees(Vault storage v, PoolId poolId, uint256 vaultId)
        internal
        view
        returns (uint256 fees0, uint256 fees1)
    {
        (uint128 liquidity, uint256 last0, uint256 last1) =
            poolManager.getPositionInfo(poolId, address(this), v.tickLower, v.tickUpper, _vaultSalt(vaultId));
        if (liquidity == 0) return (0, 0);
        (uint256 now0, uint256 now1) = poolManager.getFeeGrowthInside(poolId, v.tickLower, v.tickUpper);
        fees0 = PositionMath.feesEarned(now0, last0, liquidity);
        fees1 = PositionMath.feesEarned(now1, last1, liquidity);
    }

    /// @dev Pokes the vault position (zero liquidity change) so all accrued fees move into idle balances.
    function _collectFees(Vault storage v, uint256 vaultId) internal {
        if (v.liquidity == 0) return;
        _modify(v, v.tickLower, v.tickUpper, _vaultSalt(vaultId), 0);
    }

    /// @dev Swaps vault idle balances through the pool, never past the TWAP band. The hook's own swaps skip its
    ///      beforeSwap callback, so the oracle observation is written here first.
    function _rebalanceSwap(Vault storage v, int24 mark, bool zeroForOne, uint256 amountIn) internal {
        PoolId poolId = v.key.toId();
        (, int24 tick,,) = poolManager.getSlot0(poolId);
        _oracleWrite(poolId, tick);
        uint160 limit = TickMath.getSqrtPriceAtTick(zeroForOne ? mark - MAX_TWAP_DEVIATION : mark + MAX_TWAP_DEVIATION);
        BalanceDelta delta = poolManager.swap(
            v.key,
            SwapParams({zeroForOne: zeroForOne, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: limit}),
            ""
        );
        v.idle0 = _settle(v.key.currency0, delta.amount0(), v.idle0);
        v.idle1 = _settle(v.key.currency1, delta.amount1(), v.idle1);
    }

    /// @dev Adds as much liquidity as the idle balances allow at the current price.
    function _deployIdle(Vault storage v, uint256 vaultId) internal {
        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(v.key.toId());
        // Leave 1 wei of headroom per token: liquidity rounds down, but the pool rounds owed amounts up.
        uint128 liquidity = LiquidityAmounts.getLiquidityForAmounts(
            sqrtPriceX96,
            TickMath.getSqrtPriceAtTick(v.tickLower),
            TickMath.getSqrtPriceAtTick(v.tickUpper),
            v.idle0 > 1 ? v.idle0 - 1 : 0,
            v.idle1 > 1 ? v.idle1 - 1 : 0
        );
        if (liquidity == 0) return;
        _modify(v, v.tickLower, v.tickUpper, _vaultSalt(vaultId), int256(uint256(liquidity)));
        v.liquidity += liquidity;
    }

    /// @dev Changes a hook-owned position and settles the result against the vault's idle balances.
    function _modify(Vault storage v, int24 tickLower, int24 tickUpper, bytes32 salt, int256 liquidityDelta) internal {
        (BalanceDelta delta,) = poolManager.modifyLiquidity(
            v.key,
            ModifyLiquidityParams({
                tickLower: tickLower, tickUpper: tickUpper, liquidityDelta: liquidityDelta, salt: salt
            }),
            ""
        );
        v.idle0 = _settle(v.key.currency0, delta.amount0(), v.idle0);
        v.idle1 = _settle(v.key.currency1, delta.amount1(), v.idle1);
    }

    function _settle(Currency currency, int128 amount, uint256 idle) internal returns (uint256) {
        if (amount < 0) {
            uint256 owed = uint256(uint128(-amount));
            if (owed > idle) revert IdleShortfall();
            currency.settle(poolManager, address(this), owed, false);
            return idle - owed;
        }
        if (amount > 0) {
            uint256 received = uint256(uint128(amount));
            currency.take(poolManager, address(this), received, false);
            return idle + received;
        }
        return idle;
    }
}
