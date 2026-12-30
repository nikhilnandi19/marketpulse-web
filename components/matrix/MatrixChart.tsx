'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ZoomIn, ZoomOut, RefreshCw } from 'lucide-react'
import SlidingSegmented from '@/components/ui/SlidingSegmented'
import { FOCUS, GLASS_POP, ICON_BTN, MONO, SEG_WRAP, signed } from './ui'
import type { TrailPoint } from './history'

export interface ChartPoint {
  id: string
  name: string
  x: number
  y: number
  color: string
  saved: boolean
  dim: boolean
  miss?: number
}
export interface Bubble { name: string; label: string; x: number; y: number; n: number; color: string }
export interface YAxis {
  label: string
  /** Words for the corners, e.g. "bumpy" / "calm". */
  high: string
  low: string
  median: number
  typical: [number, number]
  full: [number, number]
}

interface Props {
  view: 'dots' | 'density' | 'sectors'
  points: ChartPoint[]
  bubbles: Bubble[]
  xDomain: [number, number]
  y: YAxis
  height: number
  selectedId: string | null
  peekId: string | null
  boxed: Record<string, boolean>
  trail: TrailPoint[] | null
  onPick: (id: string | null) => void
  onBox: (ids: string[]) => void
  onSector: (name: string) => void
}

const PAD = { top: 16, right: 16, bottom: 34, left: 48 }
const MAX_ZOOM = 8
const HOME = { scale: 1, cx: null as number | null, cy: null as number | null }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function ticks(lo: number, hi: number) {
  const raw = (hi - lo) / 8
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = ([1, 2, 5, 10].find(m => m * pow >= raw) ?? 10) * pow
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100)
  return out
}

/** Groups screen positions into a hexagon grid (the d3-hexbin rounding rule). */
function hexbin(items: { id: string; px: number; py: number }[], r: number) {
  const dx = r * Math.sqrt(3), dy = r * 1.5
  const bins: Record<string, { cx: number; cy: number; ids: string[] }> = {}
  items.forEach(it => {
    let ry = it.py / dy
    let j = Math.round(ry)
    const rx = it.px / dx - (j & 1) / 2
    let i = Math.round(rx)
    const y1 = ry - j
    if (Math.abs(y1) * 3 > 1) {
      const x1 = rx - i
      const i2 = i + (rx < i ? -1 : 1) / 2
      const j2 = j + (ry < j ? -1 : 1)
      const x2 = rx - i2, y2 = ry - j2
      if (x1 * x1 + y1 * y1 > x2 * x2 + y2 * y2) { i = i2 + (j & 1 ? 1 : -1) / 2; j = j2 }
    }
    const key = `${i},${j}`
    const bin = (bins[key] ??= { cx: (i + (j & 1) / 2) * dx, cy: j * dy, ids: [] })
    bin.ids.push(it.id)
  })
  return Object.keys(bins).map(k => bins[k])
}

const hexPath = (r: number) =>
  'M' + Array.from({ length: 6 }, (_, a) => `${(Math.sin((a * Math.PI) / 3) * r).toFixed(2)},${(-Math.cos((a * Math.PI) / 3) * r).toFixed(2)}`).join('L') + 'Z'

export default function MatrixChart({ view, points, bubbles, xDomain, y, height, selectedId, peekId, boxed, trail, onPick, onBox, onSector }: Props) {
  const [fit, setFit] = useState<'typical' | 'all'>('typical')
  const [tool, setTool] = useState<'select' | 'move'>('select')
  const [zoomState, setZoom] = useState(HOME)
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState<string | null>(null)
  const [rect, setRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null)

  useEffect(() => {
    // On touch screens a drag should scroll the page, so selecting is opt-in there.
    if (window.matchMedia('(pointer: coarse)').matches) setTool('move')
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // A new axis starts from the whole chart again.
  useEffect(() => { setZoom(HOME) }, [y.label, view])

  const [yBase0, yBase1] = fit === 'typical' ? y.typical : y.full
  const zoomed = view !== 'sectors' && zoomState.scale > 1
  const scale = view === 'sectors' ? 1 : zoomState.scale

  // The sector view frames the sector averages, which sit much closer together than companies do.
  const span = (values: number[], fallback: [number, number]): [number, number] => {
    if (!values.length) return fallback
    const lo = Math.min(...values), hi = Math.max(...values)
    const pad = Math.max((hi - lo) * 0.18, 1)
    return [lo - pad, hi + pad]
  }
  const [bx0, bx1] = view === 'sectors' ? span(bubbles.map(b => b.x).concat(0), xDomain) : xDomain
  const [by0, by1] = view === 'sectors' ? span(bubbles.map(b => b.y).concat(y.median), [yBase0, yBase1]) : [yBase0, yBase1]

  const xSpan = (bx1 - bx0) / scale
  const ySpan = (by1 - by0) / scale
  const cx = clamp(zoomState.cx ?? (bx0 + bx1) / 2, bx0 + xSpan / 2, bx1 - xSpan / 2)
  const cy = clamp(zoomState.cy ?? (by0 + by1) / 2, by0 + ySpan / 2, by1 - ySpan / 2)
  const xLo = cx - xSpan / 2, yLo = cy - ySpan / 2
  const plotW = Math.max(1, width - PAD.left - PAD.right)
  const plotH = Math.max(1, height - PAD.top - PAD.bottom)
  const sx = (v: number) => PAD.left + ((v - xLo) / xSpan) * plotW
  const sy = (v: number) => PAD.top + (1 - (v - yLo) / ySpan) * plotH
  const inPlot = (px: number, py: number) => px >= PAD.left - 1 && px <= PAD.left + plotW + 1 && py >= PAD.top - 7 && py <= PAD.top + plotH + 1

  // Values outside the typical range are drawn on the edge as rings.
  const placed = points.map(p => ({ ...p, px: sx(p.x), py: sy(clamp(p.y, yBase0, yBase1)), pinned: p.y < yBase0 || p.y > yBase1 }))
  const pinnedCount = placed.filter(p => p.pinned).length

  const nearest = (px: number, py: number) => {
    let best: string | null = null, dist = 16 * 16
    placed.forEach(p => {
      if (p.dim || !inPlot(p.px, p.py)) return
      const d = (p.px - px) ** 2 + (p.py - py) ** 2
      if (d < dist) { dist = d; best = p.id }
    })
    return best as string | null
  }
  const local = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { px: e.clientX - r.left, py: e.clientY - r.top }
  }

  const zoom = (factor: number) => setZoom(v => {
    const next = clamp(v.scale * factor, 1, MAX_ZOOM)
    return next === 1 ? HOME : { scale: next, cx, cy }
  })
  const panBy = (dx: number, dy: number) => setZoom(v => ({ ...v, cx: cx + dx * xSpan, cy: cy + dy * ySpan }))

  const bins = view === 'density' ? hexbin(placed.filter(p => !p.dim && inPlot(p.px, p.py)).map(p => ({ id: p.id, px: p.px, py: p.py })), 13) : []
  const binMax = Math.max(1, ...bins.map(b => b.ids.length))

  const short = width < 640
  const corner = (up: boolean, high: boolean) => {
    const n = points.filter(p => !p.dim && (p.x >= 0) === up && (p.y >= y.median) === high).length
    const word = high ? y.high : y.low
    return short ? `${up ? 'Rising' : 'Falling'}, ${word} · ${n}` : `${up ? 'Rising' : 'Falling'} forecast, ${word} · ${n}`
  }
  const halo: CSSProperties = { paintOrder: 'stroke', stroke: '#121414', strokeWidth: 4, strokeLinejoin: 'round' }

  const focusId = hover ?? peekId
  const hovered = focusId ? placed.find(p => p.id === focusId) : undefined
  const selected = selectedId ? placed.find(p => p.id === selectedId) : undefined

  // The last nine weekly points (about two months): more than that buries the chart.
  const trailDots = trail && selected
    ? trail.filter((_, i) => (trail.length - 1 - i) % 5 === 0).slice(-9).map(t => ({ ...t, px: sx(t.forecast), py: sy(clamp(t.volatility, yBase0, yBase1)) }))
    : []

  // Each sector label takes the first side of its bubble that is clear of bubbles and other labels.
  const labelled: { b: Bubble; px: number; py: number; r: number; tx: number; ty: number; anchor: 'start' | 'end' | 'middle' }[] = []
  if (view === 'sectors') {
    const items = bubbles.map(b => ({ b, px: sx(b.x), py: sy(b.y), r: 6 + Math.sqrt(b.n) * 2 })).sort((a, c) => c.r - a.r)
    const boxes: [number, number, number, number][] = items.map(i => [i.px - i.r, i.py - i.r, i.px + i.r, i.py + i.r])
    const overlap = (a: number[], c: number[]) => Math.max(0, Math.min(a[2], c[2]) - Math.max(a[0], c[0])) * Math.max(0, Math.min(a[3], c[3]) - Math.max(a[1], c[1]))
    items.forEach(({ b, px, py, r }) => {
      const w = b.label.length * 6.6, h = 14
      const sides = [
        { tx: px + r + 5, ty: py + 4, anchor: 'start' as const, x0: px + r + 5 },
        { tx: px - r - 5, ty: py + 4, anchor: 'end' as const, x0: px - r - 5 - w },
        { tx: px, ty: py - r - 5, anchor: 'middle' as const, x0: px - w / 2 },
        { tx: px, ty: py + r + 13, anchor: 'middle' as const, x0: px - w / 2 },
      ]
      const scored = sides.map(side => {
        const box = [side.x0, side.ty - 11, side.x0 + w, side.ty - 11 + h]
        const outside = box[0] < PAD.left || box[2] > PAD.left + plotW || box[1] < PAD.top || box[3] > PAD.top + plotH
        return { side, box, cost: boxes.reduce((sum, o) => sum + overlap(box, o), 0) + (outside ? 1e6 : 0) }
      })
      const best = scored.reduce((p, c) => (c.cost < p.cost ? c : p), scored[0])
      boxes.push(best.box as [number, number, number, number])
      labelled.push({ b, px, py, r, tx: best.side.tx, ty: best.side.ty, anchor: best.side.anchor })
    })
  }

  let tip: ReactNode = null
  if (view !== 'sectors' && hovered && !rect && inPlot(hovered.px, hovered.py)) {
    const w = 208, h = 122
    tip = (
      <div className="pointer-events-none absolute z-20 p-3" style={{
        ...GLASS_POP, width: w,
        left: hovered.px + 14 + w > width ? Math.max(4, hovered.px - w - 14) : hovered.px + 14,
        top: clamp(hovered.py + h + 10 > height ? hovered.py - h - 6 : hovered.py + 10, 4, height - h),
      }}>
        <div className={`${MONO} text-[13px] font-bold text-[#adc6ff]`}>{hovered.id}</div>
        <div className="truncate text-[12px] text-[#c2c6d6]">{hovered.name}</div>
        <dl className={`${MONO} mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 text-[12px] tabular-nums`}>
          <dt className="text-[#8c909f]">Forecast</dt>
          <dd className="text-right">{signed(hovered.x)}</dd>
          <dt className="text-[#8c909f]">{y.label.split(' ').pop()}</dt>
          <dd className="text-right">{hovered.y.toFixed(1)}%</dd>
          <dt className="text-[#8c909f]">Usual miss</dt>
          <dd className="text-right">{hovered.miss != null ? `${hovered.miss.toFixed(1)} pts` : 'n/a'}</dd>
        </dl>
      </div>
    )
  }

  return (
    <div>
      <div
        ref={wrapRef}
        tabIndex={zoomed ? 0 : -1}
        role={zoomed ? 'group' : undefined}
        aria-label={zoomed ? 'Zoomed chart. Use the arrow keys to move.' : undefined}
        onKeyDown={e => {
          const step = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key]
          if (step && zoomed) { e.preventDefault(); panBy(step[0], step[1]) }
        }}
        className={`relative overflow-hidden rounded-xl bg-[#121414] ring-1 ring-inset ring-white/[0.06] ${FOCUS}`}
      >
        <svg
          width="100%" height={height} className="block select-none"
          role={view === 'sectors' ? 'group' : 'img'}
          aria-label={view === 'sectors' ? 'Sector averages' : `Chart of ${points.filter(p => !p.dim).length} companies by 30-day model forecast and ${y.label.toLowerCase()}. Use search or the company list to reach any one of them.`}
          style={{ cursor: zoomed && tool === 'move' ? 'grab' : hover ? 'pointer' : 'crosshair', touchAction: tool === 'select' || zoomed ? 'none' : 'auto' }}
          onPointerDown={e => {
            if (view === 'sectors') return
            const { px, py } = local(e)
            drag.current = { x: px, y: py, cx, cy, moved: false }
          }}
          onPointerMove={e => {
            if (view === 'sectors') return
            const { px, py } = local(e)
            const d = drag.current
            if (d && (d.moved || Math.hypot(px - d.x, py - d.y) > 5)) {
              if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); setHover(null) }
              if (tool === 'select') setRect({ x0: d.x, y0: d.y, x1: px, y1: py })
              else if (zoomed) setZoom(v => ({ ...v, cx: d.cx - ((px - d.x) / plotW) * xSpan, cy: d.cy + ((py - d.y) / plotH) * ySpan }))
              return
            }
            if (view === 'dots') setHover(nearest(px, py))
          }}
          onPointerUp={e => {
            const d = drag.current
            drag.current = null
            if (!d || view === 'sectors') return
            const { px, py } = local(e)
            if (d.moved) {
              if (tool === 'select') {
                const x0 = Math.min(d.x, px), x1 = Math.max(d.x, px), y0 = Math.min(d.y, py), y1 = Math.max(d.y, py)
                onBox(placed.filter(p => !p.dim && inPlot(p.px, p.py) && p.px >= x0 && p.px <= x1 && p.py >= y0 && p.py <= y1).map(p => p.id))
                setRect(null)
              }
              return
            }
            if (view === 'density') {
              const bin = bins.find(b => (b.cx - px) ** 2 + (b.cy - py) ** 2 <= 13 * 13)
              if (bin) onBox(bin.ids)
              return
            }
            onPick(nearest(px, py))
          }}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={() => { drag.current = null; setRect(null) }}
        >
          <defs>
            <clipPath id="rm-clip"><rect x={PAD.left} y={PAD.top - 7} width={plotW} height={plotH + 7} /></clipPath>
          </defs>

          {ticks(xLo, xLo + xSpan).map(v => (
            <g key={`x${v}`}>
              <line x1={sx(v)} y1={PAD.top} x2={sx(v)} y2={PAD.top + plotH} stroke="rgba(255,255,255,0.05)" />
              <text x={sx(v)} y={PAD.top + plotH + 14} textAnchor="middle" fill="#8c909f" fontSize={11} className={MONO}>{v}%</text>
            </g>
          ))}
          {ticks(yLo, yLo + ySpan).map(v => (
            <g key={`y${v}`}>
              <line x1={PAD.left} y1={sy(v)} x2={PAD.left + plotW} y2={sy(v)} stroke="rgba(255,255,255,0.05)" />
              <text x={PAD.left - 7} y={sy(v) + 4} textAnchor="end" fill="#8c909f" fontSize={11} className={MONO}>{v}%</text>
            </g>
          ))}
          <text x={PAD.left + plotW / 2} y={height - 4} textAnchor="middle" fill="#c2c6d6" fontSize={11}>30-day model forecast →</text>
          <text transform={`translate(11 ${PAD.top + plotH / 2}) rotate(-90)`} textAnchor="middle" fill="#c2c6d6" fontSize={11}>{y.label} →</text>

          <g clipPath="url(#rm-clip)">
            <line x1={sx(0)} y1={PAD.top} x2={sx(0)} y2={PAD.top + plotH} stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />
            <line x1={PAD.left} y1={sy(y.median)} x2={PAD.left + plotW} y2={sy(y.median)} stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />

            {view === 'dots' && placed.map(p => (
              <g key={p.id} opacity={p.dim ? 0.08 : 1}>
                <circle cx={p.px} cy={p.py} r={boxed[p.id] ? 4.5 : 3.4}
                  fill={p.pinned ? '#121414' : p.color} fillOpacity={p.pinned ? 1 : 0.85}
                  stroke={p.pinned ? p.color : boxed[p.id] ? '#ffffff' : '#121414'} strokeWidth={p.pinned ? 2 : 1} />
                {p.saved && !p.dim && <circle cx={p.px} cy={p.py} r={7} fill="none" stroke="#ffffff" strokeWidth={1.5} />}
              </g>
            ))}

            {view === 'density' && bins.map(b => (
              <path key={`${b.cx},${b.cy}`} d={hexPath(12.4)} transform={`translate(${b.cx} ${b.cy})`}
                fill="#adc6ff" fillOpacity={0.12 + 0.78 * Math.sqrt(b.ids.length / binMax)} className="cursor-pointer">
                <title>{`${b.ids.length} ${b.ids.length === 1 ? 'company' : 'companies'}`}</title>
              </path>
            ))}

            {view === 'dots' && trailDots.length > 1 && (
              <g pointerEvents="none">
                <polyline points={trailDots.map(t => `${t.px},${t.py}`).join(' ')} fill="none" stroke="#ffffff" strokeOpacity={0.55} strokeWidth={1.5} />
                {trailDots.map((t, i) => <circle key={t.date} cx={t.px} cy={t.py} r={2.5} fill="#ffffff" opacity={0.3 + 0.7 * (i / trailDots.length)} />)}
                <text x={trailDots[0].px + 6} y={trailDots[0].py - 6} fill="#ffffff" fontSize={11} style={halo}>{trailDots[0].date.slice(5)}</text>
              </g>
            )}
            {view === 'dots' && selected && <circle cx={selected.px} cy={selected.py} r={9} fill="none" stroke="#ffffff" strokeWidth={2} pointerEvents="none" />}
            {view === 'dots' && hovered && <circle cx={hovered.px} cy={hovered.py} r={8} fill="none" stroke="#adc6ff" strokeWidth={1.5} pointerEvents="none" />}
          </g>

          {labelled.map(({ b, px, py, r, tx, ty, anchor }) => (
            <g key={b.name} role="button" tabIndex={0} aria-label={`${b.label}: ${b.n} companies. Show them`} className={`cursor-pointer ${FOCUS}`}
              onClick={() => onSector(b.name)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSector(b.name) } }}>
              <circle cx={px} cy={py} r={r} fill={b.color} fillOpacity={0.3} stroke={b.color} strokeWidth={1.5} />
              <text x={tx} y={ty} textAnchor={anchor} fill="#e2e2e2" fontSize={12} style={halo}>{b.label}</text>
            </g>
          ))}

          {/* Corner names describe whole quadrants, so they only show when the whole chart does */}
          {view !== 'sectors' && !zoomed && (
            <g fontSize={11} fill="#c2c6d6" pointerEvents="none">
              <text x={PAD.left + 8} y={PAD.top + 16} style={halo}>{corner(false, true)}</text>
              <text x={PAD.left + plotW - 8} y={PAD.top + 16} textAnchor="end" style={halo}>{corner(true, true)}</text>
              <text x={PAD.left + 8} y={PAD.top + plotH - 8} style={halo}>{corner(false, false)}</text>
              <text x={PAD.left + plotW - 8} y={PAD.top + plotH - 8} textAnchor="end" style={halo}>{corner(true, false)}</text>
            </g>
          )}

          {rect && (
            <rect x={Math.min(rect.x0, rect.x1)} y={Math.min(rect.y0, rect.y1)} width={Math.abs(rect.x1 - rect.x0)} height={Math.abs(rect.y1 - rect.y0)}
              fill="rgba(173,198,255,0.12)" stroke="#adc6ff" strokeDasharray="4 3" />
          )}
        </svg>
        {tip}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        {view !== 'sectors' && (
          <>
            <div className={SEG_WRAP}>
              <SlidingSegmented ariaLabel="Value range" value={fit} onChange={v => { setFit(v); setZoom(HOME) }} fontSize={12} padX={10} minHeight={28}
                options={[{ value: 'typical', label: 'Typical range' }, { value: 'all', label: 'Everything' }]} />
            </div>
            <div className={SEG_WRAP}>
              <SlidingSegmented ariaLabel="Drag to" value={tool} onChange={setTool} fontSize={12} padX={10} minHeight={28}
                options={[{ value: 'select', label: 'Drag selects' }, { value: 'move', label: 'Drag moves' }]} />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => zoom(1.6)} disabled={zoomState.scale >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in" className={ICON_BTN}><ZoomIn size={15} aria-hidden /></button>
              <button type="button" onClick={() => zoom(1 / 1.6)} disabled={!zoomed} aria-label="Zoom out" title="Zoom out" className={ICON_BTN}><ZoomOut size={15} aria-hidden /></button>
              <button type="button" onClick={() => setZoom(HOME)} disabled={!zoomed} aria-label="Reset zoom" title="Reset zoom" className={ICON_BTN}><RefreshCw size={15} aria-hidden /></button>
            </div>
          </>
        )}
      </div>

      <p className="mt-2 text-[12px] leading-relaxed text-[#8c909f]">
        {view === 'sectors' && 'Each bubble is a sector average, sized by its number of companies. Select one to see them.'}
        {view === 'density' && 'Brighter hexagons hold more companies. Select one to list them.'}
        {view === 'dots' && 'Select a dot for detail. White rings mark your Portfolio.'}
        {view !== 'sectors' && pinnedCount > 0 && ` ${pinnedCount} ${pinnedCount === 1 ? 'company sits' : 'companies sit'} outside the typical range and ${pinnedCount === 1 ? 'is' : 'are'} drawn on the edge.`}
        {zoomed && ` Zoomed ${zoomState.scale.toFixed(1)} times.`}
      </p>
    </div>
  )
}
