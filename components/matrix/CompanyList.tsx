'use client'

import { useEffect, useState } from 'react'
import { Bookmark, ChevronDown, X } from 'lucide-react'
import type { CompanySummary } from '@/lib/types'
import { LIST_NAME_LOWER } from '@/lib/riskLab'
import { MAX_HOLDINGS } from '@/lib/risk/config'
import { BTN, BTN_PRIMARY, FOCUS, GLASS_TALL, ICON_BTN, MONO, SIGNALS, signed } from './ui'

interface Props {
  companies: CompanySummary[]
  /** Set when the rows are a box or hexagon selection. */
  selectionLabel: string | null
  miss: Record<string, { miss: number; n: number }>
  saved: string[]
  open: boolean
  onOpen: (open: boolean) => void
  onClear: () => void
  onPick: (symbol: string) => void
  onToggleSaved: (symbol: string) => void
}

type Key = 'symbol' | 'forecast' | 'volatility' | 'miss'
const PAGE = 10

export default function CompanyList({ companies, selectionLabel, miss, saved, open, onOpen, onClear, onPick, onToggleSaved }: Props) {
  const [key, setKey] = useState<Key>('forecast')
  const [dir, setDir] = useState<1 | -1>(-1)
  const [page, setPage] = useState(0)
  useEffect(() => { setPage(0) }, [companies.length, selectionLabel])

  const value = (c: CompanySummary): number | string =>
    key === 'symbol' ? c.symbol : key === 'forecast' ? c.forecast_30d_upside_pct : key === 'volatility' ? c.annualized_volatility_pct : miss[c.symbol]?.miss ?? -1
  const rows = [...companies].sort((a, b) => {
    const x = value(a), y = value(b)
    return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * dir
  })
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const current = Math.min(page, pages - 1)
  const unsaved = companies.filter(c => !saved.includes(c.symbol))
  const room = MAX_HOLDINGS - saved.length

  const header = (k: Key, label: string, right?: boolean) => (
    <th scope="col" aria-sort={key === k ? (dir === 1 ? 'ascending' : 'descending') : 'none'} className={`px-2 py-1 ${right ? 'text-right' : 'text-left'}`}>
      <button type="button" onClick={() => { if (k === key) setDir(d => (d === 1 ? -1 : 1)); else { setKey(k); setDir(k === 'symbol' ? 1 : -1) } }}
        className={`min-h-9 rounded-lg px-2 text-[13px] font-medium ${key === k ? 'text-[#adc6ff]' : 'text-[#8c909f]'} ${FOCUS}`}>
        {label}<span aria-hidden> {key === k ? (dir === 1 ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  )

  return (
    <section aria-labelledby="rm-list" style={GLASS_TALL} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 id="rm-list" className="text-[17px] font-semibold">
          {selectionLabel ?? `Company list`} <span className="font-normal text-[#8c909f]">· {companies.length}</span>
        </h2>
        <div className="flex flex-wrap gap-2">
          {selectionLabel && unsaved.length > 0 && (
            unsaved.length <= room
              ? <button type="button" onClick={() => unsaved.forEach(c => onToggleSaved(c.symbol))} className={BTN_PRIMARY}>Add {unsaved.length} to {LIST_NAME_LOWER}</button>
              : <span className="self-center text-[13px] text-[#8c909f]">{LIST_NAME_LOWER === 'portfolio' ? 'Portfolio' : 'List'} holds {MAX_HOLDINGS} at most. Add them one by one, or select fewer.</span>
          )}
          {selectionLabel && <button type="button" onClick={onClear} className={BTN}><X size={14} aria-hidden />Clear selection</button>}
          <button type="button" onClick={() => onOpen(!open)} aria-expanded={open} className={BTN}>
            <ChevronDown size={14} aria-hidden className={open ? 'rotate-180' : ''} />{open ? 'Hide list' : 'Show list'}
          </button>
        </div>
      </div>

      {open && (
        <div className="ui-fade">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr className="border-y border-white/[0.08]">
                  <th scope="col" className="w-14 px-3"><span className="sr-only">Saved</span></th>
                  {header('symbol', 'Company')}
                  {header('forecast', 'Forecast', true)}
                  {header('volatility', 'Volatility', true)}
                  {header('miss', 'Usual miss', true)}
                  <th scope="col" className="px-4 text-left text-[13px] font-medium text-[#8c909f]">Signal</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(current * PAGE, (current + 1) * PAGE).map(c => {
                  const on = saved.includes(c.symbol)
                  const signal = SIGNALS.find(s => s.key === c.final_signal)
                  return (
                    <tr key={c.symbol} className="border-b border-white/[0.06] [@media(hover:hover)]:hover:bg-white/[0.035]">
                      <td className="px-3 py-1.5">
                        <button type="button" aria-pressed={on} disabled={!on && room <= 0} onClick={() => onToggleSaved(c.symbol)}
                          aria-label={on ? `Remove ${c.symbol} from ${LIST_NAME_LOWER}` : `Add ${c.symbol} to ${LIST_NAME_LOWER}`} className={ICON_BTN}>
                          <Bookmark size={14} aria-hidden fill={on ? 'currentColor' : 'none'} />
                        </button>
                      </td>
                      <td className="px-2 py-1.5">
                        <button type="button" onClick={() => onPick(c.symbol)} aria-label={`Show ${c.symbol} detail`} className={`min-h-9 rounded-lg px-2 text-left ${FOCUS}`}>
                          <span className={`${MONO} text-[14px] font-bold`}>{c.symbol}</span>
                          <span className="ml-2 text-[13px] text-[#8c909f]">{c.company_name}</span>
                        </button>
                      </td>
                      <td className={`${MONO} px-4 text-right text-[13px] tabular-nums`} style={{ color: c.forecast_30d_upside_pct >= 0 ? '#4edea3' : '#F87171' }}>{signed(c.forecast_30d_upside_pct)}</td>
                      <td className={`${MONO} px-4 text-right text-[13px] tabular-nums`}>{c.annualized_volatility_pct.toFixed(1)}%</td>
                      <td className={`${MONO} px-4 text-right text-[13px] tabular-nums`}>{miss[c.symbol] ? `${miss[c.symbol].miss.toFixed(1)} pts` : 'n/a'}</td>
                      <td className="whitespace-nowrap px-4 text-[13px] text-[#c2c6d6]">
                        <span aria-hidden className="mr-2 inline-block size-2 rounded-full" style={{ background: signal?.color }} />{signal?.label ?? c.final_signal}
                      </td>
                    </tr>
                  )
                })}
                {!rows.length && <tr><td colSpan={6} className="px-5 py-8 text-center text-[14px] text-[#8c909f]">No companies to list.</td></tr>}
              </tbody>
            </table>
          </div>
          <nav aria-label="List pages" className="flex items-center justify-end gap-3 px-5 py-3">
            <button type="button" onClick={() => setPage(current - 1)} disabled={current === 0} className={BTN}>Previous</button>
            <span className="text-[13px] tabular-nums text-[#8c909f]">Page {current + 1} of {pages}</span>
            <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} className={BTN}>Next</button>
          </nav>
        </div>
      )}
    </section>
  )
}
