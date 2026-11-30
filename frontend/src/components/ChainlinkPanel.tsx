import { Check, Copy, Link2, Zap } from 'lucide-react'
import { useState } from 'react'
import { formatDuration, shortAddress } from '../lib/format'

interface ChainlinkPanelProps {
  mode: 'demo' | 'live'
  settlerAddress?: string
  upkeepCheckData?: string
  upkeepNeeded: boolean
  dueVaultIds: number[]
  epochSecondsLeft: number
  onPerformUpkeep: () => void
  txBusy: boolean
}

export function ChainlinkPanel({
  mode,
  settlerAddress,
  upkeepCheckData,
  upkeepNeeded,
  dueVaultIds,
  epochSecondsLeft,
  onPerformUpkeep,
  txBusy,
}: ChainlinkPanelProps) {
  const [copied, setCopied] = useState(false)

  const copyCheckData = () => {
    if (!upkeepCheckData) return
    navigator.clipboard?.writeText(upkeepCheckData)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-400">
            <Link2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Chainlink Automation · EpochSettler
            </h3>
            <p className="text-xs text-zinc-400">
              Permissionless <code className="font-mono text-zinc-300">checkUpkeep / performUpkeep</code> settles up to 10 vaults/run (~915k gas)
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            upkeepNeeded
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              upkeepNeeded ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
            aria-hidden="true"
          />
          {upkeepNeeded ? `Upkeep Needed (${dueVaultIds.length} due)` : 'All Epochs Current'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
          <div className="text-zinc-400">Next Epoch</div>
          <div className="mt-0.5 font-mono tabular-nums font-medium text-zinc-100">
            {upkeepNeeded ? 'Due now' : formatDuration(epochSecondsLeft)}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
          <div className="text-zinc-400">Due Vaults</div>
          <div className="mt-0.5 font-mono tabular-nums font-medium text-zinc-100">
            {dueVaultIds.length > 0 ? dueVaultIds.map((id) => `#${id}`).join(', ') : 'None'}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
          <div className="text-zinc-400">Gas Limit</div>
          <div className="mt-0.5 font-mono tabular-nums font-medium text-zinc-100">
            1.5M (915k/10v)
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
          <div className="text-zinc-400">Settler Contract</div>
          <div className="mt-0.5 font-mono text-zinc-100">
            {settlerAddress ? shortAddress(settlerAddress) : 'Base Sepolia'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {upkeepCheckData ? (
          <button
            type="button"
            onClick={copyCheckData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-2 text-xs font-mono text-zinc-300 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? 'Copied checkData' : 'Copy upkeepCheckData'}
          </button>
        ) : (
          <span className="text-xs text-zinc-500">
            {mode === 'demo'
              ? 'Advance to Step 3 to trigger Chainlink Automation settlement.'
              : 'Configure deployment JSON to copy upkeepCheckData.'}
          </span>
        )}

        <button
          type="button"
          disabled={!upkeepNeeded || txBusy}
          onClick={onPerformUpkeep}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          {txBusy ? 'Settling…' : 'Run performUpkeep()'}
        </button>
      </div>
    </div>
  )
}
