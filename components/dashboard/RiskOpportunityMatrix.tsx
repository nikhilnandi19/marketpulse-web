'use client'

import { useState, useMemo, useRef, useEffect, type CSSProperties } from 'react'
import { RotateCcw, ZoomIn, ZoomOut, RefreshCw, Search } from 'lucide-react'
import type { CompanySummary } from '@/lib/types'
import SlidingSegmented from '@/components/ui/SlidingSegmented'

interface Props {
  companies: CompanySummary[]
  onSelectCompany: (c: CompanySummary) => void
}

const ALL = 'All'
const UNKNOWN = 'Unknown'
const sectorName = (s: string) => (s === UNKNOWN ? 'Sector not in data' : s)

// Real signal names, in the colours every other tab uses.
const SIGNALS = [
  { key: 'Potential Opportunity',                 label: 'Potential opportunity', color: '#4edea3' },
  { key: 'Stable Watchlist',                      label: 'Stable watchlist',      color: '#adc6ff' },
  { key: 'Needs Further Review',                  label: 'Needs review',          color: '#d0bcff' },
  { key: 'High Volatility Speculative',           label: 'High volatility',       color: '#F59E0B' },
  { key: 'Weak Fundamentals / Negative Forecast', label: 'Weak or negative',      color: '#F87171' },
]
const signalColor = (k: string) => SIGNALS.find(s => s.key === k)?.color ?? '#c2c6d6'

// The values are the ones the data uses in risk_level.
const RISKS = [
  { value: ALL, label: 'All' },
  { value: 'Low Risk', label: 'Low' },
  { value: 'Medium Risk', label: 'Medium' },
  { value: 'High Risk', label: 'High' },
]

const GLASS: CSSProperties = {
  background: 'var(--glass-bg, rgba(255,255,255,0.04))',
  backdropFilter: 'var(--glass-blur, blur(24px))', WebkitBackdropFilter: 'var(--glass-blur, blur(24px))',
  border: '1px solid rgba(255,255,255,0.08)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 22px 44px -28px rgba(4,8,9,0.95)',
  borderRadius: 20,
}
// The chart panel is tall, so it skips the blur (large blur layers painted dark patches in testing).
const GLASS_TALL: CSSProperties = { ...GLASS, backdropFilter: 'none', WebkitBackdropFilter: 'none' }
const GLASS_POP: CSSProperties = {
  background: 'var(--glass-pop-bg, rgba(30,32,32,0.92))',
  backdropFilter: 'var(--glass-blur, blur(24px))', WebkitBackdropFilter: 'var(--glass-blur, blur(24px))',
  border: '1px solid rgba(255,255,255,0.08)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 16px 40px rgba(0,0,0,0.5)',
  borderRadius: 12,
}

const RISE = 'animate-[ui-rise_0.5s_cubic-bezier(0.16,1,0.3,1)_backwards] motion-reduce:animate-none'
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#adc6ff]'
const MONO = "[font-family:'JetBrains_Mono',monospace]"
const FIELD = `min-h-10 w-full rounded-xl bg-white/[0.04] px-3 text-[14px] text-[#e2e2e2] ring-1 ring-inset ring-white/10 placeholder:text-[#8c909f] [@media(pointer:coarse)]:min-h-11 ${FOCUS}`
const ICON_BTN = `ui-press grid size-9 place-items-center rounded-xl text-[#c2c6d6] ring-1 ring-inset ring-white/10 [@media(hover:hover)]:hover:bg-white/[0.08] disabled:opacity-35 [@media(pointer:coarse)]:size-11 ${FOCUS}`
const LABEL = 'mb-1.5 block text-[13px] text-[#8c909f]'
// Taller toggle buttons on touch screens
const TOUCH_SEG = '[@media(pointer:coarse)]:[&_button]:!min-h-11'

const PAD = { top: 16, right: 16, bottom: 30, left: 46 }
const MAX_ZOOM = 8
const HOME = { scale: 1, cx: null as number | null, cy: null as number | null }

const signed = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function niceStep(range: number) {
  const raw = range / 8
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  return ([1, 2, 5, 10].find(m => m * pow >= raw) ?? 10) * pow
}
function ticks(lo: number, hi: number) {
  const step = niceStep(hi - lo)
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100)
  return out
}

export default function RiskOpportunityMatrix({ companies, onSelectCompany }: Props) {
  const [query, setQuery]               = useState('')
  const [filterSector, setFilterSector] = useState(ALL)
  const [filterSignal, setFilterSignal] = useState(ALL)
  const [filterRisk, setFilterRisk]     = useState(ALL)
  const [minInput, setMinInput]         = useState('')
  const [maxInput, setMaxInput]         = useState('')
  const [range, setRange]               = useState({ min: '', max: '' })
  const [fit, setFit]                   = useState<'typical' | 'all'>('typical')
  const [view, setView]                 = useState(HOME)
  const [active, setActive]             = useState<string | null>(null)
  const [size, setSize]                 = useState({ w: 640, h: 520 })

  const wrapRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null)
  const justDragged = useRef(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width
      setSize({ w, h: w < 560 ? 420 : 520 })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const sectorOptions = useMemo(() => [ALL, ...Array.from(new Set(companies.map(c => c.sector))).sort()], [companies])

  // Everything except the signal filter, so the legend can show a count for every signal.
  const beforeSignal = useMemo(() => companies.filter(c => {
    if (filterSector !== ALL && c.sector !== filterSector) return false
    if (filterRisk !== ALL && c.risk_level !== filterRisk) return false
    if (range.min !== '' && c.forecast_30d_upside_pct < parseFloat(range.min)) return false
    if (range.max !== '' && c.forecast_30d_upside_pct > parseFloat(range.max)) return false
    return true
  }), [companies, filterSector, filterRisk, range])
  const filtered = useMemo(
    () => (filterSignal === ALL ? beforeSignal : beforeSignal.filter(c => c.final_signal === filterSignal)),
    [beforeSignal, filterSignal],
  )

  const hasFilters = query !== '' || filterSector !== ALL || filterSignal !== ALL || filterRisk !== ALL || range.min !== '' || range.max !== ''
  const applyRange = () => setRange({ min: minInput, max: maxInput })
  const resetFilters = () => {
    setQuery(''); setFilterSector(ALL); setFilterSignal(ALL); setFilterRisk(ALL)
    setMinInput(''); setMaxInput(''); setRange({ min: '', max: '' }); setView(HOME); setActive(null)
  }

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return filtered
      .filter(c => c.symbol.toLowerCase().startsWith(q) || c.company_name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.symbol.toLowerCase().startsWith(q)) - Number(a.symbol.toLowerCase().startsWith(q)) || a.symbol.localeCompare(b.symbol))
      .slice(0, 5)
  }, [query, filtered])

  // ── Data extents, from all companies so the axes stay still while filtering ──
  const stats = useMemo(() => {
    if (!companies.length) return { x0: -10, x1: 10, maxY: 100, capY: 100, median: 30 }
    const xs = companies.map(c => c.forecast_30d_upside_pct)
    const ys = companies.map(c => c.annualized_volatility_pct).sort((a, b) => a - b)
    const pad = (Math.max(...xs) - Math.min(...xs)) * 0.04
    const maxY = Math.ceil(ys[ys.length - 1] / 10) * 10
    return {
      x0: Math.min(...xs) - pad,
      x1: Math.max(...xs) + pad,
      maxY,
      capY: Math.min(maxY, Math.ceil(ys[Math.floor(ys.length * 0.99)] / 10) * 10),
      median: ys[Math.floor(ys.length / 2)],
    }
  }, [companies])

  const top = fit === 'typical' ? stats.capY : stats.maxY
  const xSpan = (stats.x1 - stats.x0) / view.scale
  const ySpan = top / view.scale
  const cx = clamp(view.cx ?? (stats.x0 + stats.x1) / 2, stats.x0 + xSpan / 2, stats.x1 - xSpan / 2)
  const cy = clamp(view.cy ?? top / 2, ySpan / 2, top - ySpan / 2)
  const xLo = cx - xSpan / 2, yLo = cy - ySpan / 2

  const plotW = Math.max(1, size.w - PAD.left - PAD.right)
  const plotH = Math.max(1, size.h - PAD.top - PAD.bottom)
  const sx = (v: number) => PAD.left + ((v - xLo) / xSpan) * plotW
  const sy = (v: number) => PAD.top + (1 - (v - yLo) / ySpan) * plotH

  const zoom = (factor: number) => setView(v => {
    const scale = clamp(v.scale * factor, 1, MAX_ZOOM)
    return scale === 1 ? HOME : { scale, cx, cy }
  })
  const panBy = (dx: number, dy: number) => setView(v => ({ ...v, cx: cx + dx * xSpan, cy: cy + dy * ySpan }))

  // Companies above the typical range are drawn on the top edge as rings.
  const pinned = fit === 'typical' ? filtered.filter(c => c.annualized_volatility_pct > stats.capY).length : 0

  const quadrants = useMemo(() => {
    const q = { nh: 0, ph: 0, nl: 0, pl: 0 }
    filtered.forEach(c => {
      const key = `${c.forecast_30d_upside_pct >= 0 ? 'p' : 'n'}${c.annualized_volatility_pct >= stats.median ? 'h' : 'l'}` as keyof typeof q
      q[key] += 1
    })
    return q
  }, [filtered, stats.median])

  const dataDate = useMemo(() => {
    const dates = companies.map(c => c.latest_date).filter(Boolean)
    if (!dates.length) return null
    const [y, m, d] = dates.reduce((a, b) => (a > b ? a : b)).split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  }, [companies])

  const point = (c: CompanySummary) => ({
    x: sx(c.forecast_30d_upside_pct),
    y: sy(fit === 'typical' ? Math.min(c.annualized_volatility_pct, stats.capY) : c.annualized_volatility_pct),
  })

  const activeCompany = active ? filtered.find(c => c.symbol === active) : undefined
  const activeAt = activeCompany ? point(activeCompany) : null
  const showTip = activeCompany && activeAt
    && activeAt.x >= PAD.left && activeAt.x <= PAD.left + plotW && activeAt.y >= PAD.top - 1 && activeAt.y <= PAD.top + plotH

  const short = size.w < 640
  const corner = (up: boolean, high: boolean, n: number) => short
    ? `${up ? 'Up' : 'Down'}, ${high ? 'volatile' : 'calm'} · ${n}`
    : `${up ? 'Positive' : 'Negative'} forecast, ${high ? 'high' : 'low'} volatility · ${n}`
  const halo: CSSProperties = { paintOrder: 'stroke', stroke: '#121414', strokeWidth: 4, strokeLinejoin: 'round' }

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif' }} className="text-[#e2e2e2]">

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <header className="mb-8 flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 flex-[1_1_360px]">
          <p className={`${RISE} text-sm text-[#8c909f]`}>Forecast against risk</p>
          <h1 className={`${RISE} mt-4 text-[clamp(2.75rem,7vw,5rem)] font-semibold leading-[1.02] tracking-[-0.045em] [animation-delay:60ms] [text-wrap:balance]`}>
            Risk{' '}
            <span className="bg-[linear-gradient(135deg,#d0bcff_0%,#4edea3_100%)] bg-clip-text pb-1 text-transparent">Matrix</span>
          </h1>
          <p className={`${RISE} mt-5 max-w-[52ch] text-lg leading-relaxed text-[#8c909f] [animation-delay:120ms] [text-wrap:pretty]`}>
            Each point is one company. Its 30-day forecast runs left to right, its annualized volatility bottom to top, and its colour is its final signal.
          </p>
        </div>
        <aside aria-label="Coverage" className={`${RISE} w-[320px] max-w-full p-6 [animation-delay:200ms] lg:mt-8`} style={GLASS}>
          <div className="text-[15px] font-medium text-[#c2c6d6]">Companies plotted</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="bg-[linear-gradient(135deg,#d0bcff_0%,#4edea3_100%)] bg-clip-text text-[48px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-transparent">{filtered.length}</span>
            <span className="text-[16px] text-[#8c909f]">of {companies.length}</span>
          </div>
          {dataDate && <p className="mt-4 border-t border-white/[0.08] pt-3 text-[14px] text-[#8c909f]">Closing prices as of {dataDate}.</p>}
        </aside>
      </header>

      <div className="flex flex-col items-stretch gap-5 lg:flex-row lg:items-start">

        {/* ── Sidebar ────────────────────────────────────────────────────── */}
        <div className="flex w-full shrink-0 flex-col gap-4 lg:w-[268px]">
          <section aria-labelledby="rm-filters" className="p-5" style={GLASS}>
            <h2 id="rm-filters" className="text-[17px] font-semibold">Filters</h2>
            <div className="mt-4 flex flex-col gap-4">
              <div>
                <label className="block">
                  <span className={LABEL}>Find a company</span>
                  <span className="relative block">
                    <Search size={15} strokeWidth={1.5} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8c909f]" />
                    <input type="text" value={query} placeholder="Ticker or name" onChange={e => { setQuery(e.target.value); setActive(null) }} className={`${FIELD} pl-9`} />
                  </span>
                </label>
                {query.trim() !== '' && (
                  <ul className="ui-fade mt-2 flex flex-col gap-1">
                    {matches.map(c => (
                      <li key={c.symbol}>
                        <button type="button" onClick={() => onSelectCompany(c)} onFocus={() => setActive(c.symbol)} onMouseEnter={() => setActive(c.symbol)}
                          aria-label={`Open forecast for ${c.symbol}, ${c.company_name}`}
                          className={`ui-press flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left [@media(hover:hover)]:hover:bg-white/[0.07] [@media(pointer:coarse)]:min-h-11 ${FOCUS}`}>
                          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: signalColor(c.final_signal) }} />
                          <span className={`${MONO} text-[13px] font-bold`}>{c.symbol}</span>
                          <span className="truncate text-[13px] text-[#8c909f]">{c.company_name}</span>
                        </button>
                      </li>
                    ))}
                    {!matches.length && <li className="px-2.5 py-1.5 text-[13px] text-[#8c909f]">No match in the current filters.</li>}
                  </ul>
                )}
              </div>

              <label className="block">
                <span className={LABEL}>Sector</span>
                <select value={filterSector} onChange={e => setFilterSector(e.target.value)} className={FIELD}>
                  {sectorOptions.map(o => <option key={o} value={o} className="bg-[#1e2020]">{sectorName(o)}</option>)}
                </select>
              </label>

              <label className="block">
                <span className={LABEL}>Signal</span>
                <select value={filterSignal} onChange={e => setFilterSignal(e.target.value)} className={FIELD}>
                  <option value={ALL} className="bg-[#1e2020]">All</option>
                  {SIGNALS.map(s => <option key={s.key} value={s.key} className="bg-[#1e2020]">{s.label}</option>)}
                </select>
              </label>

              <div>
                <span className={LABEL}>Risk level</span>
                <div className={TOUCH_SEG}>
                  <SlidingSegmented ariaLabel="Risk level" value={filterRisk} onChange={setFilterRisk} options={RISKS} fontSize={12} padX={9} minHeight={30} />
                </div>
              </div>

              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className={`${LABEL} p-0`}>Forecast range (%)</legend>
                <div className="flex items-center gap-2">
                  {([['Minimum', 'Min', minInput, setMinInput], ['Maximum', 'Max', maxInput, setMaxInput]] as const).map(([name, ph, val, set], i) => (
                    <div key={name} className="contents">
                      {i === 1 && <span className="text-[13px] text-[#8c909f]">to</span>}
                      <input type="number" inputMode="decimal" aria-label={`${name} forecast percent`} placeholder={ph} value={val}
                        onChange={e => set(e.target.value)} onKeyDown={e => e.key === 'Enter' && applyRange()}
                        className={`${FIELD} ${MONO} min-w-0 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`} />
                    </div>
                  ))}
                </div>
              </fieldset>

              <div className="flex gap-2">
                <button type="button" onClick={applyRange}
                  className={`ui-press min-h-10 flex-1 rounded-xl bg-[#adc6ff] text-[13px] font-semibold text-[#002e6a] [@media(hover:hover)]:hover:brightness-110 [@media(pointer:coarse)]:min-h-11 ${FOCUS}`}>
                  Apply range
                </button>
                <button type="button" onClick={resetFilters} disabled={!hasFilters && view.scale === 1} aria-label="Reset filters" title="Reset filters" className={`${ICON_BTN} !size-10 [@media(pointer:coarse)]:!size-11`}>
                  <RotateCcw size={14} aria-hidden />
                </button>
              </div>
            </div>
          </section>

          <section aria-labelledby="rm-signals" className="p-5" style={GLASS}>
            <h2 id="rm-signals" className="text-[17px] font-semibold">Signals</h2>
            <p className="mt-1 text-[13px] text-[#8c909f]">Select one to show only those.</p>
            <ul className="mt-3 flex flex-col gap-1">
              {SIGNALS.map(s => {
                const on = filterSignal === s.key
                return (
                  <li key={s.key}>
                    <button type="button" aria-pressed={on} onClick={() => setFilterSignal(on ? ALL : s.key)}
                      className={`ui-press flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left [@media(pointer:coarse)]:min-h-11 ${on ? 'bg-white/[0.09] ring-1 ring-inset ring-white/15' : '[@media(hover:hover)]:hover:bg-white/[0.05]'} ${FOCUS}`}>
                      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                      <span className="flex-1 text-[13px] text-[#c2c6d6]">{s.label}</span>
                      <span className={`${MONO} text-[12px] tabular-nums text-[#c2c6d6]`}>{beforeSignal.filter(c => c.final_signal === s.key).length}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>

        {/* ── Chart ──────────────────────────────────────────────────────── */}
        <section aria-labelledby="rm-chart" className="min-w-0 flex-1 p-4 sm:p-5" style={GLASS_TALL}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="rm-chart" className="text-[17px] font-semibold">Forecast and volatility</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className={TOUCH_SEG}>
                <SlidingSegmented ariaLabel="Volatility range" value={fit} onChange={v => { setFit(v); setView(HOME) }} fontSize={12} padX={11} minHeight={30}
                  options={[{ value: 'typical', label: 'Typical range' }, { value: 'all', label: 'Everything' }]} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => zoom(1.6)} disabled={view.scale >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in" className={ICON_BTN}><ZoomIn size={15} aria-hidden /></button>
                <button type="button" onClick={() => zoom(1 / 1.6)} disabled={view.scale <= 1} aria-label="Zoom out" title="Zoom out" className={ICON_BTN}><ZoomOut size={15} aria-hidden /></button>
                <button type="button" onClick={() => setView(HOME)} disabled={view.scale <= 1} aria-label="Reset zoom" title="Reset zoom" className={ICON_BTN}><RefreshCw size={15} aria-hidden /></button>
              </div>
            </div>
          </div>

          <div
            ref={wrapRef}
            tabIndex={view.scale > 1 ? 0 : -1}
            aria-label={view.scale > 1 ? 'Zoomed chart. Use the arrow keys to move.' : undefined}
            role={view.scale > 1 ? 'group' : undefined}
            onKeyDown={e => {
              const step = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key]
              if (step && view.scale > 1) { e.preventDefault(); panBy(step[0], step[1]) }
            }}
            onMouseLeave={() => setActive(null)}
            className={`relative overflow-hidden rounded-xl bg-[#121414] ring-1 ring-inset ring-white/[0.06] ${FOCUS}`}
          >
            <svg
              width="100%" height={size.h} className="block select-none"
              role="img"
              aria-label={`Scatter plot of ${filtered.length} companies by 30-day forecast and annualized volatility. Use Find a company to reach any one of them.`}
              style={{ cursor: view.scale > 1 ? 'grab' : 'crosshair', touchAction: view.scale > 1 ? 'none' : 'auto' }}
              onPointerDown={e => {
                // Cleared on every press, so an earlier drag can never swallow a later click
                justDragged.current = false
                if (view.scale > 1) drag.current = { x: e.clientX, y: e.clientY, cx, cy, moved: false }
              }}
              onPointerMove={e => {
                const d = drag.current
                if (!d) return
                const dx = e.clientX - d.x, dy = e.clientY - d.y
                if (!d.moved && Math.hypot(dx, dy) < 5) return
                if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); setActive(null) }
                setView(v => ({ ...v, cx: d.cx - (dx / plotW) * xSpan, cy: d.cy + (dy / plotH) * ySpan }))
              }}
              onPointerUp={() => { justDragged.current = !!drag.current?.moved; drag.current = null }}
              onPointerCancel={() => { drag.current = null }}
            >
              <defs>
                <clipPath id="rm-clip">
                  <rect x={PAD.left} y={PAD.top - 6} width={plotW} height={plotH + 6} />
                </clipPath>
              </defs>

              {ticks(xLo, xLo + xSpan).map(v => (
                <g key={`x${v}`}>
                  <line x1={sx(v)} y1={PAD.top} x2={sx(v)} y2={PAD.top + plotH} stroke="rgba(255,255,255,0.05)" />
                  <text x={sx(v)} y={size.h - 10} textAnchor="middle" fill="#8c909f" fontSize={11} className={MONO}>{v}%</text>
                </g>
              ))}
              {ticks(yLo, yLo + ySpan).map(v => (
                <g key={`y${v}`}>
                  <line x1={PAD.left} y1={sy(v)} x2={PAD.left + plotW} y2={sy(v)} stroke="rgba(255,255,255,0.05)" />
                  <text x={PAD.left - 7} y={sy(v) + 4} textAnchor="end" fill="#8c909f" fontSize={11} className={MONO}>{v}%</text>
                </g>
              ))}

              <g clipPath="url(#rm-clip)">
                {/* Dividers: a 0% forecast and the median volatility of all companies */}
                <line x1={sx(0)} y1={PAD.top} x2={sx(0)} y2={PAD.top + plotH} stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />
                <line x1={PAD.left} y1={sy(stats.median)} x2={PAD.left + plotW} y2={sy(stats.median)} stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />

                {filtered.map(c => {
                  const p = point(c)
                  const color = signalColor(c.final_signal)
                  const ring = fit === 'typical' && c.annualized_volatility_pct > stats.capY
                  return (
                    <circle
                      key={c.symbol} cx={p.x} cy={p.y} r={4}
                      fill={ring ? '#121414' : color} fillOpacity={ring ? 1 : 0.8}
                      stroke={ring ? color : 'none'} strokeWidth={2}
                      className="cursor-pointer"
                      onMouseEnter={() => { if (!drag.current?.moved) setActive(c.symbol) }}
                      onClick={() => { if (!justDragged.current) onSelectCompany(c); justDragged.current = false }}
                    />
                  )
                })}
                {activeAt && <circle cx={activeAt.x} cy={activeAt.y} r={8} fill="none" stroke="#ffffff" strokeWidth={1.5} pointerEvents="none" />}
              </g>

              {/* Corner labels name whole quadrants, so they only show when the whole chart does */}
              {view.scale === 1 && <g fontSize={11} fill="#c2c6d6" pointerEvents="none">
                <text x={PAD.left + 8} y={PAD.top + 16} style={halo}>{corner(false, true, quadrants.nh)}</text>
                <text x={PAD.left + plotW - 8} y={PAD.top + 16} textAnchor="end" style={halo}>{corner(true, true, quadrants.ph)}</text>
                <text x={PAD.left + 8} y={PAD.top + plotH - 8} style={halo}>{corner(false, false, quadrants.nl)}</text>
                <text x={PAD.left + plotW - 8} y={PAD.top + plotH - 8} textAnchor="end" style={halo}>{corner(true, false, quadrants.pl)}</text>
              </g>}
            </svg>

            {showTip && (() => {
              const c = activeCompany, { x, y } = activeAt
              const w = 210, h = 156
              return (
                <div className="pointer-events-none absolute z-20 p-3.5" style={{
                  ...GLASS_POP, width: w,
                  left: x + 14 + w > size.w ? Math.max(4, x - w - 14) : x + 14,
                  top: clamp(y + h + 10 > size.h ? y - h - 6 : y + 10, 4, size.h - h),
                }}>
                  <div className={`${MONO} text-[13px] font-bold text-[#adc6ff]`}>{c.symbol}</div>
                  <div className="truncate text-[12px] text-[#c2c6d6]">{c.company_name}</div>
                  <dl className={`${MONO} mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px] tabular-nums`}>
                    <dt className="text-[#8c909f]">Forecast</dt>
                    <dd className="text-right" style={{ color: c.forecast_30d_upside_pct >= 0 ? '#4edea3' : '#F87171' }}>{signed(c.forecast_30d_upside_pct)}</dd>
                    <dt className="text-[#8c909f]">Volatility</dt>
                    <dd className="text-right">{c.annualized_volatility_pct.toFixed(1)}%</dd>
                    <dt className="text-[#8c909f]">Model error</dt>
                    <dd className="text-right">{c.best_model_mape.toFixed(1)}%</dd>
                    <dt className="text-[#8c909f]">Risk</dt>
                    <dd className="text-right">{c.risk_level.replace(' Risk', '')}</dd>
                  </dl>
                  <div className="mt-2 border-t border-white/[0.08] pt-1.5 text-[11px] text-[#8c909f]">Click for the forecast</div>
                </div>
              )
            })()}

            {!filtered.length && companies.length > 0 && (
              <div className="ui-fade absolute inset-0 grid place-items-center p-6 text-center">
                <div>
                  <p className="text-[16px] font-medium">No companies match these filters.</p>
                  <button type="button" onClick={resetFilters}
                    className={`ui-press mt-4 min-h-10 rounded-xl bg-[#adc6ff] px-5 text-[13px] font-semibold text-[#002e6a] [@media(pointer:coarse)]:min-h-11 ${FOCUS}`}>
                    Reset filters
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[12px] text-[#8c909f]">
            <span>Across: 30-day forecast. Up: annualized volatility.</span>
            <span>Dashed lines: 0% forecast and median volatility ({stats.median.toFixed(1)}%).</span>
          </div>
          {pinned > 0 && (
            <p className="mt-1 text-[12px] text-[#8c909f]">
              {pinned} {pinned === 1 ? 'company is' : 'companies are'} above {stats.capY}% volatility, drawn as {pinned === 1 ? 'a ring' : 'rings'} on the top edge. Choose Everything to see the true height.
            </p>
          )}
          {view.scale > 1 && <p className="mt-1 text-[12px] text-[#8c909f]">Zoomed {view.scale.toFixed(1)} times. Drag the chart to move around.</p>}
          <p className="mt-2 text-[12px] leading-relaxed text-[#8c909f]">Forecasts and signals are model outputs for education. They are not advice.</p>
        </section>
      </div>
    </div>
  )
}
