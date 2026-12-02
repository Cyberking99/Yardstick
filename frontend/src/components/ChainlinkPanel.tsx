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
    <div className="rounded-xl border border-border bg-card/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-info/15 border border-info/30 text-info">
            <Link2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-display font-bold tracking-tight text-foreground">
              Chainlink Automation · EpochSettler
            </h3>
            <p className="text-xs text-muted-foreground">
              Permissionless <code className="font-mono text-foreground">checkUpkeep / performUpkeep</code> settles up to 10 vaults/run (~915k gas)
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            upkeepNeeded
              ? 'bg-warning/15 text-warning border border-warning/30'
              : 'bg-positive text-positive-foreground border border-positive-strong/30'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              upkeepNeeded ? 'bg-warning' : 'bg-positive-strong'
            }`}
            aria-hidden="true"
          />
          {upkeepNeeded ? `Upkeep Needed (${dueVaultIds.length} due)` : 'All Epochs Current'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-border bg-background/60 p-2.5">
          <div className="text-muted-foreground">Next Epoch</div>
          <div className="mt-0.5 font-mono tabular-nums font-medium text-foreground">
            {upkeepNeeded ? 'Due now' : formatDuration(epochSecondsLeft)}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-background/60 p-2.5">
          <div className="text-muted-foreground">Due Vaults</div>
          <div className="mt-0.5 font-mono tabular-nums font-medium text-foreground">
            {dueVaultIds.length > 0 ? dueVaultIds.map((id) => `#${id}`).join(', ') : 'None'}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-background/60 p-2.5">
          <div className="text-muted-foreground">Gas Limit</div>
          <div className="mt-0.5 font-mono tabular-nums font-medium text-foreground">
            1.5M (915k/10v)
          </div>
        </div>

        <div className="rounded-lg border border-border bg-background/60 p-2.5">
          <div className="text-muted-foreground">Settler Contract</div>
          <div className="mt-0.5 font-mono text-foreground">
            {settlerAddress ? shortAddress(settlerAddress) : 'Base Sepolia'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {upkeepCheckData ? (
          <button
            type="button"
            onClick={copyCheckData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/80 px-3 py-2 text-xs font-mono text-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-positive-strong" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? 'Copied checkData' : 'Copy upkeepCheckData'}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">
            {mode === 'demo'
              ? 'Advance to Step 3 to trigger Chainlink Automation settlement.'
              : 'Configure deployment JSON to copy upkeepCheckData.'}
          </span>
        )}

        <button
          type="button"
          disabled={!upkeepNeeded || txBusy}
          onClick={onPerformUpkeep}
          className="inline-flex items-center gap-1.5 rounded-lg bg-info px-3.5 py-2 text-xs font-semibold text-background hover:bg-info/90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-info"
        >
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          {txBusy ? 'Settling…' : 'Run performUpkeep()'}
        </button>
      </div>
    </div>
  )
}
