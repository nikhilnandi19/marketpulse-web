import type { CSSProperties } from 'react'

// Shared look for the Risk Matrix pieces: same glass, focus ring and type as the other revamped tabs.
export const GLASS: CSSProperties = {
  background: 'var(--glass-bg, rgba(255,255,255,0.04))',
  backdropFilter: 'var(--glass-blur, blur(24px))', WebkitBackdropFilter: 'var(--glass-blur, blur(24px))',
  border: '1px solid rgba(255,255,255,0.08)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 22px 44px -28px rgba(4,8,9,0.95)',
  borderRadius: 20,
}
// Tall panels skip the blur: large blur layers painted dark patches in testing.
export const GLASS_TALL: CSSProperties = { ...GLASS, backdropFilter: 'none', WebkitBackdropFilter: 'none' }
export const GLASS_POP: CSSProperties = {
  background: 'var(--glass-pop-bg, rgba(30,32,32,0.95))',
  border: '1px solid rgba(255,255,255,0.1)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 16px 40px rgba(0,0,0,0.5)',
  borderRadius: 12,
}

export const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#adc6ff]'
export const MONO = "[font-family:'JetBrains_Mono',monospace]"
export const FIELD = `min-h-10 rounded-xl bg-white/[0.04] px-3 text-[14px] text-[#e2e2e2] ring-1 ring-inset ring-white/10 placeholder:text-[#8c909f] [@media(pointer:coarse)]:min-h-11 ${FOCUS}`
export const BTN = `ui-press inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold text-[#c2c6d6] ring-1 ring-inset ring-white/10 [@media(hover:hover)]:hover:bg-white/[0.08] disabled:opacity-40 [@media(pointer:coarse)]:min-h-11 ${FOCUS}`
export const BTN_PRIMARY = `ui-press inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#adc6ff] px-3.5 text-[13px] font-semibold text-[#002e6a] [@media(hover:hover)]:hover:brightness-110 [@media(pointer:coarse)]:min-h-11 ${FOCUS}`
export const ICON_BTN = `ui-press grid size-9 place-items-center rounded-xl text-[#c2c6d6] ring-1 ring-inset ring-white/10 [@media(hover:hover)]:hover:bg-white/[0.08] disabled:opacity-35 [@media(pointer:coarse)]:size-11 ${FOCUS}`
// Lets a row of toggles scroll sideways on narrow screens without clipping the focus ring.
export const SEG_WRAP = '-m-1 max-w-full overflow-x-auto p-1 [scrollbar-width:none] [@media(pointer:coarse)]:[&_button]:!min-h-11'

export const signed = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}%`
export const UNKNOWN = 'Unknown'
export const sectorName = (s: string) => (s === UNKNOWN ? 'Sector not in data' : s)

export const SIGNALS = [
  { key: 'Potential Opportunity',                 label: 'Potential opportunity', color: '#4edea3' },
  { key: 'Stable Watchlist',                      label: 'Stable watchlist',      color: '#adc6ff' },
  { key: 'Needs Further Review',                  label: 'Needs review',          color: '#d0bcff' },
  { key: 'High Volatility Speculative',           label: 'High volatility',       color: '#F59E0B' },
  { key: 'Weak Fundamentals / Negative Forecast', label: 'Weak or negative',      color: '#F87171' },
]

export const SECTOR_COLORS: Record<string, string> = {
  'Basic Materials': '#d6a36a', 'Communication Services': '#fb923c', 'Consumer Cyclical': '#f472b6',
  'Consumer Defensive': '#a3e635', 'Energy': '#f87171', 'Financial Services': '#f59e0b',
  'Healthcare': '#4edea3', 'Industrials': '#b6c2d6', 'Real Estate': '#d0bcff',
  'Technology': '#7aa2ff', 'Utilities': '#22d3ee', [UNKNOWN]: '#6b7080',
}

// How far past forecasts for a company missed, in percentage points: one hue, brighter is worse.
export const MISS_BUCKETS = [
  { key: 'm5',   label: 'Missed by under 5 points', color: '#55699c', test: (m: number | undefined) => m != null && m < 5 },
  { key: 'm10',  label: '5 to 10 points',           color: '#7893d4', test: (m: number | undefined) => m != null && m >= 5 && m < 10 },
  { key: 'm15',  label: '10 to 15 points',          color: '#a9c0f7', test: (m: number | undefined) => m != null && m >= 10 && m < 15 },
  { key: 'mbig', label: '15 points or more',        color: '#f2f5ff', test: (m: number | undefined) => m != null && m >= 15 },
  { key: 'none', label: 'No finished forecasts',    color: '#4b4f5c', test: (m: number | undefined) => m == null },
]
