import { formatRatio, formatAlphaDelta } from '../lib/format'
import type { HistoryPoint } from '../lib/demoData'

interface AlphaChartProps {
  history: HistoryPoint[]
  currentStep: number
}

export function AlphaChart({ history, currentStep }: AlphaChartProps) {
  const visible = history.slice(0, Math.max(1, currentStep + 1))

  const width = 560
  const height = 190
  const padL = 46
  const padR = 18
  const padT = 16
  const padB = 28

  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const minY = 0.94
  const maxY = 1.07

  const xFor = (i: number) =>
    history.length <= 1 ? padL : padL + (i / (history.length - 1)) * innerW
  const yFor = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val))
    return padT + ((maxY - clamped) / (maxY - minY)) * innerH
  }

  const buildPath = (vaultId: number) =>
    visible
      .map((pt, i) => {
        const alpha = pt.vaults[vaultId]?.alpha ?? 1
        return `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(alpha).toFixed(1)}`
      })
      .join(' ')

  const latest = visible[visible.length - 1]
  const v1Alpha = latest?.vaults[1]?.alpha ?? 1
  const v2Alpha = latest?.vaults[2]?.alpha ?? 1
  const v1Delta = formatAlphaDelta(v1Alpha)
  const v2Delta = formatAlphaDelta(v2Alpha)

  const yTicks = [1.06, 1.03, 1.0, 0.97, 0.94]

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Alpha vs. Passive Benchmark
          </h2>
          <p className="text-xs text-zinc-400">
            1.0000x = matched passive LP in the same range (IL + fees included)
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            Vault #1 {formatRatio(v1Alpha)} ({v1Delta.text})
          </span>
          <span className="flex items-center gap-1.5 text-rose-400">
            <span className="h-2 w-2 rounded-full bg-rose-400" aria-hidden="true" />
            Vault #2 {formatRatio(v2Alpha)} ({v2Delta.text})
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Line chart of curator alpha relative to the passive benchmark across epochs"
      >
        {/* Horizontal gridlines */}
        {yTicks.map((tick) => {
          const y = yFor(tick)
          const isBench = Math.abs(tick - 1.0) < 0.001
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke={isBench ? '#a1a1aa' : '#27272a'}
                strokeWidth={isBench ? 1.25 : 1}
                strokeDasharray={isBench ? '4 4' : undefined}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-zinc-400 text-[10px] font-mono tabular-nums"
              >
                {tick.toFixed(2)}x
              </text>
            </g>
          )
        })}

        {/* Benchmark label */}
        <text
          x={width - padR}
          y={yFor(1.0) - 5}
          textAnchor="end"
          className="fill-zinc-400 text-[10px] font-mono"
        >
          Passive Benchmark (1.00x)
        </text>

        {/* X-axis step labels */}
        {history.map((pt, i) => (
          <text
            key={pt.step}
            x={xFor(i)}
            y={height - 6}
            textAnchor="middle"
            className={`text-[10px] font-mono ${
              i === currentStep ? 'fill-zinc-100 font-semibold' : 'fill-zinc-500'
            }`}
          >
            {pt.label}
          </text>
        ))}

        {/* Vault #2 path (Bad curator) */}
        <path
          d={buildPath(2)}
          fill="none"
          stroke="#fb7185"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Vault #1 path (Good curator) */}
        <path
          d={buildPath(1)}
          fill="none"
          stroke="#34d399"
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data points */}
        {visible.map((pt, i) => (
          <g key={pt.step}>
            <circle
              cx={xFor(i)}
              cy={yFor(pt.vaults[2]?.alpha ?? 1)}
              r={i === visible.length - 1 ? 4 : 2.5}
              fill="#fb7185"
            />
            <circle
              cx={xFor(i)}
              cy={yFor(pt.vaults[1]?.alpha ?? 1)}
              r={i === visible.length - 1 ? 4.5 : 2.5}
              fill="#34d399"
            />
          </g>
        ))}
      </svg>
    </div>
  )
}
