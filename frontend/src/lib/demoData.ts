export interface VaultView {
  vaultId: number
  name: string
  strategyNote?: string
  curator: `0x${string}`
  eligible: boolean
  performanceFeeBps: number
  tickLower: number
  tickUpper: number
  benchLower: number
  benchUpper: number
  alpha: number // 1.0 = matched benchmark
  vaultIndex: number // 1.0 = start
  benchIndex: number // 1.0 = start
  highWaterMark: number // 1.0 = start
  navPerShare: number
  total0: number
  total1: number
  totalSupply: number
  dustLiquidity: string
  feeSharesEarned: number
  lastSettled: number
  lastRebalanced: number
  createdAt: number
  isDue: boolean
  userShares: number
}

export interface HistoryPoint {
  step: number
  label: string
  twapTick: number
  benchIndex: number
  vaults: Record<number, { vaultIndex: number; alpha: number }>
}

export interface DemoStep {
  id: number
  title: string
  subtitle: string
  twapTick: number
  spotTick: number
  epochProgressPct: number
  epochSecondsLeft: number
  upkeepNeeded: boolean
  vaults: VaultView[]
}

const NOW = Math.floor(Date.now() / 1000)

export const DEMO_STEPS: DemoStep[] = [
  {
    id: 0,
    title: 'Epoch 0 — Launch at 1:1',
    subtitle:
      'Both curators start with identical ±600-tick ranges and identical passive benchmarks kept alive by 1e9 dust liquidity.',
    twapTick: 0,
    spotTick: 0,
    epochProgressPct: 15,
    epochSecondsLeft: 3060,
    upkeepNeeded: false,
    vaults: [
      {
        vaultId: 1,
        name: 'Vault #1 — Active Curator',
        strategyNote: 'Tracks TWAP drift and re-centers liquidity within ±200 tick guard',
        curator: '0x71C9A842B4F9E3C12D0A48C591A78F3E10B2A41E',
        eligible: true,
        performanceFeeBps: 2000,
        tickLower: -600,
        tickUpper: 600,
        benchLower: -600,
        benchUpper: 600,
        alpha: 1.0,
        vaultIndex: 1.0,
        benchIndex: 1.0,
        highWaterMark: 1.0,
        navPerShare: 1.0,
        total0: 5000,
        total1: 5000,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 540,
        lastRebalanced: 0,
        createdAt: NOW - 7200,
        isDue: false,
        userShares: 2500,
      },
      {
        vaultId: 2,
        name: 'Vault #2 — Narrow Gambler',
        strategyNote: 'Over-concentrates on a tight band and gets caught by adverse price move',
        curator: '0x3F82D019E5A14B9C6028F1E377C4D8B921E4F902',
        eligible: true,
        performanceFeeBps: 1000,
        tickLower: -600,
        tickUpper: 600,
        benchLower: -600,
        benchUpper: 600,
        alpha: 1.0,
        vaultIndex: 1.0,
        benchIndex: 1.0,
        highWaterMark: 1.0,
        navPerShare: 1.0,
        total0: 5000,
        total1: 5000,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 540,
        lastRebalanced: 0,
        createdAt: NOW - 7200,
        isDue: false,
        userShares: 1000,
      },
    ],
  },
  {
    id: 1,
    title: 'Price Drops -24% (Tick -2760)',
    subtitle:
      'Market moves outside the initial ±600 benchmark range. Passive benchmark stops earning fees; Vault #2 had tightened to [-180, 180] and takes heavier IL.',
    twapTick: -2760,
    spotTick: -2780,
    epochProgressPct: 45,
    epochSecondsLeft: 1980,
    upkeepNeeded: false,
    vaults: [
      {
        vaultId: 1,
        name: 'Vault #1 — Active Curator',
        strategyNote: 'Prepared to re-center around TWAP -2760 with bounded swap',
        curator: '0x71C9A842B4F9E3C12D0A48C591A78F3E10B2A41E',
        eligible: true,
        performanceFeeBps: 2000,
        tickLower: -600,
        tickUpper: 600,
        benchLower: -600,
        benchUpper: 600,
        alpha: 1.0012,
        vaultIndex: 0.8715,
        benchIndex: 0.8705,
        highWaterMark: 1.0,
        navPerShare: 0.8715,
        total0: 10040,
        total1: 112,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 1620,
        lastRebalanced: 0,
        createdAt: NOW - 8280,
        isDue: false,
        userShares: 2500,
      },
      {
        vaultId: 2,
        name: 'Vault #2 — Narrow Gambler',
        strategyNote: 'Tightened range to [-180, 180] before the drop — locked in extra IL',
        curator: '0x3F82D019E5A14B9C6028F1E377C4D8B921E4F902',
        eligible: true,
        performanceFeeBps: 1000,
        tickLower: -180,
        tickUpper: 180,
        benchLower: -600,
        benchUpper: 600,
        alpha: 0.9685,
        vaultIndex: 0.8431,
        benchIndex: 0.8705,
        highWaterMark: 1.0,
        navPerShare: 0.8431,
        total0: 9720,
        total1: 88,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 1620,
        lastRebalanced: NOW - 1200,
        createdAt: NOW - 8280,
        isDue: false,
        userShares: 1000,
      },
    ],
  },
  {
    id: 2,
    title: 'Active Curator Rebalances + High Volume',
    subtitle:
      'Vault #1 re-centers to [-3360, -2160] via bounded swap and captures 0.30% swap fees during churn. Vault #2 stays out of range.',
    twapTick: -2760,
    spotTick: -2740,
    epochProgressPct: 85,
    epochSecondsLeft: 540,
    upkeepNeeded: false,
    vaults: [
      {
        vaultId: 1,
        name: 'Vault #1 — Active Curator',
        strategyNote: 'In-range at [-3360, -2160], harvesting swap fees above passive benchmark',
        curator: '0x71C9A842B4F9E3C12D0A48C591A78F3E10B2A41E',
        eligible: true,
        performanceFeeBps: 2000,
        tickLower: -3360,
        tickUpper: -2160,
        benchLower: -600,
        benchUpper: 600,
        alpha: 1.0485,
        vaultIndex: 0.9127,
        benchIndex: 0.8705,
        highWaterMark: 1.0,
        navPerShare: 0.9127,
        total0: 5410,
        total1: 4295,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 3060,
        lastRebalanced: NOW - 900,
        createdAt: NOW - 9720,
        isDue: false,
        userShares: 2500,
      },
      {
        vaultId: 2,
        name: 'Vault #2 — Narrow Gambler',
        strategyNote: 'Still stuck at [-180, 180], earning 0 swap fees while trailing benchmark',
        curator: '0x3F82D019E5A14B9C6028F1E377C4D8B921E4F902',
        eligible: true,
        performanceFeeBps: 1000,
        tickLower: -180,
        tickUpper: 180,
        benchLower: -600,
        benchUpper: 600,
        alpha: 0.9685,
        vaultIndex: 0.8431,
        benchIndex: 0.8705,
        highWaterMark: 1.0,
        navPerShare: 0.8431,
        total0: 9720,
        total1: 88,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 3060,
        lastRebalanced: NOW - 2640,
        createdAt: NOW - 9720,
        isDue: false,
        userShares: 1000,
      },
    ],
  },
  {
    id: 3,
    title: 'Epoch Ends — Chainlink Automation Ready',
    subtitle:
      'EpochSettler.checkUpkeep() returns upkeepNeeded = true for Vaults #1 and #2. Ready for permissionless or Chainlink Automation settlement.',
    twapTick: -2720,
    spotTick: -2710,
    epochProgressPct: 100,
    epochSecondsLeft: 0,
    upkeepNeeded: true,
    vaults: [
      {
        vaultId: 1,
        name: 'Vault #1 — Active Curator',
        strategyNote: 'Beat benchmark by +5.40% — due for 20% HWM performance fee settlement',
        curator: '0x71C9A842B4F9E3C12D0A48C591A78F3E10B2A41E',
        eligible: true,
        performanceFeeBps: 2000,
        tickLower: -3360,
        tickUpper: -2160,
        benchLower: -600,
        benchUpper: 600,
        alpha: 1.054,
        vaultIndex: 0.9188,
        benchIndex: 0.8717,
        highWaterMark: 1.0,
        navPerShare: 0.9188,
        total0: 5445,
        total1: 4342,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 3660,
        lastRebalanced: NOW - 1500,
        createdAt: NOW - 10320,
        isDue: true,
        userShares: 2500,
      },
      {
        vaultId: 2,
        name: 'Vault #2 — Narrow Gambler',
        strategyNote: 'Trailed benchmark (-3.15%) — earns 0 performance fee at settlement',
        curator: '0x3F82D019E5A14B9C6028F1E377C4D8B921E4F902',
        eligible: true,
        performanceFeeBps: 1000,
        tickLower: -180,
        tickUpper: 180,
        benchLower: -600,
        benchUpper: 600,
        alpha: 0.9685,
        vaultIndex: 0.8442,
        benchIndex: 0.8717,
        highWaterMark: 1.0,
        navPerShare: 0.8442,
        total0: 9720,
        total1: 88,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 3660,
        lastRebalanced: NOW - 3240,
        createdAt: NOW - 10320,
        isDue: true,
        userShares: 1000,
      },
    ],
  },
  {
    id: 4,
    title: 'Post-Settlement — Capital Follows Alpha',
    subtitle:
      'Chainlink performUpkeep() settled both vaults: Vault #1 minted 103.5 fee shares (HWM raised to 1.0432x); Vault #2 earned 0. CuratorLeague routes all new deposits to Vault #1.',
    twapTick: -2720,
    spotTick: -2715,
    epochProgressPct: 5,
    epochSecondsLeft: 3420,
    upkeepNeeded: false,
    vaults: [
      {
        vaultId: 1,
        name: 'Vault #1 — Active Curator',
        strategyNote: 'Settled! Earned 103.5 shares (~1.02% of vault). HWM moved to 1.0432x.',
        curator: '0x71C9A842B4F9E3C12D0A48C591A78F3E10B2A41E',
        eligible: true,
        performanceFeeBps: 2000,
        tickLower: -3360,
        tickUpper: -2160,
        benchLower: -600,
        benchUpper: 600,
        alpha: 1.0432,
        vaultIndex: 0.9094,
        benchIndex: 0.8717,
        highWaterMark: 1.0432,
        navPerShare: 0.9094,
        total0: 5445,
        total1: 4342,
        totalSupply: 10103.5,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 103.5,
        lastSettled: NOW - 180,
        lastRebalanced: NOW - 1680,
        createdAt: NOW - 10500,
        isDue: false,
        userShares: 2500,
      },
      {
        vaultId: 2,
        name: 'Vault #2 — Narrow Gambler',
        strategyNote: 'Settled with 0 fee shares. Must recover above 1.0000x HWM to ever earn.',
        curator: '0x3F82D019E5A14B9C6028F1E377C4D8B921E4F902',
        eligible: true,
        performanceFeeBps: 1000,
        tickLower: -180,
        tickUpper: 180,
        benchLower: -600,
        benchUpper: 600,
        alpha: 0.9685,
        vaultIndex: 0.8442,
        benchIndex: 0.8717,
        highWaterMark: 1.0,
        navPerShare: 0.8442,
        total0: 9720,
        total1: 88,
        totalSupply: 10000,
        dustLiquidity: '1,000,000,000',
        feeSharesEarned: 0,
        lastSettled: NOW - 180,
        lastRebalanced: NOW - 3420,
        createdAt: NOW - 10500,
        isDue: false,
        userShares: 1000,
      },
    ],
  },
]

export const DEMO_HISTORY: HistoryPoint[] = DEMO_STEPS.map((s) => ({
  step: s.id,
  label: `T${s.id}`,
  twapTick: s.twapTick,
  benchIndex: s.vaults[0].benchIndex,
  vaults: Object.fromEntries(
    s.vaults.map((v) => [v.vaultId, { vaultIndex: v.vaultIndex, alpha: v.alpha }]),
  ),
}))
