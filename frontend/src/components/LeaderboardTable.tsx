import { Check, Copy, Crown, ShieldCheck, Sparkles, Clock } from 'lucide-react'
import { useState } from 'react'
import type { VaultView } from '../lib/demoData'
import {
  formatAlphaDelta,
  formatPercent,
  formatRatio,
  formatTokenAmount,
  shortAddress,
} from '../lib/format'
import { RangeBar } from './RangeBar'

interface LeaderboardTableProps {
  vaults: VaultView[]
  twapTick: number
  selectedVaultId: number | null
  onSelectVault: (vaultId: number) => void
  loading: boolean
  error: string | null
  onRetry?: () => void
  token0Symbol: string
  token1Symbol: string
}

export function LeaderboardTable({
  vaults,
  twapTick,
  selectedVaultId,
  onSelectVault,
  loading,
  error,
  onRetry,
  token0Symbol,
  token1Symbol,
}: LeaderboardTableProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const handleCopy = (e: React.MouseEvent, vaultId: number, address: string) => {
    e.stopPropagation()
    navigator.clipboard?.writeText(address)
    setCopiedId(vaultId)
    setTimeout(() => setCopiedId(null), 1500)
  }

  if (loading && vaults.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card/60 p-5 space-y-3">
        <div className="h-5 w-44 animate-pulse rounded bg-secondary" />
        <div className="h-16 w-full animate-pulse rounded bg-secondary/70" />
        <div className="h-16 w-full animate-pulse rounded bg-secondary/70" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-negative/30 bg-negative/10 p-6 text-center space-y-3">
        <p className="text-sm font-medium text-negative">Unable to load curator standings</p>
        <p className="text-xs text-negative font-mono break-all max-w-lg mx-auto">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center rounded-lg bg-secondary px-4 py-2 text-xs font-medium text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            Retry RPC read
          </button>
        )}
      </div>
    )
  }

  if (vaults.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card/60 p-8 text-center space-y-2">
        <p className="text-sm font-medium text-foreground">No curator vaults on this pool yet</p>
        <p className="text-xs text-muted-foreground">
          Deploy demo vaults with <code className="font-mono text-foreground">01_SetupDemo.s.sol</code> or switch to Demo Simulation mode.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-border bg-card/60 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-base font-display font-bold tracking-tight text-foreground">Curator League Standings</h2>
          <p className="text-xs text-muted-foreground">
            Sorted onchain by <code className="font-mono text-foreground">alpha = vaultIndex / benchIndex</code>. New deposits route to #1.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/80 px-2.5 py-1 text-[11px] font-medium text-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-positive-strong" aria-hidden="true" />
          TWAP-valued · IL included
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="py-2.5 pl-4 pr-2 font-medium">Rank</th>
              <th className="py-2.5 px-2 font-medium">Vault / Curator</th>
              <th className="py-2.5 px-2 font-medium">Active vs Benchmark</th>
              <th className="py-2.5 px-2 font-medium text-right">Vault / Bench</th>
              <th className="py-2.5 px-2 font-medium text-right">Alpha</th>
              <th className="py-2.5 px-2 font-medium text-right">Fee / HWM</th>
              <th className="py-2.5 pl-2 pr-4 font-medium text-right">Holdings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-sm">
            {vaults.map((v, idx) => {
              const isLeader = idx === 0 && v.eligible
              const isSelected = v.vaultId === selectedVaultId
              const delta = formatAlphaDelta(v.alpha)

              return (
                <tr
                  key={v.vaultId}
                  className={`transition-colors ${
                    isSelected ? 'bg-secondary/70' : 'hover:bg-secondary/40'
                  }`}
                >
                  <td className="py-3.5 pl-4 pr-2 align-top">
                    <button
                      type="button"
                      onClick={() => onSelectVault(v.vaultId)}
                      className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-left focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Inspect ${v.name}`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-semibold ${
                          isLeader
                            ? 'bg-positive text-positive-foreground border border-positive-strong/30'
                            : 'bg-secondary text-muted-foreground border border-border'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      {isLeader && (
                        <Crown
                          className="h-3.5 w-3.5 text-warning"
                          aria-label="League Leader"
                        />
                      )}
                    </button>
                  </td>

                  <td className="py-3.5 px-2 align-top">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectVault(v.vaultId)}
                          className="font-medium text-foreground hover:text-positive-strong text-left focus-visible:ring-2 focus-visible:ring-ring rounded"
                        >
                          {v.name}
                        </button>
                        {v.isDue && (
                          <span className="inline-flex items-center gap-1 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning border border-warning/30">
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            Due
                          </span>
                        )}
                        {!v.eligible && (
                          <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground border border-border">
                            Warming up
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                        <span>{shortAddress(v.curator)}</span>
                        <button
                          type="button"
                          onClick={(e) => handleCopy(e, v.vaultId, v.curator)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent/70 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`Copy curator address ${v.curator}`}
                        >
                          {copiedId === v.vaultId ? (
                            <Check className="h-3 w-3 text-positive-strong" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>

                      {v.strategyNote && (
                        <p className="text-[11px] text-muted-foreground max-w-xs leading-snug">
                          {v.strategyNote}
                        </p>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-2 align-top">
                    <RangeBar
                      tickLower={v.tickLower}
                      tickUpper={v.tickUpper}
                      benchLower={v.benchLower}
                      benchUpper={v.benchUpper}
                      twapTick={twapTick}
                    />
                  </td>

                  <td className="py-3.5 px-2 align-top text-right font-mono tabular-nums text-xs">
                    <div className="text-foreground">{formatRatio(v.vaultIndex)}</div>
                    <div className="text-muted-foreground">{formatRatio(v.benchIndex)}</div>
                  </td>

                  <td className="py-3.5 px-2 align-top text-right font-mono tabular-nums">
                    <div
                      className={`inline-flex flex-col items-end rounded-md px-2 py-1 ${
                        delta.neutral
                          ? 'bg-secondary/80 text-foreground'
                          : delta.positive
                            ? 'bg-positive text-positive-foreground'
                            : 'bg-negative/15 text-negative'
                      }`}
                    >
                      <span className="text-xs font-semibold">{formatRatio(v.alpha)}</span>
                      <span className="text-[11px]">{delta.text}</span>
                    </div>
                  </td>

                  <td className="py-3.5 px-2 align-top text-right font-mono tabular-nums text-xs">
                    <div className="text-foreground">
                      {formatPercent(v.performanceFeeBps / 100, 0)}
                    </div>
                    <div className="text-muted-foreground" title="High-water mark">
                      HWM {formatRatio(v.highWaterMark)}
                    </div>
                    {v.feeSharesEarned > 0 && (
                      <div className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-positive-strong">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />+
                        {formatTokenAmount(v.feeSharesEarned)} sh
                      </div>
                    )}
                  </td>

                  <td className="py-3.5 pl-2 pr-4 align-top text-right font-mono tabular-nums text-xs">
                    <div className="text-foreground">
                      {formatTokenAmount(v.total0)} {token0Symbol}
                    </div>
                    <div className="text-muted-foreground">
                      {formatTokenAmount(v.total1)} {token1Symbol}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
