import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { SUPPORTED_CHAINS, type DeploymentConfig, type SupportedChainId } from '../lib/chains'

interface ConfigModalProps {
  open: boolean
  config: DeploymentConfig | null
  onClose: () => void
  onSave: (cfg: DeploymentConfig) => void
}

export function ConfigModal({ open, config, onClose, onSave }: ConfigModalProps) {
  const [chainId, setChainId] = useState<SupportedChainId>(config?.chainId ?? 84532)
  const [rpcUrl, setRpcUrl] = useState(config?.rpcUrl ?? '')
  const [jsonInput, setJsonInput] = useState(config ? JSON.stringify(config, null, 2) : '')
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    try {
      const parsed = JSON.parse(jsonInput)
      const required = ['hook', 'league', 'settler', 'token0', 'token1', 'poolId'] as const
      for (const k of required) {
        if (typeof parsed[k] !== 'string' || !parsed[k].startsWith('0x')) {
          throw new Error(`Missing or invalid "${k}" hex address/bytes32 in deployment JSON.`)
        }
      }
      const nextChain = (parsed.chainId ?? chainId) as SupportedChainId
      if (!(nextChain in SUPPORTED_CHAINS)) {
        throw new Error(`Unsupported chainId: ${nextChain}. Use 84532, 1301, or 31337.`)
      }
      onSave({
        chainId: nextChain,
        rpcUrl: rpcUrl.trim() || undefined,
        hook: parsed.hook,
        league: parsed.league,
        settler: parsed.settler,
        upkeepCheckData: parsed.upkeepCheckData || parsed.poolId,
        token0: parsed.token0,
        token1: parsed.token1,
        poolId: parsed.poolId,
      })
      onClose()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Invalid JSON')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="config-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="config-modal-title" className="text-base font-display font-bold tracking-tight text-foreground">
              Live Deployment Config
            </h2>
            <p className="text-xs text-muted-foreground">
              Paste the contents of <code className="font-mono">deployments/&lt;chainId&gt;.json</code> from{' '}
              <code className="font-mono">01_SetupDemo.s.sol</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cfg-chain" className="block text-xs font-medium text-foreground mb-1">
                Default Network
              </label>
              <select
                id="cfg-chain"
                value={chainId}
                onChange={(e) => setChainId(Number(e.target.value) as SupportedChainId)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value={84532}>Base Sepolia (84532)</option>
                <option value={1301}>Unichain Sepolia (1301)</option>
                <option value={31337}>Anvil Local (31337)</option>
              </select>
            </div>
            <div>
              <label htmlFor="cfg-rpc" className="block text-xs font-medium text-foreground mb-1">
                Custom RPC URL (optional)
              </label>
              <input
                id="cfg-rpc"
                type="url"
                placeholder={SUPPORTED_CHAINS[chainId].rpcUrl}
                value={rpcUrl}
                onChange={(e) => setRpcUrl(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cfg-json" className="block text-xs font-medium text-foreground mb-1">
              Deployment JSON
            </label>
            <textarea
              id="cfg-json"
              rows={9}
              required
              placeholder={`{\n  "chainId": 84532,\n  "hook": "0x...",\n  "league": "0x...",\n  "settler": "0x...",\n  "upkeepCheckData": "0x...",\n  "token0": "0x...",\n  "token1": "0x...",\n  "poolId": "0x..."\n}`}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              className="w-full rounded-lg border border-border bg-background p-3 text-xs font-mono text-foreground focus:border-ring focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </div>

          {err && (
            <p className="text-xs text-negative bg-negative/10 border border-negative/30 rounded-lg px-3 py-2">
              {err}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
            >
              Save & Connect Live
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
