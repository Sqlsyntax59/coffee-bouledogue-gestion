'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useCountUp } from './theme'
import Icon, { type IconName } from './Icon'

/* --------------------------------------------------------------------------
   Shared
   -------------------------------------------------------------------------- */

const nf = new Intl.NumberFormat('fr-FR')
export const fmt = (n: number) => nf.format(n)

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** Amber gradient + soft bloom used by every chart (one hue: these are single-series charts). */
function AmberDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-stroke`} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0%" stopColor="rgb(var(--c-accent))" />
        <stop offset="100%" stopColor="rgb(var(--c-accent-2))" />
      </linearGradient>
      <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stopColor="rgb(var(--c-accent))" stopOpacity="0.34" />
        <stop offset="70%" stopColor="rgb(var(--c-accent))" stopOpacity="0.05" />
        <stop offset="100%" stopColor="rgb(var(--c-accent))" stopOpacity="0" />
      </linearGradient>
      <filter id={`${id}-bloom`} x="-20%" y="-50%" width="140%" height="200%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
    </defs>
  )
}

/* --------------------------------------------------------------------------
   Area chart — change over time, with crosshair + glass tooltip
   -------------------------------------------------------------------------- */

export type SeriesPoint = { label: string; value: number; detail?: string }

export function AreaChart({
  data,
  height = 220,
  unit = 'unités',
  ariaLabel,
}: {
  data: SeriesPoint[]
  height?: number
  unit?: string
  ariaLabel: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [hover, setHover] = useState<number | null>(null)

  const padL = 36
  const padR = 12
  const padT = 14
  const padB = 28
  const w = Math.max(0, width)
  const innerW = Math.max(1, w - padL - padR)
  const innerH = height - padT - padB
  const max = Math.max(1, ...data.map((d) => d.value))
  const niceMax = niceCeil(max)
  const ticks = [0, niceMax / 2, niceMax]
  const x = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i * innerW) / (data.length - 1))
  const y = (v: number) => padT + innerH - (v / niceMax) * innerH

  const pts = data.map((d, i) => [x(i), y(d.value)] as const)
  const line = smoothPath(pts)
  const area = pts.length ? `${line} L ${pts[pts.length - 1][0]} ${padT + innerH} L ${pts[0][0]} ${padT + innerH} Z` : ''
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(innerW / 72))))

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    if (!data.length) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const i = Math.round(((px) / r.width) * (data.length - 1))
    setHover(Math.max(0, Math.min(data.length - 1, i)))
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible">
          <AmberDefs id={id} />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="rgb(var(--c-metal))" strokeOpacity={t === 0 ? 0.45 : 0.16} strokeDasharray={t === 0 ? undefined : '2 4'} />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-3 tabular" fontSize="11">
                {fmt(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            i % labelEvery === 0 || i === data.length - 1 ? (
              <text
                key={i}
                x={x(i)}
                y={height - 8}
                textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
                className="fill-ink-3"
                fontSize="11"
              >
                {d.label}
              </text>
            ) : null
          )}
          <path d={area} fill={`url(#${id}-fill)`} className="animate-fade" />
          <path d={line} fill="none" stroke="rgb(var(--c-accent))" strokeWidth={6} strokeOpacity={0.35} filter={`url(#${id}-bloom)`} pathLength={1} strokeDasharray="1 1" style={{ animation: 'draw 1.1s cubic-bezier(0.16,1,0.3,1) both' }} />
          <path d={line} fill="none" stroke={`url(#${id}-stroke)`} strokeWidth={2} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" style={{ animation: 'draw 1.1s cubic-bezier(0.16,1,0.3,1) both' }} />
          {hover !== null && pts[hover] && (
            <g pointerEvents="none">
              <line x1={pts[hover][0]} x2={pts[hover][0]} y1={padT} y2={padT + innerH} stroke="rgb(var(--c-accent))" strokeOpacity={0.45} strokeDasharray="3 3" />
              <circle cx={pts[hover][0]} cy={pts[hover][1]} r={9} fill="rgb(var(--c-accent))" fillOpacity={0.18} />
              <circle cx={pts[hover][0]} cy={pts[hover][1]} r={4.5} fill="rgb(var(--c-accent-2))" stroke="rgb(var(--c-bg))" strokeWidth={2} />
            </g>
          )}
          <rect x={padL} y={padT} width={innerW} height={innerH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {hover !== null && data[hover] && w > 0 && (
        <ChartTooltip x={pts[hover][0]} y={pts[hover][1]} containerWidth={w} title={data[hover].detail ?? data[hover].label} value={`${fmt(data[hover].value)} ${unit}`} />
      )}
      <div className="sr-only"><table>
        <caption>{ariaLabel}</caption>
        <tbody>
          {data.map((d, i) => (
            <tr key={i}>
              <th scope="row">{d.detail ?? d.label}</th>
              <td>{d.value} {unit}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  )
}

function ChartTooltip({ x, y, containerWidth, title, value }: { x: number; y: number; containerWidth: number; title: string; value: string }) {
  const left = Math.min(Math.max(x, 70), containerWidth - 70)
  return (
    <div
      className="glass no-glint backdrop-blur-xl pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full !rounded-ctrl px-3 py-2 text-center animate-fade"
      style={{ left, top: y - 14, animationDuration: '160ms' }}
    >
      <div className="text-[11px] text-ink-3 whitespace-nowrap">{title}</div>
      <div className="type-numeral text-[15px] text-ink whitespace-nowrap">{value}</div>
    </div>
  )
}

/* --------------------------------------------------------------------------
   Column chart — magnitude per category (e.g. stock per depot). Lit amber
   columns: bright cap fading into the dark, value printed above each column.
   -------------------------------------------------------------------------- */

export type ColumnDatum = { label: string; value: number; detail?: string }

export function ColumnChart({
  data,
  height = 260,
  unit = 'unités',
  ariaLabel,
  showValues = true,
  format,
}: {
  data: ColumnDatum[]
  height?: number
  unit?: string
  ariaLabel: string
  showValues?: boolean
  /** Value formatter (e.g. euros). When set, `unit` is not appended. */
  format?: (n: number) => string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [hover, setHover] = useState<number | null>(null)
  const show = (n: number) => (format ? format(n) : fmt(n))
  const withUnit = (n: number) => (format ? format(n) : `${fmt(n)} ${unit}`)

  const padL = 44
  const padR = 8
  const padT = 26
  const padB = 30
  const w = Math.max(0, width)
  const innerW = Math.max(1, w - padL - padR)
  const innerH = height - padT - padB
  const niceMax = niceCeil(Math.max(1, ...data.map((d) => d.value)))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => niceMax * f)
  const band = innerW / Math.max(1, data.length)
  const barW = Math.max(10, Math.min(46, band * 0.38))
  const y = (v: number) => padT + innerH - (v / niceMax) * innerH
  const cx = (i: number) => padL + band * i + band / 2
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 64))))
  const truncate = (s: string) => {
    const max = Math.max(6, Math.floor(band / 6.2))
    return s.length > max ? `${s.slice(0, max - 1)}…` : s
  }

  const column = (x: number, top: number, bw: number, bottom: number) => {
    const h = bottom - top
    const r = Math.min(7, bw / 2, h)
    return `M ${x} ${bottom} L ${x} ${top + r} Q ${x} ${top} ${x + r} ${top} L ${x + bw - r} ${top} Q ${x + bw} ${top} ${x + bw} ${top + r} L ${x + bw} ${bottom} Z`
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible">
          <defs>
            <linearGradient id={`${id}-col`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="rgb(var(--c-accent-2))" />
              <stop offset="18%" stopColor="rgb(var(--c-accent))" />
              <stop offset="70%" stopColor="rgb(var(--c-accent))" stopOpacity="0.55" />
              <stop offset="100%" stopColor="rgb(var(--c-accent))" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id={`${id}-colhi`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="#fff" stopOpacity="0" />
              <stop offset="45%" stopColor="#fff" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <filter id={`${id}-glow`} x="-60%" y="-30%" width="220%" height="160%">
              <feGaussianBlur stdDeviation="7" />
            </filter>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="rgb(var(--c-metal))" strokeOpacity={t === 0 ? 0.5 : 0.18} strokeDasharray={t === 0 ? undefined : '3 5'} />
              <text x={padL - 10} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-3 tabular" fontSize="11">
                {show(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = cx(i) - barW / 2
            const top = d.value > 0 ? Math.min(y(d.value), padT + innerH - 3) : padT + innerH
            const bottom = padT + innerH
            const active = hover === i
            return (
              <g key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
                <rect x={cx(i) - band / 2} y={padT} width={band} height={innerH} fill="transparent" />
                {d.value > 0 && (
                  <g style={{ transformBox: 'fill-box', transformOrigin: 'bottom', animation: `grow-y 900ms cubic-bezier(0.16,1,0.3,1) ${i * 60}ms both` }}>
                    <path d={column(x, top, barW, bottom)} fill="rgb(var(--c-accent))" opacity={active ? 0.55 : 0.32} filter={`url(#${id}-glow)`} />
                    <path d={column(x, top, barW, bottom)} fill={`url(#${id}-col)`} />
                    <path d={column(x, top, barW, bottom)} fill={`url(#${id}-colhi)`} />
                    <line x1={x + 3} x2={x + barW - 3} y1={top + 0.75} y2={top + 0.75} stroke="#FFE2B8" strokeOpacity={0.85} strokeWidth={1.5} strokeLinecap="round" />
                  </g>
                )}
                {showValues && d.value > 0 && (
                  <text
                    x={cx(i)}
                    y={top - 9}
                    textAnchor="middle"
                    className="fill-ink tabular animate-fade"
                    fontSize="12"
                    fontWeight={600}
                    style={{ animationDelay: `${300 + i * 60}ms` }}
                  >
                    {show(d.value)}
                  </text>
                )}
                {(i % labelEvery === 0 || i === data.length - 1) && (
                  <text x={cx(i)} y={height - 9} textAnchor="middle" className={active ? 'fill-ink' : 'fill-ink-2'} fontSize="12">
                    {truncate(d.label)}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {hover !== null && data[hover] && w > 0 && (
        <ChartTooltip
          x={cx(hover)}
          y={data[hover].value > 0 ? y(data[hover].value) - 18 : padT + innerH - 10}
          containerWidth={w}
          title={data[hover].detail ?? data[hover].label}
          value={withUnit(data[hover].value)}
        />
      )}
      <div className="sr-only"><table>
        <caption>{ariaLabel}</caption>
        <tbody>
          {data.map((d, i) => (
            <tr key={i}>
              <th scope="row">{d.detail ?? d.label}</th>
              <td>
                {withUnit(d.value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  )
}

/* --------------------------------------------------------------------------
   Split KPI — headline figure + secondary figures behind a hairline divider
   -------------------------------------------------------------------------- */

export function KpiSplit({
  icon,
  value,
  suffix,
  label,
  tone = 'default',
  stats,
  delay = 0,
  format,
}: {
  icon: IconName
  value: number
  suffix?: string
  label: string
  tone?: 'default' | 'ok' | 'crit' | 'amber'
  stats: { value: number; label: string }[]
  delay?: number
  /** Headline formatter (e.g. euros) */
  format?: (n: number) => string
}) {
  const shown = useCountUp(value)
  const color = tone === 'ok' ? 'text-ok-ink' : tone === 'crit' ? 'text-crit-ink' : tone === 'amber' ? 'text-amber-ink' : 'text-ink'
  return (
    <div className="glass p-4 sm:p-5 animate-rise flex items-stretch gap-4 sm:gap-5" data-glow="" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex-1 min-w-0 flex flex-col">
        <span className={`icon-tile ${tone === 'ok' ? 'is-ok' : tone === 'crit' ? 'is-crit' : ''}`}>
          <Icon name={icon} className="w-5 h-5" />
        </span>
        <div className="mt-4 text-center">
          <div className={`type-numeral ${format ? 'text-[26px] sm:text-[30px]' : 'text-[34px] sm:text-[38px]'} leading-none whitespace-nowrap ${color}`} style={{ textShadow: '0 0 22px color-mix(in srgb, currentColor 45%, transparent)' }}>
            {format ? format(shown) : fmt(shown)}
            {suffix}
          </div>
          <div className="mt-2 text-sm text-ink">{label}</div>
        </div>
      </div>
      <div className="w-px self-stretch bg-gradient-to-b from-transparent via-metal/45 to-transparent" aria-hidden="true" />
      <dl className="w-[42%] shrink-0 flex flex-col justify-center gap-4">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col">
            <dt className="order-2 mt-1 text-xs leading-snug text-ink-3">{s.label}</dt>
            <dd className="order-1 type-numeral text-[22px] leading-none text-ink">{fmt(s.value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function niceCeil(v: number) {
  if (v <= 5) return 5
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return step * p
}

/** Monotone cubic interpolation: smooth without overshooting below zero. */
function smoothPath(pts: readonly (readonly [number, number])[]) {
  if (pts.length === 0) return ''
  if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`
  const n = pts.length
  const dx: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0])
    m.push((pts[i + 1][1] - pts[i][1]) / dx[i])
  }
  const t: number[] = [m[0]]
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2)
  t.push(m[n - 2])
  let d = `M ${pts[0][0]} ${pts[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += ` C ${pts[i][0] + h} ${pts[i][1] + t[i] * h}, ${pts[i + 1][0] - h} ${pts[i + 1][1] - t[i + 1] * h}, ${pts[i + 1][0]} ${pts[i + 1][1]}`
  }
  return d
}

/* --------------------------------------------------------------------------
   Sparkline — tiny trend inside KPI tiles (decorative; the KPI states the value)
   -------------------------------------------------------------------------- */

export function Sparkline({ values, className = '' }: { values: number[]; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const W = 120
  const H = 36
  if (values.length < 2) return null
  const max = Math.max(1, ...values)
  const pts = values.map((v, i) => [(i * W) / (values.length - 1), H - 3 - (v / max) * (H - 8)] as const)
  const line = smoothPath(pts)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <AmberDefs id={id} />
      <path d={`${line} L ${W} ${H} L 0 ${H} Z`} fill={`url(#${id}-fill)`} />
      <path d={line} fill="none" stroke={`url(#${id}-stroke)`} strokeWidth={1.75} vectorEffect="non-scaling-stroke" pathLength={1} strokeDasharray="1 1" style={{ animation: 'draw 1.2s cubic-bezier(0.16,1,0.3,1) both' }} />
    </svg>
  )
}

/* --------------------------------------------------------------------------
   Bar list — magnitude per entity (stock distribution). Values are printed,
   so the bars never carry information by color alone.
   -------------------------------------------------------------------------- */

export type BarItem = { id: string; label: string; value: number; href?: string; badge?: React.ReactNode; sub?: string }

export function BarList({ items, unit = 'u.', emptyText = 'Aucune donnée' }: { items: BarItem[]; unit?: string; emptyText?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  if (items.length === 0) return <p className="text-sm text-ink-3">{emptyText}</p>
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item, idx) => {
        const pct = Math.max(item.value > 0 ? 2 : 0, (item.value / max) * 100)
        const body = (
          <>
            <div className="flex items-baseline justify-between gap-3 mb-1.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-medium text-ink">{item.label}</span>
                {item.badge}
              </span>
              <span className="type-numeral shrink-0 text-sm text-ink">
                {fmt(item.value)} <span className="text-ink-3 font-normal text-xs">{unit}</span>
              </span>
            </div>
            <div className="relative h-2 rounded-full bg-metal/15 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded-full origin-left"
                style={{
                  width: `${pct}%`,
                  background: 'linear-gradient(90deg, rgb(var(--c-accent) / 0.55), rgb(var(--c-accent)) 70%, rgb(var(--c-accent-2)))',
                  boxShadow: '0 0 12px -1px rgb(var(--c-accent) / 0.65)',
                  animation: `grow-x 900ms cubic-bezier(0.16,1,0.3,1) ${idx * 45}ms both`,
                }}
              />
            </div>
            {item.sub && <div className="mt-1 text-xs text-ink-3">{item.sub}</div>}
          </>
        )
        return (
          <li key={item.id}>
            {item.href ? (
              <Link href={item.href} className="block rounded-ctrl px-3 py-2.5 -mx-3 transition-colors hover:bg-amber/[0.06]">
                {body}
              </Link>
            ) : (
              <div className="px-0 py-2.5">{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/* --------------------------------------------------------------------------
   Ring — one proportion (e.g. reports received / expected)
   -------------------------------------------------------------------------- */

export function Ring({ value, max, size = 112, label }: { value: number; max: number; size?: number; label: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const stroke = 10
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const ratio = max > 0 ? Math.min(1, value / max) : 0
  const pct = Math.round(ratio * 100)
  const shown = useCountUp(pct)
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label} : ${value} sur ${max} (${pct} %)`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <AmberDefs id={id} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-metal))" strokeOpacity={0.18} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id}-stroke)`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * ratio} ${c}`}
          style={{ filter: 'drop-shadow(0 0 6px rgb(var(--c-accent) / 0.6))', transition: 'stroke-dasharray 1s cubic-bezier(0.16,1,0.3,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="type-numeral text-[22px] text-ink">{shown}%</span>
      </div>
    </div>
  )
}

/* --------------------------------------------------------------------------
   KPI tile — animated counter, optional sparkline
   -------------------------------------------------------------------------- */

export function Kpi({
  label,
  value,
  unit,
  icon,
  sub,
  spark,
  tone = 'default',
  delay = 0,
}: {
  label: string
  value: number
  unit?: string
  icon: IconName
  sub?: React.ReactNode
  spark?: number[]
  tone?: 'default' | 'crit' | 'ok'
  delay?: number
}) {
  const shown = useCountUp(value)
  // A "good" state shows a check, whatever the metric's own icon is.
  const shownIcon: IconName = tone === 'ok' ? 'check' : icon
  return (
    <div
      className="glass p-4 sm:p-5 animate-rise flex flex-col min-h-[104px] sm:min-h-[148px] overflow-hidden !rounded-card sm:!rounded-panel"
      data-glow=""
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] sm:text-sm leading-snug text-ink-2">{label}</span>
        {tone !== 'default' && (
          <span
            aria-hidden="true"
            className={`sm:hidden mt-1.5 w-2 h-2 shrink-0 rounded-full ${tone === 'crit' ? 'bg-crit shadow-[0_0_8px_rgb(var(--c-crit))]' : 'bg-ok shadow-[0_0_8px_rgb(var(--c-ok))]'}`}
          />
        )}
        <span className={`icon-tile !hidden sm:!inline-flex !w-9 !h-9 ${tone === 'ok' ? 'is-ok' : tone === 'crit' ? 'is-crit' : ''}`}>
          <Icon name={shownIcon} className="w-[18px] h-[18px]" />
        </span>
      </div>
      <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5">
        <span className="type-numeral text-[26px] sm:text-[34px] leading-none text-ink">{fmt(shown)}</span>
        {unit && <span className="text-xs sm:text-sm text-ink-3">{unit}</span>}
      </div>
      <div className="mt-auto pt-2 sm:pt-3 flex items-end justify-between gap-3">
        {sub && <div className="hidden sm:block text-xs text-ink-3 leading-snug">{sub}</div>}
        {spark && spark.length > 1 && <Sparkline values={spark} className="w-24 h-8 shrink-0 ml-auto" />}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------------------
   Skeletons
   -------------------------------------------------------------------------- */

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function LoadingState({ label = 'Chargement…', rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonBlock key={i} className="h-12" />
      ))}
    </div>
  )
}

export function useMounted() {
  const [m, setM] = useState(false)
  useEffect(() => setM(true), [])
  return m
}
