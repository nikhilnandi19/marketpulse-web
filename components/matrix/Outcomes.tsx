'use client'

import type { CornerKey, History } from './history'
import { BTN, GLASS_TALL, MONO, signed } from './ui'

const CORNERS: { key: CornerKey; title: string }[] = [
  { key: 'upHigh',   title: 'Rising forecast, bumpy' },
  { key: 'upLow',    title: 'Rising forecast, calm' },
  { key: 'downHigh', title: 'Falling forecast, bumpy' },
  { key: 'downLow',  title: 'Falling forecast, calm' },
]

const shortDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** For each corner of the chart: what the companies that sat there went on to do. */
export default function Outcomes({ history, todayCount, onShow }: { history: History; todayCount: Record<CornerKey, number>; onShow: (k: CornerKey) => void }) {
  // One scale for all four ranges, so their widths compare.
  const reach = Math.max(...CORNERS.map(c => Math.max(Math.abs(history.corners[c.key].p10), Math.abs(history.corners[c.key].p90))))
  const pos = (v: number) => ((v + reach) / (2 * reach)) * 100

  return (
    <section aria-labelledby="rm-next" className="p-5 sm:p-6" style={GLASS_TALL}>
      <h2 id="rm-next" className="text-[22px] font-semibold tracking-[-0.02em]">What happened next</h2>
      <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-[#8c909f]">
        The return 30 trading days after a company sat in each corner, for forecasts made from {shortDate(history.firstDate)} to {shortDate(history.lastDate)}. Corners use forecast and volatility. These are past results from one market period, not a prediction.
      </p>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {CORNERS.map(({ key, title }) => {
          const s = history.corners[key]
          return (
            <div key={key} className="flex flex-col rounded-xl bg-white/[0.03] p-4 ring-1 ring-inset ring-white/[0.07]">
              <h3 className="text-[14px] font-medium text-[#c2c6d6]">{title}</h3>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={`${MONO} text-[32px] font-semibold leading-none tabular-nums`}>{s.rose.toFixed(0)}%</span>
                <span className="text-[13px] text-[#8c909f]">rose</span>
              </div>
              <div aria-hidden className="relative mt-4 h-4">
                <div className="absolute inset-x-0 top-[6px] h-1 rounded-full bg-white/[0.07]" />
                <div className="absolute top-[5px] h-1.5 rounded-full bg-[#adc6ff]/45" style={{ left: `${pos(s.p10)}%`, width: `${pos(s.p90) - pos(s.p10)}%` }} />
                <div className="absolute inset-y-0 w-px bg-white/40" style={{ left: `${pos(0)}%` }} />
                <div className="absolute top-[3px] size-2.5 rounded-full bg-[#adc6ff]" style={{ left: `calc(${pos(s.median)}% - 5px)` }} />
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-[#8c909f]">
                Middle 8 in 10: <span className={`${MONO} text-[#c2c6d6]`}>{signed(s.p10, 0)} to {signed(s.p90, 0)}</span>. Median <span className={`${MONO} text-[#c2c6d6]`}>{signed(s.median)}</span>. {s.n.toLocaleString('en-US')} past snapshots.
              </p>
              <button type="button" onClick={() => onShow(key)} disabled={!todayCount[key]} className={`${BTN} mt-3`}>
                List the {todayCount[key]} there today
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
