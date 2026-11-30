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
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
        <div className="h-5 w-44 animate-pulse rounded bg-zinc-800" />
        <div className="h-16 w-full animate-pulse rounded bg-zinc-800/70" />
        <div className="h-16 w-full animate-pulse rounded bg-zinc-800/70" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 text-center space-y-3">
        <p className="text-sm font-medium text-rose-200">Unable to load curator standings</p>
        <p className="text-xs text-rose-300/80 font-mono break-all max-w-lg mx-auto">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center rounded-lg bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-700 focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            Retry RPC read
          </button>
        )}
      </div>
    )
  }

  if (vaults.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center space-y-2">
        <p className="text-sm font-medium text-zinc-200">No curator vaults on this pool yet</p>
        <p className="text-xs text-zinc-400">
          Deploy demo vaults with <code className="font-mono text-zinc-300">01_SetupDemo.s.sol</code> or switch to Demo Simulation mode.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">Curator League Standings</h2>
          <p className="text-xs text-zinc-400">
            Sorted onchain by <code className="font-mono text-zinc-300">alpha = vaultIndex / benchIndex</code>. New deposits route to #1.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          TWAP-valued · IL included
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-zinc-800/80 text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="py-2.5 pl-4 pr-2 font-medium">Rank</th>
              <th className="py-2.5 px-2 font-medium">Vault / Curator</th>
              <th className="py-2.5 px-2 font-medium">Active vs Benchmark</th>
              <th className="py-2.5 px-2 font-medium text-right">Vault / Bench</th>
              <th className="py-2.5 px-2 font-medium text-right">Alpha</th>
              <th className="py-2.5 px-2 font-medium text-right">Fee / HWM</th>
              <th className="py-2.5 pl-2 pr-4 font-medium text-right">Holdings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-sm">
            {vaults.map((v, idx) => {
              const isLeader = idx === 0 && v.eligible
              const isSelected = v.vaultId === selectedVaultId
              const delta = formatAlphaDelta(v.alpha)

              return (
                <tr
                  key={v.vaultId}
                  className={`transition-colors ${
                    isSelected ? 'bg-zinc-800/70' : 'hover:bg-zinc-800/40'
                  }`}
                >
                  <td className="py-3.5 pl-4 pr-2 align-top">
                    <button
                      type="button"
                      onClick={() => onSelectVault(v.vaultId)}
                      className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-left focus-visible:ring-2 focus-visible:ring-emerald-400"
                      aria-label={`Inspect ${v.name}`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-semibold ${
                          isLeader
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      {isLeader && (
                        <Crown
                          className="h-3.5 w-3.5 text-amber-400"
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
                          className="font-medium text-zinc-100 hover:text-emerald-300 text-left focus-visible:ring-2 focus-visible:ring-emerald-400 rounded"
                        >
                          {v.name}
                        </button>
                        {v.isDue && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 border border-amber-500/30">
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            Due
                          </span>
                        )}
                        {!v.eligible && (
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400 border border-zinc-700">
                            Warming up
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-zinc-400 font-mono">
                        <span>{shortAddress(v.curator)}</span>
                        <button
                          type="button"
                          onClick={(e) => handleCopy(e, v.vaultId, v.curator)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-zinc-700/70 text-zinc-400 hover:text-zinc-200 focus-visible:ring-2 focus-visible:ring-emerald-400"
                          aria-label={`Copy curator address ${v.curator}`}
                        >
                          {copiedId === v.vaultId ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>

                      {v.strategyNote && (
                        <p className="text-[11px] text-zinc-400 max-w-xs leading-snug">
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
                    <div className="text-zinc-100">{formatRatio(v.vaultIndex)}</div>
                    <div className="text-zinc-500">{formatRatio(v.benchIndex)}</div>
                  </td>

                  <td className="py-3.5 px-2 align-top text-right font-mono tabular-nums">
                    <div
                      className={`inline-flex flex-col items-end rounded-md px-2 py-1 ${
                        delta.neutral
                          ? 'bg-zinc-800/80 text-zinc-200'
                          : delta.positive
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      <span className="text-xs font-semibold">{formatRatio(v.alpha)}</span>
                      <span className="text-[11px]">{delta.text}</span>
                    </div>
                  </td>

                  <td className="py-3.5 px-2 align-top text-right font-mono tabular-nums text-xs">
                    <div className="text-zinc-200">
                      {formatPercent(v.performanceFeeBps / 100, 0)}
                    </div>
                    <div className="text-zinc-500" title="High-water mark">
                      HWM {formatRatio(v.highWaterMark)}
                    </div>
                    {v.feeSharesEarned > 0 && (
                      <div className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />+
                        {formatTokenAmount(v.feeSharesEarned)} sh
                      </div>
                    )}
                  </td>

                  <td className="py-3.5 pl-2 pr-4 align-top text-right font-mono tabular-nums text-xs">
                    <div className="text-zinc-200">
                      {formatTokenAmount(v.total0)} {token0Symbol}
                    </div>
                    <div className="text-zinc-400">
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
