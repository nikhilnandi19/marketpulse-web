import type { SignalSnapshot } from '@/lib/types'

/**
 * What past forecasts were worth, worked out from the daily signal snapshots.
 * A snapshot is "finished" once the price 30 trading days later is known.
 * Windows overlap, so the counts are not independent observations.
 */
export type CornerKey = 'upHigh' | 'upLow' | 'downHigh' | 'downLow'

export interface CornerStat { n: number; rose: number; median: number; p10: number; p90: number }
export interface TrailPoint { date: string; forecast: number; volatility: number }

export interface History {
  finished: number
  firstDate: string
  lastDate: string
  /** Share (0 to 100) of rising and falling forecasts that were followed by a rise. */
  roseAfterUp: number
  roseAfterDown: number
  /** Average gap, in percentage points, between a forecast and what happened. */
  meanMiss: number
  missBySymbol: Record<string, { miss: number; n: number }>
  corners: Record<CornerKey, CornerStat>
  trailBySymbol: Record<string, TrailPoint[]>
}

const median = (sorted: number[]) => sorted[Math.floor(sorted.length / 2)] ?? 0
const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0

export const cornerOf = (forecast: number, volatility: number, medianVol: number): CornerKey =>
  forecast >= 0 ? (volatility >= medianVol ? 'upHigh' : 'upLow') : (volatility >= medianVol ? 'downHigh' : 'downLow')

export function computeHistory(snapshots: SignalSnapshot[]): History | null {
  // Median volatility on each snapshot date, so a corner means what it meant at the time.
  const volsByDate: Record<string, number[]> = {}
  snapshots.forEach(s => {
    if (s.annualized_volatility_pct != null) (volsByDate[s.snapshot_date] ??= []).push(s.annualized_volatility_pct)
  })
  const medianByDate: Record<string, number> = {}
  Object.keys(volsByDate).forEach(d => { medianByDate[d] = median(volsByDate[d].sort((a, b) => a - b)) })

  const returns: Record<CornerKey, number[]> = { upHigh: [], upLow: [], downHigh: [], downLow: [] }
  const sums: Record<string, { total: number; n: number }> = {}
  const trailBySymbol: Record<string, TrailPoint[]> = {}
  let finished = 0, upN = 0, upRose = 0, downN = 0, downRose = 0, missTotal = 0
  let firstDate = '', lastDate = ''

  snapshots.forEach(s => {
    const f = s.forecast_30d_upside_pct, v = s.annualized_volatility_pct, r = s.return_30d_pct
    if (f == null) return
    if (v != null) (trailBySymbol[s.symbol] ??= []).push({ date: s.snapshot_date, forecast: f, volatility: v })
    if (r == null) return

    finished += 1
    if (!firstDate || s.snapshot_date < firstDate) firstDate = s.snapshot_date
    if (s.snapshot_date > lastDate) lastDate = s.snapshot_date
    if (f >= 0) { upN += 1; if (r > 0) upRose += 1 } else { downN += 1; if (r > 0) downRose += 1 }
    const miss = Math.abs(f - r)
    missTotal += miss
    const sum = (sums[s.symbol] ??= { total: 0, n: 0 })
    sum.total += miss
    sum.n += 1
    if (v != null) returns[cornerOf(f, v, medianByDate[s.snapshot_date])].push(r)
  })

  if (!finished) return null

  const stat = (values: number[]): CornerStat => {
    const sorted = values.sort((a, b) => a - b)
    return {
      n: sorted.length,
      rose: sorted.length ? (sorted.filter(x => x > 0).length / sorted.length) * 100 : 0,
      median: median(sorted),
      p10: at(sorted, 0.1),
      p90: at(sorted, 0.9),
    }
  }
  const missBySymbol: History['missBySymbol'] = {}
  Object.keys(sums).forEach(k => { missBySymbol[k] = { miss: sums[k].total / sums[k].n, n: sums[k].n } })
  Object.keys(trailBySymbol).forEach(k => trailBySymbol[k].sort((a, b) => a.date.localeCompare(b.date)))

  return {
    finished, firstDate, lastDate,
    roseAfterUp: upN ? (upRose / upN) * 100 : 0,
    roseAfterDown: downN ? (downRose / downN) * 100 : 0,
    meanMiss: missTotal / finished,
    missBySymbol,
    corners: { upHigh: stat(returns.upHigh), upLow: stat(returns.upLow), downHigh: stat(returns.downHigh), downLow: stat(returns.downLow) },
    trailBySymbol,
  }
}
