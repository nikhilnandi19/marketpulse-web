'use client'

import { X, LineChart, Bot, Bookmark } from 'lucide-react'
import type { CompanySummary } from '@/lib/types'
import { LIST_NAME_LOWER } from '@/lib/riskLab'
import { BTN, BTN_PRIMARY, GLASS, ICON_BTN, MONO, SIGNALS, sectorName, signed } from './ui'

interface Props {
  company: CompanySummary
  miss?: { miss: number; n: number }
  peers: CompanySummary[]
  saved: boolean
  listFull: boolean
  trailOn: boolean
  hasTrail: boolean
  onTrail: (on: boolean) => void
  onClose: () => void
  onToggleSaved: () => void
  onForecast: () => void
  onAI: () => void
}

const ordinal = (n: number) => {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
  return `${n}${tail}`
}

export default function CompanyPanel({ company: c, miss, peers, saved, listFull, trailOn, hasTrail, onTrail, onClose, onToggleSaved, onForecast, onAI }: Props) {
  const f = c.forecast_30d_upside_pct
  const signal = SIGNALS.find(s => s.key === c.final_signal)
  const volRank = 1 + peers.filter(p => p.annualized_volatility_pct > c.annualized_volatility_pct).length
  const fcRank = 1 + peers.filter(p => p.forecast_30d_upside_pct > f).length
  // Scale for the forecast-and-miss bar, symmetric around zero.
  const reach = Math.max(5, Math.abs(f) + (miss?.miss ?? 0))
  const pos = (v: number) => ((v + reach) / (2 * reach)) * 100

  return (
    <aside aria-label={`${c.symbol} detail`} className="ui-fade p-5" style={GLASS}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={`${MONO} text-[20px] font-bold text-[#adc6ff]`}>{c.symbol}</h2>
          <p className="text-[14px] text-[#c2c6d6]">{c.company_name}</p>
          <p className="text-[13px] text-[#8c909f]">{sectorName(c.sector)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close company detail" className={ICON_BTN}><X size={15} aria-hidden /></button>
      </div>

      {signal && (
        <p className="mt-3 flex items-center gap-2 text-[13px] text-[#c2c6d6]">
          <span aria-hidden className="size-2.5 rounded-full" style={{ background: signal.color }} />{signal.label} · {c.risk_level}
        </p>
      )}

      <div className="mt-4 border-t border-white/[0.08] pt-4">
        <div className="text-[13px] text-[#8c909f]">30-day model forecast</div>
        <div className={`${MONO} text-[28px] font-semibold tabular-nums`} style={{ color: f >= 0 ? '#4edea3' : '#F87171' }}>{signed(f)}</div>
        {miss ? (
          <>
            <div aria-hidden className="relative mt-2 h-4">
              <div className="absolute inset-x-0 top-[6px] h-1 rounded-full bg-white/[0.08]" />
              <div className="absolute top-[5px] h-1.5 rounded-full bg-[#adc6ff]/45" style={{ left: `${pos(f - miss.miss)}%`, width: `${pos(f + miss.miss) - pos(f - miss.miss)}%` }} />
              <div className="absolute inset-y-0 w-px bg-white/40" style={{ left: `${pos(0)}%` }} />
              <div className="absolute top-[3px] size-2.5 rounded-full bg-[#adc6ff]" style={{ left: `calc(${pos(f)}% - 5px)` }} />
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-[#c2c6d6]">
              Past forecasts for {c.symbol} missed by <span className={`${MONO} text-[#e2e2e2]`}>{miss.miss.toFixed(1)} points</span> on average, over {miss.n} finished forecasts. The shaded band is that usual miss around today&apos;s figure.
            </p>
          </>
        ) : (
          <p className="mt-2 text-[13px] text-[#8c909f]">No forecast for {c.symbol} has finished yet, so its usual miss is unknown.</p>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-4">
        <div>
          <dt className="text-[13px] text-[#8c909f]">Volatility</dt>
          <dd className={`${MONO} text-[18px] tabular-nums`}>{c.annualized_volatility_pct.toFixed(1)}%</dd>
        </div>
        <div>
          <dt className="text-[13px] text-[#8c909f]">Profit margin</dt>
          <dd className={`${MONO} text-[18px] tabular-nums`}>{c.profit_margin_pct != null ? `${c.profit_margin_pct.toFixed(1)}%` : 'n/a'}</dd>
        </div>
      </dl>
      <p className="mt-3 text-[13px] leading-relaxed text-[#c2c6d6]">
        Of {peers.length} companies in {c.sector === 'Unknown' ? 'the unsorted group' : c.sector}, it is the {ordinal(volRank)} most volatile and has the {ordinal(fcRank)} highest forecast.
      </p>

      {hasTrail && (
        <label className="mt-4 flex min-h-10 cursor-pointer items-center gap-2.5 text-[13px] text-[#c2c6d6]">
          <input type="checkbox" checked={trailOn} onChange={e => onTrail(e.target.checked)} className="size-4 accent-[#adc6ff]" />
          Show its path over the last two months
        </label>
      )}

      <div className="mt-3 flex flex-col gap-2">
        <button type="button" onClick={onForecast} className={BTN_PRIMARY}><LineChart size={15} aria-hidden />Open forecast</button>
        <button type="button" onClick={onAI} className={BTN}><Bot size={15} aria-hidden />Ask AI</button>
        <button type="button" onClick={onToggleSaved} aria-pressed={saved} disabled={!saved && listFull} className={BTN}>
          <Bookmark size={15} aria-hidden fill={saved ? 'currentColor' : 'none'} />
          {saved ? `Remove from ${LIST_NAME_LOWER}` : listFull ? 'Portfolio is full' : `Add to ${LIST_NAME_LOWER}`}
        </button>
      </div>
    </aside>
  )
}
