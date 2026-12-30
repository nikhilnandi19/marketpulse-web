'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { RotateCcw, Search, Bookmark, X, Info, ArrowRight } from 'lucide-react'
import type { CompanySummary, SignalSnapshot } from '@/lib/types'
import { LIST_NAME_LOWER } from '@/lib/riskLab'
import { MAX_HOLDINGS } from '@/lib/risk/config'
import SlidingSegmented from '@/components/ui/SlidingSegmented'
import MatrixChart, { type Bubble, type ChartPoint, type YAxis } from '@/components/matrix/MatrixChart'
import CompanyPanel from '@/components/matrix/CompanyPanel'
import CompanyList from '@/components/matrix/CompanyList'
import Outcomes from '@/components/matrix/Outcomes'
import { computeHistory, cornerOf, type CornerKey } from '@/components/matrix/history'
import {
  BTN, BTN_PRIMARY, FIELD, FOCUS, GLASS, GLASS_POP, GLASS_TALL, MISS_BUCKETS, MONO, SECTOR_COLORS, SEG_WRAP, SIGNALS, UNKNOWN, sectorName,
} from '@/components/matrix/ui'

interface Props {
  companies: CompanySummary[]
  snapshots: SignalSnapshot[]
  watchedSymbols: string[]
  onToggleWatchlist: (symbol: string) => void
  onSelectCompany: (c: CompanySummary) => void
  onViewAI: (c: CompanySummary) => void
  onOpenSignals: () => void
}

const ALL = 'All'
const RISE = 'animate-[ui-rise_0.5s_cubic-bezier(0.16,1,0.3,1)_backwards] motion-reduce:animate-none'
// The values are the ones the data uses in risk_level.
const RISKS = [
  { value: ALL, label: 'Any risk' },
  { value: 'Low Risk', label: 'Low' },
  { value: 'Medium Risk', label: 'Medium' },
  { value: 'High Risk', label: 'High' },
]
type ColourBy = 'signal' | 'sector' | 'miss' | 'portfolio'

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0

export default function RiskOpportunityMatrix({ companies, snapshots, watchedSymbols, onToggleWatchlist, onSelectCompany, onViewAI, onOpenSignals }: Props) {
  const [query, setQuery]           = useState('')
  const [sector, setSector]         = useState(ALL)
  const [signal, setSignal]         = useState(ALL)
  const [missKey, setMissKey]       = useState(ALL)
  const [risk, setRisk]             = useState(ALL)
  const [minInput, setMinInput]     = useState('')
  const [maxInput, setMaxInput]     = useState('')
  const [range, setRange]           = useState({ min: '', max: '' })
  const [onlyMine, setOnlyMine]     = useState(false)
  const [view, setView]             = useState<'dots' | 'density' | 'sectors'>('dots')
  const [axis, setAxis]             = useState<'volatility' | 'margin'>('volatility')
  const [colourBy, setColourBy]     = useState<ColourBy>('signal')
  const [isolate, setIsolate]       = useState<string | null>(null)
  const [selected, setSelected]     = useState<string | null>(null)
  const [peek, setPeek]             = useState<string | null>(null)
  const [trailOn, setTrailOn]       = useState(false)
  const [selection, setSelection]   = useState<{ ids: string[]; label: string } | null>(null)
  const [listOpen, setListOpen]     = useState(false)
  const [height, setHeight]         = useState(440)
  const listRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Tall enough to read, short enough to fit on screen with its controls.
  useEffect(() => {
    const fit = () => setHeight(Math.round(Math.min(560, Math.max(380, window.innerHeight - 340))))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Below the two-column breakpoint the detail panel sits under the chart, so bring it into view.
  useEffect(() => {
    if (!selected || window.innerWidth >= 1024) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest' }))
  }, [selected])

  const history = useMemo(() => computeHistory(snapshots), [snapshots])
  const miss = useMemo(() => history?.missBySymbol ?? {}, [history])
  const bySymbol = useMemo(() => {
    const o: Record<string, CompanySummary> = {}
    companies.forEach(c => { o[c.symbol] = c })
    return o
  }, [companies])

  const sectorOptions = useMemo(() => [ALL, ...Array.from(new Set(companies.map(c => c.sector))).sort()], [companies])
  const missBucket = (symbol: string) => MISS_BUCKETS.find(b => b.test(miss[symbol]?.miss))!

  // `skip` leaves one dimension unfiltered, so its legend can still count every entry.
  const matchesFilters = (c: CompanySummary, skip?: ColourBy) =>
    (skip === 'sector' || sector === ALL || c.sector === sector) &&
    (skip === 'signal' || signal === ALL || c.final_signal === signal) &&
    (skip === 'miss' || missKey === ALL || missBucket(c.symbol).key === missKey) &&
    (skip === 'portfolio' || !onlyMine || watchedSymbols.includes(c.symbol)) &&
    (risk === ALL || c.risk_level === risk) &&
    (range.min === '' || c.forecast_30d_upside_pct >= parseFloat(range.min)) &&
    (range.max === '' || c.forecast_30d_upside_pct <= parseFloat(range.max))

  const onAxis = (c: CompanySummary) => (axis === 'volatility' ? c.annualized_volatility_pct : c.profit_margin_pct)
  const filtered = companies.filter(c => matchesFilters(c))
  const plotted = filtered.filter(c => onAxis(c) != null)
  const missing = filtered.length - plotted.length

  // ── Axis extents, from all companies so the axes stay still while filtering ──
  const xDomain = useMemo((): [number, number] => {
    if (!companies.length) return [-10, 10]
    const xs = companies.map(c => c.forecast_30d_upside_pct)
    const lo = Math.min(...xs), hi = Math.max(...xs), pad = (hi - lo) * 0.04
    return [lo - pad, hi + pad]
  }, [companies])
  const yAxis = useMemo((): YAxis => {
    const values = companies
      .map(c => (axis === 'volatility' ? c.annualized_volatility_pct : c.profit_margin_pct))
      .filter((v): v is number => v != null)
      .sort((a, b) => a - b)
    const lo = values[0] ?? 0, hi = values[values.length - 1] ?? 100
    const up = (v: number) => Math.ceil(v / 10) * 10, down = (v: number) => Math.floor(v / 10) * 10
    return axis === 'volatility'
      ? { label: 'Annualized volatility', high: 'bumpy', low: 'calm', median: quantile(values, 0.5), typical: [0, up(quantile(values, 0.99))], full: [0, up(hi)] }
      : { label: 'Profit margin', high: 'high margin', low: 'low margin', median: quantile(values, 0.5), typical: [down(quantile(values, 0.02)), up(quantile(values, 0.98))], full: [down(lo), up(hi)] }
  }, [companies, axis])

  const colourOf = (c: CompanySummary) =>
    colourBy === 'signal' ? SIGNALS.find(s => s.key === c.final_signal)?.color ?? '#c2c6d6'
    : colourBy === 'sector' ? SECTOR_COLORS[c.sector] ?? '#6b7080'
    : colourBy === 'miss' ? missBucket(c.symbol).color
    : watchedSymbols.includes(c.symbol) ? '#adc6ff' : '#5d6272'
  const keyOf = (c: CompanySummary) =>
    colourBy === 'signal' ? c.final_signal : colourBy === 'sector' ? c.sector : colourBy === 'miss' ? missBucket(c.symbol).key : watchedSymbols.includes(c.symbol) ? 'mine' : 'other'

  const points: ChartPoint[] = plotted.map(c => ({
    id: c.symbol, name: c.company_name, x: c.forecast_30d_upside_pct, y: onAxis(c)!, color: colourOf(c),
    saved: watchedSymbols.includes(c.symbol), dim: isolate != null && keyOf(c) !== isolate, miss: miss[c.symbol]?.miss,
  }))

  const bubbles: Bubble[] = []
  sectorOptions.filter(s => s !== ALL && s !== UNKNOWN).forEach(s => {
    const group = plotted.filter(c => c.sector === s)
    if (!group.length) return
    const mean = (f: (c: CompanySummary) => number) => group.reduce((sum, c) => sum + f(c), 0) / group.length
    bubbles.push({ name: s, label: s, x: mean(c => c.forecast_30d_upside_pct), y: mean(c => onAxis(c)!), n: group.length, color: SECTOR_COLORS[s] ?? '#6b7080' })
  })

  // ── Legend for the current colouring; selecting an entry filters to it ──
  const legend = (() => {
    const pool = companies.filter(c => matchesFilters(c, colourBy) && onAxis(c) != null)
    const count = (test: (c: CompanySummary) => boolean) => pool.filter(test).length
    if (colourBy === 'signal') return SIGNALS.map(s => ({ key: s.key, label: s.label, color: s.color, n: count(c => c.final_signal === s.key), on: signal === s.key, pick: () => setSignal(signal === s.key ? ALL : s.key) }))
    if (colourBy === 'sector') return sectorOptions.filter(s => s !== ALL).map(s => ({ key: s, label: sectorName(s), color: SECTOR_COLORS[s] ?? '#6b7080', n: count(c => c.sector === s), on: sector === s, pick: () => setSector(sector === s ? ALL : s) }))
    if (colourBy === 'miss') return MISS_BUCKETS.map(b => ({ key: b.key, label: b.label, color: b.color, n: count(c => missBucket(c.symbol).key === b.key), on: missKey === b.key, pick: () => setMissKey(missKey === b.key ? ALL : b.key) }))
    return [
      { key: 'mine', label: `In your ${LIST_NAME_LOWER}`, color: '#adc6ff', n: count(c => watchedSymbols.includes(c.symbol)), on: onlyMine, pick: () => setOnlyMine(!onlyMine) },
      { key: 'other', label: 'Everything else', color: '#5d6272', n: count(c => !watchedSymbols.includes(c.symbol)), on: false, pick: () => setOnlyMine(false) },
    ]
  })()

  const chips: { label: string; clear: () => void }[] = []
  if (signal !== ALL) chips.push({ label: SIGNALS.find(s => s.key === signal)?.label ?? signal, clear: () => setSignal(ALL) })
  if (sector !== ALL) chips.push({ label: sectorName(sector), clear: () => setSector(ALL) })
  if (missKey !== ALL) chips.push({ label: MISS_BUCKETS.find(b => b.key === missKey)!.label, clear: () => setMissKey(ALL) })
  if (onlyMine) chips.push({ label: `Only your ${LIST_NAME_LOWER}`, clear: () => setOnlyMine(false) })
  if (range.min !== '' || range.max !== '') {
    chips.push({ label: `Forecast ${range.min || 'any'} to ${range.max || 'any'}%`, clear: () => { setRange({ min: '', max: '' }); setMinInput(''); setMaxInput('') } })
  }

  const hasFilters = chips.length > 0 || risk !== ALL || query !== ''
  const reset = () => {
    setQuery(''); setSector(ALL); setSignal(ALL); setMissKey(ALL); setRisk(ALL); setOnlyMine(false)
    setMinInput(''); setMaxInput(''); setRange({ min: '', max: '' }); setSelection(null); setSelected(null); setIsolate(null)
  }
  const applyRange = () => setRange({ min: minInput, max: maxInput })

  const matches = (() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return filtered
      .filter(c => c.symbol.toLowerCase().startsWith(q) || c.company_name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.symbol.toLowerCase().startsWith(q)) - Number(a.symbol.toLowerCase().startsWith(q)) || a.symbol.localeCompare(b.symbol))
      .slice(0, 6)
  })()

  const pick = (symbol: string | null) => {
    setSelected(symbol)
    setPeek(null)
    if (symbol) { setQuery(''); if (view !== 'dots') setView('dots') }
  }
  const showSelection = (ids: string[], label: string) => {
    if (!ids.length) { setSelection(null); return }
    setSelection({ ids, label })
    setListOpen(true)
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }))
  }

  // Today's companies per corner, always by volatility to match the past results.
  const medianVol = useMemo(() => quantile(companies.map(c => c.annualized_volatility_pct).sort((a, b) => a - b), 0.5), [companies])
  const todayCorner = (k: CornerKey) => filtered.filter(c => cornerOf(c.forecast_30d_upside_pct, c.annualized_volatility_pct, medianVol) === k)
  const todayCount = { upHigh: todayCorner('upHigh').length, upLow: todayCorner('upLow').length, downHigh: todayCorner('downHigh').length, downLow: todayCorner('downLow').length }

  const listed = selection ? selection.ids.map(id => bySymbol[id]).filter(Boolean) : filtered
  const boxed: Record<string, boolean> = {}
  selection?.ids.forEach(id => { boxed[id] = true })
  const company = selected ? bySymbol[selected] : undefined
  const listFull = watchedSymbols.length >= MAX_HOLDINGS

  const dataDate = useMemo(() => {
    const dates = companies.map(c => c.latest_date).filter(Boolean)
    if (!dates.length) return null
    const [y, m, d] = dates.reduce((a, b) => (a > b ? a : b)).split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }, [companies])

  // The warning is worded from the numbers, so it changes if the record does.
  const lead = history ? history.roseAfterUp - history.roseAfterDown : 0
  const verdict = lead <= 1 ? 'Past forecasts have not picked which companies would rise.'
    : lead < 5 ? 'Past forecasts have done only slightly better than chance.'
    : 'Past forecasts have leaned the right way.'

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif' }} className="flex flex-col gap-3 text-[#e2e2e2]">

      {/* ── Header and reading guide ─────────────────────────────────────── */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-[1_1_320px]">
          <p className={`${RISE} text-sm text-[#8c909f]`}>Forecast against risk</p>
          <h1 className={`${RISE} mt-2 text-[clamp(2.25rem,4.5vw,3.25rem)] font-semibold leading-[1.05] tracking-[-0.04em] [animation-delay:60ms]`}>
            Risk{' '}
            <span className="bg-[linear-gradient(135deg,#d0bcff_0%,#4edea3_100%)] bg-clip-text pb-1 text-transparent">Matrix</span>
          </h1>
        </div>
        <ol aria-label="How to read this chart" className={`${RISE} m-0 flex max-w-[460px] list-none flex-col gap-1 p-0 text-[13px] leading-relaxed text-[#c2c6d6] [animation-delay:120ms]`}>
          {['Further right: the model forecasts a bigger rise.', `Higher up: ${axis === 'volatility' ? 'the price has swung more.' : 'more of each sale is kept as profit.'}`, 'Select a dot to see how much to trust it.'].map((t, i) => (
            <li key={i} className="flex gap-2.5">
              <span aria-hidden className={`${MONO} grid size-5 shrink-0 place-items-center rounded-lg bg-white/[0.08] text-[11px]`}>{i + 1}</span>{t}
            </li>
          ))}
        </ol>
      </header>

      {/* ── Track record ─────────────────────────────────────────────────── */}
      {history && (
        <div role="note" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-2">
          <Info size={18} aria-hidden className="shrink-0 text-[#F59E0B]" />
          <p className="min-w-0 flex-[1_1_360px] text-[14px] leading-relaxed text-[#e2e2e2]">
            <strong className="font-semibold">{verdict}</strong>{' '}
            <span className="text-[#c2c6d6]">
              A rising forecast was followed by a rise {history.roseAfterUp.toFixed(0)}% of the time, a falling one {history.roseAfterDown.toFixed(0)}%. The usual miss was {history.meanMiss.toFixed(1)} points over 30 trading days.
            </span>
          </p>
          <button type="button" onClick={onOpenSignals} className={BTN}>Signal Performance<ArrowRight size={14} aria-hidden /></button>
        </div>
      )}

      {/* ── Filter bar ───────────────────────────────────────────────────── */}
      <section aria-label="Filters" className="relative z-30 flex flex-wrap items-center gap-2 p-3" style={GLASS}>
        <div className="relative min-w-0 flex-[1_1_150px]">
          <label className="block">
            <span className="sr-only">Find a company</span>
            <Search size={15} strokeWidth={1.5} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8c909f]" />
            <input type="text" value={query} placeholder="Find a company" onChange={e => setQuery(e.target.value)} className={`${FIELD} w-full !pl-9`} />
          </label>
          {query.trim() !== '' && (
            <ul className="ui-pop absolute inset-x-0 top-full z-40 m-0 mt-1 flex list-none flex-col gap-0.5 p-1.5" style={GLASS_POP}>
              {matches.map(c => (
                <li key={c.symbol}>
                  <button type="button" onClick={() => pick(c.symbol)} onFocus={() => setPeek(c.symbol)} onMouseEnter={() => setPeek(c.symbol)}
                    className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left [@media(hover:hover)]:hover:bg-white/[0.08] [@media(pointer:coarse)]:min-h-11 ${FOCUS}`}>
                    <span className={`${MONO} text-[13px] font-bold`}>{c.symbol}</span>
                    <span className="truncate text-[13px] text-[#8c909f]">{c.company_name}</span>
                  </button>
                </li>
              ))}
              {!matches.length && <li className="px-2.5 py-1.5 text-[13px] text-[#8c909f]">No match in the current filters.</li>}
            </ul>
          )}
        </div>
        <label className="min-w-0">
          <span className="sr-only">Sector</span>
          <select value={sector} onChange={e => setSector(e.target.value)} className={`${FIELD} w-[140px] max-w-full`}>
            {sectorOptions.map(o => <option key={o} value={o} className="bg-[#1e2020]">{o === ALL ? 'All sectors' : sectorName(o)}</option>)}
          </select>
        </label>
        <div className={SEG_WRAP}>
          <SlidingSegmented ariaLabel="Risk level" value={risk} onChange={setRisk} options={RISKS} fontSize={12} padX={8} minHeight={32} />
        </div>
        <fieldset className="m-0 flex min-w-0 items-center gap-2 border-0 p-0">
          <legend className="sr-only">Forecast range in percent</legend>
          {([['Minimum', 'Min %', minInput, setMinInput], ['Maximum', 'Max %', maxInput, setMaxInput]] as const).map(([name, ph, val, set]) => (
            <input key={name} type="number" inputMode="decimal" aria-label={`${name} forecast percent`} placeholder={ph} value={val}
              onChange={e => set(e.target.value)} onKeyDown={e => e.key === 'Enter' && applyRange()}
              className={`${FIELD} ${MONO} w-[68px] !px-1 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`} />
          ))}
          <button type="button" onClick={applyRange} className={BTN}>Apply</button>
        </fieldset>
        <button type="button" aria-pressed={onlyMine} onClick={() => setOnlyMine(!onlyMine)} disabled={!watchedSymbols.length && !onlyMine}
          title={watchedSymbols.length ? undefined : `Save stocks to your ${LIST_NAME_LOWER} first`}
          className={`${BTN} ${onlyMine ? '!bg-[#adc6ff]/20 !text-[#adc6ff]' : ''}`}>
          <Bookmark size={14} aria-hidden fill={onlyMine ? 'currentColor' : 'none'} />Mine ({watchedSymbols.length})
        </button>
        <button type="button" onClick={reset} disabled={!hasFilters && !selection} aria-label="Reset filters" title="Reset filters" className={`${BTN} !px-2.5`}><RotateCcw size={14} aria-hidden /></button>
      </section>

      {/* ── Chart and company detail ─────────────────────────────────────── */}
      <div className={company ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]' : ''}>
        <section aria-labelledby="rm-chart" className="min-w-0 p-3 sm:p-4" style={GLASS_TALL}>
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <h2 id="rm-chart" className="text-[17px] font-semibold">
              {plotted.length} {plotted.length === 1 ? 'company' : 'companies'}
              {dataDate && <span className="ml-2 text-[13px] font-normal text-[#8c909f]">prices to {dataDate}</span>}
            </h2>
            <div className="flex max-w-full flex-wrap items-center gap-2">
              <div className={SEG_WRAP}>
                <SlidingSegmented ariaLabel="Show as" value={view} onChange={v => { setView(v); setIsolate(null) }} fontSize={12} padX={10} minHeight={28}
                  options={[{ value: 'dots', label: 'Companies' }, { value: 'density', label: 'Density' }, { value: 'sectors', label: 'Sectors' }]} />
              </div>
              <div className={SEG_WRAP}>
                <SlidingSegmented ariaLabel="Vertical axis" value={axis} onChange={setAxis} fontSize={12} padX={10} minHeight={28}
                  options={[{ value: 'volatility', label: 'Volatility' }, { value: 'margin', label: 'Profit margin' }]} />
              </div>
            </div>
          </div>

          {view === 'dots' && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/[0.08] pt-2">
              <div className="flex max-w-full items-center gap-2">
                <span className="shrink-0 text-[13px] text-[#8c909f]">Colour by</span>
                <div className={SEG_WRAP}>
                  <SlidingSegmented ariaLabel="Colour by" value={colourBy} onChange={v => { setColourBy(v); setIsolate(null) }} fontSize={12} padX={10} minHeight={28}
                    options={[{ value: 'signal', label: 'Signal' }, { value: 'sector', label: 'Sector' }, { value: 'miss', label: 'Past miss' }, { value: 'portfolio', label: 'Portfolio' }]} />
                </div>
              </div>
              <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {legend.map(l => (
                  <li key={l.key}>
                    <button type="button" aria-pressed={l.on} onClick={() => { setIsolate(null); l.pick() }}
                      onPointerEnter={e => { if (e.pointerType === 'mouse') setIsolate(l.key) }} onPointerLeave={() => setIsolate(null)}
                      className={`ui-press flex min-h-8 items-center gap-2 rounded-lg px-2.5 text-[12px] ring-1 ring-inset [@media(pointer:coarse)]:min-h-11 ${l.on ? 'bg-white/[0.12] ring-white/30' : 'ring-white/10'} ${FOCUS}`}>
                      <span aria-hidden className="size-2.5 rounded-full" style={{ background: l.color }} />
                      <span className="text-[#c2c6d6]">{l.label}</span>
                      <span className={`${MONO} tabular-nums text-[#c2c6d6]`}>{l.n}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {chips.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-[#8c909f]">Showing only</span>
              {chips.map(chip => (
                <button key={chip.label} type="button" onClick={chip.clear} aria-label={`Remove filter ${chip.label}`}
                  className={`ui-fade ui-press flex min-h-8 items-center gap-1.5 rounded-lg bg-[#adc6ff]/15 px-2.5 text-[12px] text-[#adc6ff] [@media(pointer:coarse)]:min-h-11 ${FOCUS}`}>
                  {chip.label}<X size={12} aria-hidden />
                </button>
              ))}
            </div>
          )}

          <div className="relative mt-2">
            <MatrixChart
              view={view} points={points} bubbles={bubbles} xDomain={xDomain} y={yAxis} height={height}
              selectedId={selected} peekId={peek} boxed={boxed}
              trail={trailOn && selected && axis === 'volatility' ? history?.trailBySymbol[selected] ?? null : null}
              onPick={pick}
              onBox={ids => showSelection(ids, 'Selected on the chart')}
              onSector={name => { setSector(name); setView('dots') }}
            />
            {!filtered.length && companies.length > 0 && (
              <div className="ui-fade absolute inset-0 grid place-items-center p-6 text-center">
                <div>
                  <p className="text-[16px] font-medium">No companies match these filters.</p>
                  <button type="button" onClick={reset} className={`${BTN_PRIMARY} mt-4`}>Reset filters</button>
                </div>
              </div>
            )}
          </div>
          {missing > 0 && <p className="mt-1 text-[12px] text-[#8c909f]">{missing} {missing === 1 ? 'company has' : 'companies have'} no profit margin in the data and {missing === 1 ? 'is' : 'are'} not plotted.</p>}
        </section>

        {company && (
          <div ref={panelRef} className="min-w-0"><CompanyPanel
            company={company} miss={miss[company.symbol]} peers={companies.filter(c => c.sector === company.sector)}
            saved={watchedSymbols.includes(company.symbol)} listFull={listFull}
            trailOn={trailOn} hasTrail={axis === 'volatility' && (history?.trailBySymbol[company.symbol]?.length ?? 0) > 1} onTrail={setTrailOn}
            onClose={() => setSelected(null)} onToggleSaved={() => onToggleWatchlist(company.symbol)}
            onForecast={() => onSelectCompany(company)} onAI={() => onViewAI(company)}
          /></div>
        )}
      </div>

      <div ref={listRef}>
        <CompanyList
          companies={listed} selectionLabel={selection?.label ?? null} miss={miss} saved={watchedSymbols}
          open={listOpen} onOpen={setListOpen} onClear={() => setSelection(null)}
          onPick={symbol => pick(symbol)} onToggleSaved={onToggleWatchlist}
        />
      </div>

      {history && (
        <Outcomes history={history} todayCount={todayCount}
          onShow={k => showSelection(todayCorner(k).map(c => c.symbol), 'In that corner today')} />
      )}

      <p className="mb-12 text-[12px] leading-relaxed text-[#8c909f]">
        Forecasts and signals are model outputs for education. They are not advice. Past results overlap in time and come from one market period.
      </p>
    </div>
  )
}
