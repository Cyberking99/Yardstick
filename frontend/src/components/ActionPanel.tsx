import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Crown, SlidersHorizontal, ShieldAlert } from 'lucide-react'
import type { VaultView } from '../lib/demoData'
import { formatAlphaDelta, formatRatio, formatTokenAmount } from '../lib/format'

type Tab = 'route' | 'withdraw' | 'rebalance'

interface ActionPanelProps {
  mode: 'demo' | 'live'
  leader: VaultView | null
  selectedVault: VaultView | null
  twapTick: number
  token0Symbol: string
  token1Symbol: string
  walletAddress: `0x${string}` | null
  txBusy: boolean
  txStatus: { kind: 'ok' | 'err'; message: string } | null
  onRouteDeposit: (amount0: string, amount1: string) => void
  onWithdraw: (vaultId: number, shares: string) => void
  onRebalance: (
    vaultId: number,
    tickLower: number,
    tickUpper: number,
    zeroForOne: boolean,
    swapAmountIn: string,
  ) => void
}

export function ActionPanel({
  mode,
  leader,
  selectedVault,
  twapTick,
  token0Symbol,
  token1Symbol,
  walletAddress,
  txBusy,
  txStatus,
  onRouteDeposit,
  onWithdraw,
  onRebalance,
}: ActionPanelProps) {
  const [tab, setTab] = useState<Tab>('route')
  const [amount0, setAmount0] = useState('100')
  const [amount1, setAmount1] = useState('100')
  const [withdrawShares, setWithdrawShares] = useState('500')

  const defaultLower = Math.floor((twapTick - 600) / 60) * 60
  const defaultUpper = Math.ceil((twapTick + 600) / 60) * 60
  const [tickLower, setTickLower] = useState(String(defaultLower))
  const [tickUpper, setTickUpper] = useState(String(defaultUpper))
  const [zeroForOne, setZeroForOne] = useState(true)
  const [swapAmountIn, setSwapAmountIn] = useState('0')

  const targetVault = selectedVault ?? leader
  const leaderDelta = formatAlphaDelta(leader?.alpha)

  const parsedLower = Number(tickLower)
  const parsedUpper = Number(tickUpper)
  const rangeValid =
    Number.isInteger(parsedLower) &&
    Number.isInteger(parsedUpper) &&
    parsedLower < parsedUpper &&
    parsedLower % 60 === 0 &&
    parsedUpper % 60 === 0 &&
    twapTick >= parsedLower &&
    twapTick < parsedUpper

  return (
    <div className="rounded-xl border border-border bg-card/60 overflow-hidden flex flex-col">
      {/* Tab bar */}
      <div
        role="tablist"
        aria-label="Vault actions"
        className="grid grid-cols-3 border-b border-border bg-background/40"
      >
        {(
          [
            { id: 'route', label: 'Route Deposit', icon: ArrowDownToLine },
            { id: 'withdraw', label: 'Withdraw', icon: ArrowUpFromLine },
            { id: 'rebalance', label: 'Rebalance', icon: SlidersHorizontal },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-1.5 py-3 px-2 text-xs font-medium transition-colors border-b-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                active
                  ? 'border-primary text-foreground bg-card/80'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      <div className="p-4 space-y-4 flex-1">
        {tab === 'route' && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              onRouteDeposit(amount0, amount1)
            }}
          >
            <div className="rounded-lg border border-positive-strong/30 bg-positive/30 p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-positive-strong">
                  <Crown className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                  League Router Destination
                </span>
                <span className="font-mono tabular-nums text-positive-strong">
                  {leader ? `${formatRatio(leader.alpha)} (${leaderDelta.text})` : '--'}
                </span>
              </div>
              <p className="text-xs text-foreground">
                {leader
                  ? `CuratorLeague.deposit() will route new liquidity to ${leader.name} and refund unused tokens.`
                  : 'No eligible vault yet — vaults must pass the minimum track record.'}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="route-amount0"
                  className="block text-xs font-medium text-foreground mb-1"
                >
                  Max {token0Symbol}
                </label>
                <input
                  id="route-amount0"
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={amount0}
                  onChange={(e) => setAmount0(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-mono tabular-nums text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>

              <div>
                <label
                  htmlFor="route-amount1"
                  className="block text-xs font-medium text-foreground mb-1"
                >
                  Max {token1Symbol}
                </label>
                <input
                  id="route-amount1"
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={amount1}
                  onChange={(e) => setAmount1(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-mono tabular-nums text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!leader || txBusy || (mode === 'live' && !walletAddress)}
              className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-ring"
            >
              {txBusy
                ? 'Submitting…'
                : mode === 'live' && !walletAddress
                  ? 'Connect wallet to deposit'
                  : leader
                    ? `Deposit into Leader (Vault #${leader.vaultId})`
                    : 'No eligible leader'}
            </button>
          </form>
        )}

        {tab === 'withdraw' && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (targetVault) onWithdraw(targetVault.vaultId, withdrawShares)
            }}
          >
            <div className="rounded-lg border border-border bg-background/60 p-3 flex items-center justify-between text-xs">
              <div>
                <div className="text-muted-foreground">Selected Vault</div>
                <div className="font-medium text-foreground mt-0.5">
                  {targetVault ? targetVault.name : 'Select a vault from the table'}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-muted-foreground">Your ERC-6909 Shares</div>
                <div className="text-foreground mt-0.5">
                  {targetVault ? formatTokenAmount(targetVault.userShares) : '--'}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="withdraw-shares" className="text-xs font-medium text-foreground">
                  Shares to Burn
                </label>
                {targetVault && targetVault.userShares > 0 && (
                  <button
                    type="button"
                    onClick={() => setWithdrawShares(String(targetVault.userShares))}
                    className="text-[11px] font-mono text-positive-strong hover:text-positive-strong"
                  >
                    Max
                  </button>
                )}
              </div>
              <input
                id="withdraw-shares"
                type="number"
                step="any"
                min="0"
                required
                value={withdrawShares}
                onChange={(e) => setWithdrawShares(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-mono tabular-nums text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Burns ERC-6909 vault shares for a pro-rata slice of active liquidity, collected swap
              fees, and idle tokens. Benchmark dust (<code className="font-mono">1e9</code>) is
              never touched.
            </p>

            <button
              type="submit"
              disabled={!targetVault || txBusy || (mode === 'live' && !walletAddress)}
              className="w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-ring"
            >
              {txBusy
                ? 'Withdrawing…'
                : targetVault
                  ? `Withdraw from Vault #${targetVault.vaultId}`
                  : 'Select a vault'}
            </button>
          </form>
        )}

        {tab === 'rebalance' && (
          <form
            className="space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (targetVault && rangeValid) {
                onRebalance(targetVault.vaultId, parsedLower, parsedUpper, zeroForOne, swapAmountIn)
              }
            }}
          >
            <div className="rounded-lg border border-border bg-background/60 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Curator Control</span>
                <span className="font-mono tabular-nums text-foreground">
                  TWAP tick: {twapTick}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                New range must contain TWAP tick (spacing 60). Spot must stay within ±200 ticks of
                TWAP. Benchmark range never moves.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="rebal-lower" className="block text-xs font-medium text-foreground mb-1">
                  New Tick Lower
                </label>
                <input
                  id="rebal-lower"
                  type="number"
                  step={60}
                  required
                  value={tickLower}
                  onChange={(e) => setTickLower(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono tabular-nums text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>
              <div>
                <label htmlFor="rebal-upper" className="block text-xs font-medium text-foreground mb-1">
                  New Tick Upper
                </label>
                <input
                  id="rebal-upper"
                  type="number"
                  step={60}
                  required
                  value={tickUpper}
                  onChange={(e) => setTickUpper(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono tabular-nums text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="rebal-dir" className="block text-xs font-medium text-foreground mb-1">
                  Swap Direction
                </label>
                <select
                  id="rebal-dir"
                  value={zeroForOne ? '0to1' : '1to0'}
                  onChange={(e) => setZeroForOne(e.target.value === '0to1')}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-mono text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <option value="0to1">
                    {token0Symbol} → {token1Symbol}
                  </option>
                  <option value="1to0">
                    {token1Symbol} → {token0Symbol}
                  </option>
                </select>
              </div>
              <div>
                <label htmlFor="rebal-swap" className="block text-xs font-medium text-foreground mb-1">
                  Swap Amount In
                </label>
                <input
                  id="rebal-swap"
                  type="number"
                  step="any"
                  min="0"
                  value={swapAmountIn}
                  onChange={(e) => setSwapAmountIn(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono tabular-nums text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>
            </div>

            {!rangeValid && (
              <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-[11px] text-warning">
                <ShieldAlert className="h-4 w-4 shrink-0 text-warning mt-0.5" aria-hidden="true" />
                <span>
                  Ticks must be multiples of 60 and contain current TWAP tick ({twapTick}).
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={!targetVault || !rangeValid || txBusy || (mode === 'live' && !walletAddress)}
              className="w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-ring"
            >
              {txBusy
                ? 'Rebalancing…'
                : targetVault
                  ? `Rebalance Vault #${targetVault.vaultId}`
                  : 'Select a vault'}
            </button>
          </form>
        )}

        {txStatus && (
          <div
            role="status"
            className={`rounded-lg border px-3 py-2.5 text-xs leading-snug ${
              txStatus.kind === 'ok'
                ? 'border-positive-strong/30 bg-positive/40 text-positive-strong'
                : 'border-negative/30 bg-negative/10 text-negative'
            }`}
          >
            {txStatus.message}
          </div>
        )}
      </div>
    </div>
  )
}
