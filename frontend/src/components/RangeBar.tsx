interface RangeBarProps {
  tickLower: number
  tickUpper: number
  benchLower: number
  benchUpper: number
  twapTick: number
}

export function RangeBar({
  tickLower,
  tickUpper,
  benchLower,
  benchUpper,
  twapTick,
}: RangeBarProps) {
  const minTick = Math.min(tickLower, benchLower, twapTick) - 400
  const maxTick = Math.max(tickUpper, benchUpper, twapTick) + 400
  const span = Math.max(1, maxTick - minTick)

  const pct = (t: number) => Math.max(0, Math.min(100, ((t - minTick) / span) * 100))

  const benchL = pct(benchLower)
  const benchW = Math.max(2, pct(benchUpper) - benchL)
  const activeL = pct(tickLower)
  const activeW = Math.max(2, pct(tickUpper) - activeL)
  const twapPos = pct(twapTick)

  const inRange = twapTick >= tickLower && twapTick < tickUpper

  return (
    <div className="w-40 space-y-1">
      <div className="relative h-3 rounded bg-secondary/90 overflow-hidden">
        {/* Fixed benchmark range */}
        <div
          className="absolute top-0 bottom-0 border border-dashed border-muted-foreground/50 bg-accent/30"
          style={{ left: `${benchL}%`, width: `${benchW}%` }}
          title={`Benchmark: [${benchLower}, ${benchUpper}]`}
        />
        {/* Active curator range */}
        <div
          className={`absolute top-0.5 bottom-0.5 rounded-xs ${
            inRange ? 'bg-positive' : 'bg-negative/60'
          }`}
          style={{ left: `${activeL}%`, width: `${activeW}%` }}
          title={`Active: [${tickLower}, ${tickUpper}]`}
        />
        {/* Current TWAP tick */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-foreground"
          style={{ left: `${twapPos}%` }}
          title={`TWAP tick: ${twapTick}`}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-muted-foreground">
        <span>
          [{tickLower}, {tickUpper}]
        </span>
        <span className={inRange ? 'text-positive-strong' : 'text-negative'}>
          {inRange ? 'In range' : 'Out'}
        </span>
      </div>
    </div>
  )
}
