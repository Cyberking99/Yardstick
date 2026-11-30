/**
 * Strict number formatting utilities for Yardstick.
 * Never outputs NaN, Infinity, scientific notation, or signed zero (-0.00).
 */

export function shortAddress(addr: string | undefined | null): string {
  if (!addr || addr.length < 10) return '--'
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

export function cleanZero(n: number): number {
  return Object.is(n, -0) || Math.abs(n) < 1e-12 ? 0 : n
}

export function formatRatio(value: number | null | undefined, decimals = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  const v = cleanZero(value)
  if (v === 0) return '0x'
  if (Math.abs(v) < 0.0001) return '<0.0001x'
  return `${v.toFixed(decimals)}x`
}

export function formatAlphaDelta(alpha: number | null | undefined): {
  text: string
  positive: boolean
  neutral: boolean
} {
  if (alpha === null || alpha === undefined || !Number.isFinite(alpha)) {
    return { text: '--', positive: false, neutral: true }
  }
  const pct = cleanZero((alpha - 1) * 100)
  if (Math.abs(pct) < 0.005) {
    return { text: '0.00%', positive: false, neutral: true }
  }
  const sign = pct > 0 ? '+' : ''
  return {
    text: `${sign}${pct.toFixed(2)}%`,
    positive: pct > 0,
    neutral: false,
  }
}

export function formatPercent(pct: number | null | undefined, decimals = 2): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '--'
  const v = cleanZero(pct)
  if (v === 0) return `0.${'0'.repeat(decimals)}%`
  if (Math.abs(v) < 0.01) return '<0.01%'
  return `${v.toFixed(decimals)}%`
}

export function formatTokenAmount(
  value: number | null | undefined,
  compact = true,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  const v = cleanZero(value)
  if (v === 0) return '0'
  const abs = Math.abs(v)
  const sign = v < 0 ? '-' : ''

  if (abs < 0.0001) return `${sign}<0.0001`

  if (compact) {
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`
    if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`
    if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(2)}K`
  }

  const decimals = abs >= 100 ? 2 : abs >= 1 ? 3 : 4
  return `${sign}${abs.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  })}`
}

export function tickToPrice(tick: number): number {
  return Math.pow(1.0001, tick)
}

export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '--'
  const v = cleanZero(price)
  if (v === 0) return '0'
  if (v >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (v >= 1) return v.toFixed(4)
  return v.toFixed(6)
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Ready'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

export function wadToNumber(wad: bigint): number {
  return Number(wad) / 1e18
}
