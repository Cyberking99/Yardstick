import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Crown,
  Pause,
  Play,
  RefreshCw,
  Ruler,
  Settings2,
  Shield,
  Wallet,
} from 'lucide-react'
import { parseUnits } from 'viem'
import { ActionPanel } from './components/ActionPanel'
import { AlphaChart } from './components/AlphaChart'
import { ChainlinkPanel } from './components/ChainlinkPanel'
import { ConfigModal } from './components/ConfigModal'
import { LeaderboardTable } from './components/LeaderboardTable'
import { useWallet } from './hooks/useWallet'
import { useLiveYardstick } from './hooks/useYardstick'
import {
  CURATOR_LEAGUE_ABI,
  EPOCH_SETTLER_ABI,
  ERC20_ABI,
  YARDSTICK_HOOK_ABI,
} from './lib/abis'
import { SUPPORTED_CHAINS, type DeploymentConfig, type SupportedChainId } from './lib/chains'
import { DEMO_HISTORY, DEMO_STEPS, type VaultView } from './lib/demoData'
import {
  formatAlphaDelta,
  formatPrice,
  formatRatio,
  formatTokenAmount,
  shortAddress,
  tickToPrice,
} from './lib/format'
import { DEFAULT_DEPLOYMENT } from './lib/deployment'

const STORAGE_KEY = 'yardstick.deployment.v1'

function loadSavedConfig(): DeploymentConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as DeploymentConfig) : DEFAULT_DEPLOYMENT
  } catch {
    return DEFAULT_DEPLOYMENT
  }
}

function hasSavedConfig(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

export function App() {
  const [config, setConfig] = useState<DeploymentConfig | null>(() => loadSavedConfig())
  const [mode, setMode] = useState<'demo' | 'live'>(() => (hasSavedConfig() ? 'live' : 'demo'))
  const [configOpen, setConfigOpen] = useState(false)

  // Demo simulation state
  const [demoStepIdx, setDemoStepIdx] = useState(3)
  const [playing, setPlaying] = useState(false)
  const [demoDeposits, setDemoDeposits] = useState<Record<number, { a0: number; a1: number; sh: number }>>({})
  const [selectedVaultId, setSelectedVaultId] = useState<number | null>(1)

  // Tx feedback
  const [txBusy, setTxBusy] = useState(false)
  const [txStatus, setTxStatus] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null)

  const targetChainId: SupportedChainId = config?.chainId ?? 84532
  const wallet = useWallet(targetChainId)
  const live = useLiveYardstick(config, wallet.address, mode === 'live' && Boolean(config))

  // Auto-advance demo when playing
  useEffect(() => {
    if (!playing || mode !== 'demo') return
    const t = setInterval(() => {
      setDemoStepIdx((prev) => (prev + 1) % DEMO_STEPS.length)
    }, 3200)
    return () => clearInterval(t)
  }, [playing, mode])

  const demoStep = DEMO_STEPS[demoStepIdx]

  const vaults: VaultView[] = useMemo(() => {
    if (mode === 'live') return live.data?.vaults ?? []
    return demoStep.vaults
      .map((v) => {
        const extra = demoDeposits[v.vaultId]
        if (!extra) return v
        return {
          ...v,
          total0: v.total0 + extra.a0,
          total1: v.total1 + extra.a1,
          totalSupply: v.totalSupply + extra.sh,
          userShares: v.userShares + extra.sh,
        }
      })
      .sort((a, b) => {
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1
        return b.alpha - a.alpha
      })
  }, [mode, live.data, demoStep, demoDeposits])

  const leader = vaults.find((v) => v.eligible) ?? null
  const selectedVault = vaults.find((v) => v.vaultId === selectedVaultId) ?? leader
  const twapTick = mode === 'live' ? (live.data?.twapTick ?? 0) : demoStep.twapTick
  const token0Symbol = mode === 'live' ? (live.data?.token0Symbol ?? 'YDA') : 'YDA'
  const token1Symbol = mode === 'live' ? (live.data?.token1Symbol ?? 'YDB') : 'YDB'

  const upkeepNeeded = mode === 'live' ? Boolean(live.data?.upkeepNeeded) : demoStep.upkeepNeeded
  const dueVaultIds =
    mode === 'live'
      ? (live.data?.dueVaultIds ?? [])
      : vaults.filter((v) => v.isDue).map((v) => v.vaultId)

  const totalTvlToken1 = useMemo(() => {
    const price = tickToPrice(twapTick)
    return vaults.reduce((acc, v) => acc + v.total0 * price + v.total1, 0)
  }, [vaults, twapTick])

  const saveConfig = (next: DeploymentConfig) => {
    setConfig(next)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    setMode('live')
    setTxStatus(null)
  }

  const handleRouteDeposit = async (amount0Str: string, amount1Str: string) => {
    setTxStatus(null)
    const a0 = Number(amount0Str)
    const a1 = Number(amount1Str)
    if (!Number.isFinite(a0) || !Number.isFinite(a1) || (a0 <= 0 && a1 <= 0)) {
      setTxStatus({ kind: 'err', message: 'Enter positive token amounts.' })
      return
    }

    if (mode === 'demo') {
      if (!leader) return
      const sharesAdded = (a0 + a1) * 0.5
      setDemoDeposits((prev) => {
        const cur = prev[leader.vaultId] ?? { a0: 0, a1: 0, sh: 0 }
        return {
          ...prev,
          [leader.vaultId]: { a0: cur.a0 + a0, a1: cur.a1 + a1, sh: cur.sh + sharesAdded },
        }
      })
      setTxStatus({
        kind: 'ok',
        message: `Simulated CuratorLeague.deposit(): routed ${a0} ${token0Symbol} + ${a1} ${token1Symbol} to leader Vault #${leader.vaultId}.`,
      })
      return
    }

    if (!config || !wallet.address || !live.client) return
    const wc = wallet.getWalletClient()
    if (!wc) return

    setTxBusy(true)
    try {
      if (wallet.isWrongChain) await wallet.switchChain(config.chainId)
      const amt0 = parseUnits(amount0Str || '0', 18)
      const amt1 = parseUnits(amount1Str || '0', 18)

      for (const [token, amt] of [
        [config.token0, amt0],
        [config.token1, amt1],
      ] as const) {
        if (amt === 0n) continue
        const allowance = await live.client.readContract({
          address: token,
          abi: ERC20_ABI,
          functionName: 'allowance',
          args: [wallet.address, config.league],
        })
        if (allowance < amt) {
          const appHash = await wc.writeContract({
            address: token,
            abi: ERC20_ABI,
            functionName: 'approve',
            args: [config.league, amt],
            account: wallet.address,
            chain: SUPPORTED_CHAINS[config.chainId].chain,
          })
          await live.client.waitForTransactionReceipt({ hash: appHash })
        }
      }

      const hash = await wc.writeContract({
        address: config.league,
        abi: CURATOR_LEAGUE_ABI,
        functionName: 'deposit',
        args: [config.poolId, amt0, amt1, 0n, wallet.address],
        account: wallet.address,
        chain: SUPPORTED_CHAINS[config.chainId].chain,
      })
      await live.client.waitForTransactionReceipt({ hash })
      setTxStatus({ kind: 'ok', message: `Routed deposit confirmed (${shortAddress(hash)}).` })
      await live.refresh()
    } catch (e) {
      setTxStatus({ kind: 'err', message: e instanceof Error ? e.message : 'Transaction failed' })
    } finally {
      setTxBusy(false)
    }
  }

  const handleWithdraw = async (vaultId: number, sharesStr: string) => {
    setTxStatus(null)
    const sh = Number(sharesStr)
    if (!Number.isFinite(sh) || sh <= 0) {
      setTxStatus({ kind: 'err', message: 'Enter a positive share amount.' })
      return
    }
    if (mode === 'demo') {
      setTxStatus({
        kind: 'ok',
        message: `Simulated withdraw() of ${formatTokenAmount(sh)} shares from Vault #${vaultId}. Dust position (1e9) untouched.`,
      })
      return
    }
    if (!config || !wallet.address || !live.client) return
    const wc = wallet.getWalletClient()
    if (!wc) return

    setTxBusy(true)
    try {
      if (wallet.isWrongChain) await wallet.switchChain(config.chainId)
      const hash = await wc.writeContract({
        address: config.hook,
        abi: YARDSTICK_HOOK_ABI,
        functionName: 'withdraw',
        args: [BigInt(vaultId), parseUnits(sharesStr, 18), 0n, 0n, wallet.address],
        account: wallet.address,
        chain: SUPPORTED_CHAINS[config.chainId].chain,
      })
      await live.client.waitForTransactionReceipt({ hash })
      setTxStatus({ kind: 'ok', message: `Withdrawal confirmed (${shortAddress(hash)}).` })
      await live.refresh()
    } catch (e) {
      setTxStatus({ kind: 'err', message: e instanceof Error ? e.message : 'Withdrawal failed' })
    } finally {
      setTxBusy(false)
    }
  }

  const handleRebalance = async (
    vaultId: number,
    lower: number,
    upper: number,
    zeroForOne: boolean,
    swapIn: string,
  ) => {
    setTxStatus(null)
    if (mode === 'demo') {
      setTxStatus({
        kind: 'ok',
        message: `Simulated curator rebalance on Vault #${vaultId} to [${lower}, ${upper}] within ±200 tick TWAP guard.`,
      })
      return
    }
    if (!config || !wallet.address || !live.client) return
    const wc = wallet.getWalletClient()
    if (!wc) return

    setTxBusy(true)
    try {
      if (wallet.isWrongChain) await wallet.switchChain(config.chainId)
      const hash = await wc.writeContract({
        address: config.hook,
        abi: YARDSTICK_HOOK_ABI,
        functionName: 'rebalance',
        args: [BigInt(vaultId), lower, upper, zeroForOne, parseUnits(swapIn || '0', 18)],
        account: wallet.address,
        chain: SUPPORTED_CHAINS[config.chainId].chain,
      })
      await live.client.waitForTransactionReceipt({ hash })
      setTxStatus({ kind: 'ok', message: `Rebalance confirmed (${shortAddress(hash)}).` })
      await live.refresh()
    } catch (e) {
      setTxStatus({ kind: 'err', message: e instanceof Error ? e.message : 'Rebalance failed' })
    } finally {
      setTxBusy(false)
    }
  }

  const handlePerformUpkeep = async () => {
    setTxStatus(null)
    if (mode === 'demo') {
      setDemoStepIdx(4)
      setTxStatus({
        kind: 'ok',
        message:
          'Chainlink Automation performUpkeep() settled Vault #1 (+103.5 fee shares, HWM → 1.0432x) and Vault #2 (0 fee shares).',
      })
      return
    }
    if (!config || !wallet.address || !live.client || !live.data) return
    const wc = wallet.getWalletClient()
    if (!wc) return

    setTxBusy(true)
    try {
      if (wallet.isWrongChain) await wallet.switchChain(config.chainId)
      const hash = await wc.writeContract({
        address: config.settler,
        abi: EPOCH_SETTLER_ABI,
        functionName: 'performUpkeep',
        args: [live.data.performData],
        account: wallet.address,
        chain: SUPPORTED_CHAINS[config.chainId].chain,
      })
      await live.client.waitForTransactionReceipt({ hash })
      setTxStatus({ kind: 'ok', message: `Epoch settlement confirmed (${shortAddress(hash)}).` })
      await live.refresh()
    } catch (e) {
      setTxStatus({ kind: 'err', message: e instanceof Error ? e.message : 'Upkeep failed' })
    } finally {
      setTxBusy(false)
    }
  }

  const leaderDelta = formatAlphaDelta(leader?.alpha)

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Ruler className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-zinc-100">Yardstick</span>
                <span className="hidden sm:inline-block rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                  Uniswap v4 · UHI11
                </span>
              </div>
              <p className="hidden md:block text-[11px] text-zinc-400">
                Benchmarked Curator League · Paid only for beating passive LP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode toggle */}
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode('demo')}
                className={`rounded-md px-2.5 py-1.5 font-medium transition-colors focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  mode === 'demo' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Demo Replay
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!config) setConfigOpen(true)
                  else setMode('live')
                }}
                className={`rounded-md px-2.5 py-1.5 font-medium transition-colors focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  mode === 'live'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Live Onchain
              </button>
            </div>

            <button
              type="button"
              onClick={() => setConfigOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-emerald-400"
              aria-label="Configure live deployment addresses"
              title="Configure deployment JSON"
            >
              <Settings2 className="h-4 w-4" />
            </button>

            {mode === 'live' && (
              <button
                type="button"
                onClick={live.refresh}
                disabled={live.loading}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-emerald-400"
                aria-label="Refresh onchain data"
              >
                <RefreshCw className={`h-4 w-4 ${live.loading ? 'animate-spin' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={wallet.connect}
              disabled={wallet.connecting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="font-mono">
                {wallet.address
                  ? shortAddress(wallet.address)
                  : wallet.connecting
                    ? 'Connecting…'
                    : 'Connect Wallet'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {/* Demo Replay Banner */}
        {mode === 'demo' && (
          <section
            aria-label="Interactive demo replay"
            className="rounded-xl border border-emerald-500/25 bg-gradient-to-r from-emerald-950/30 via-zinc-900/80 to-zinc-900/80 p-4"
          >
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                  <span>
                    DEMO REPLAY · STEP {demoStepIdx + 1} / {DEMO_STEPS.length}
                  </span>
                  <span className="text-zinc-600">•</span>
                  <span>{demoStep.title}</span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 max-w-3xl">{demoStep.subtitle}</p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    setDemoStepIdx((i) => Math.max(0, i - 1))
                  }}
                  disabled={demoStepIdx === 0}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-emerald-400"
                  aria-label="Previous demo step"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  {playing ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" /> Auto-Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    setDemoStepIdx((i) => Math.min(DEMO_STEPS.length - 1, i + 1))
                  }}
                  disabled={demoStepIdx === DEMO_STEPS.length - 1}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-emerald-400"
                  aria-label="Next demo step"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* KPI Strip */}
        <section aria-label="Protocol metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>League Leader</span>
              <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-xl font-bold text-zinc-100">
                {leader ? `Vault #${leader.vaultId}` : '--'}
              </span>
              {leader && (
                <span
                  className={`text-xs font-semibold ${
                    leaderDelta.positive ? 'text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  {formatRatio(leader.alpha)} ({leaderDelta.text})
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Receives all routed deposits via CuratorLeague
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Onchain TWAP Mark</span>
              <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-xl font-bold text-zinc-100">
                {formatPrice(tickToPrice(twapTick))}
              </span>
              <span className="text-xs text-zinc-400">tick {twapTick}</span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Recorded in beforeSwap · resists same-block push
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>League TVL ({token1Symbol} eq.)</span>
              <Shield className="h-4 w-4 text-zinc-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono tabular-nums text-xl font-bold text-zinc-100">
              {formatTokenAmount(totalTvlToken1)} {token1Symbol}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              {vaults.length} active vault{vaults.length === 1 ? '' : 's'} · ERC-6909 shares
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Network & Benchmark</span>
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            </div>
            <div className="mt-2 text-lg font-semibold text-zinc-100 truncate">
              {mode === 'demo' ? 'Simulated Pool' : SUPPORTED_CHAINS[targetChainId].label}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500 font-mono">
              {token0Symbol}/{token1Symbol} · 0.30% static fee
            </div>
          </div>
        </section>

        {/* Main 12-col layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            <LeaderboardTable
              vaults={vaults}
              twapTick={twapTick}
              selectedVaultId={selectedVault?.vaultId ?? null}
              onSelectVault={setSelectedVaultId}
              loading={mode === 'live' && live.loading}
              error={mode === 'live' ? live.error : null}
              onRetry={live.refresh}
              token0Symbol={token0Symbol}
              token1Symbol={token1Symbol}
            />

            {mode === 'demo' && (
              <AlphaChart history={DEMO_HISTORY} currentStep={demoStepIdx} />
            )}

            <ChainlinkPanel
              mode={mode}
              settlerAddress={config?.settler}
              upkeepCheckData={config?.upkeepCheckData}
              upkeepNeeded={upkeepNeeded}
              dueVaultIds={dueVaultIds}
              epochSecondsLeft={mode === 'demo' ? demoStep.epochSecondsLeft : 0}
              onPerformUpkeep={handlePerformUpkeep}
              txBusy={txBusy}
            />
          </div>

          <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
            <ActionPanel
              mode={mode}
              leader={leader}
              selectedVault={selectedVault}
              twapTick={twapTick}
              token0Symbol={token0Symbol}
              token1Symbol={token1Symbol}
              walletAddress={wallet.address}
              txBusy={txBusy}
              txStatus={txStatus}
              onRouteDeposit={handleRouteDeposit}
              onWithdraw={handleWithdraw}
              onRebalance={handleRebalance}
            />

            {/* Selected Vault Audit / Benchmark Guarantees Card */}
            {selectedVault && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">
                    Vault #{selectedVault.vaultId} Benchmark Proof
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    Dust L = {selectedVault.dustLiquidity}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                  <div className="rounded-lg bg-zinc-950/60 p-2 border border-zinc-800/80">
                    <dt className="text-[10px] text-zinc-400 font-sans">Benchmark Range</dt>
                    <dd className="text-zinc-200 mt-0.5">
                      [{selectedVault.benchLower}, {selectedVault.benchUpper}]
                    </dd>
                  </div>
                  <div className="rounded-lg bg-zinc-950/60 p-2 border border-zinc-800/80">
                    <dt className="text-[10px] text-zinc-400 font-sans">High-Water Mark</dt>
                    <dd className="text-zinc-200 mt-0.5">
                      {formatRatio(selectedVault.highWaterMark)}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-zinc-950/60 p-2 border border-zinc-800/80">
                    <dt className="text-[10px] text-zinc-400 font-sans">NAV / Share</dt>
                    <dd className="text-zinc-200 mt-0.5">
                      {formatPrice(selectedVault.navPerShare)} {token1Symbol}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-zinc-950/60 p-2 border border-zinc-800/80">
                    <dt className="text-[10px] text-zinc-400 font-sans">Total Supply</dt>
                    <dd className="text-zinc-200 mt-0.5">
                      {formatTokenAmount(selectedVault.totalSupply)} sh
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </div>
      </main>

      <ConfigModal
        open={configOpen}
        config={config}
        onClose={() => setConfigOpen(false)}
        onSave={saveConfig}
      />
    </div>
  )
}

export default App
