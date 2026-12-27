'use client'

import { useEffect, useRef, useState } from 'react'
import { nf } from '@/lib/training'

const MARK = 'var(--color-chart)'

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** 0'dan (veya `from`) başlayan, okunaklı adımlı eksen. */
function ticks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw)!
  const lo = Math.floor(min / step) * step
  const out = [lo]
  while (out[out.length - 1] < max) out.push(Math.round((out[out.length - 1] + step) * 1e6) / 1e6)
  return out
}

export interface ChartPoint {
  label: string
  value: number
  /** İpucunda ikinci satır. */
  detail?: string
}

interface ChartProps {
  points: ChartPoint[]
  unit: string
  title: string
  height?: number
}

function Tip({ x, width, p, unit }: { x: number; width: number; p: ChartPoint; unit: string }) {
  return (
    <div
      className="absolute top-0 pointer-events-none z-10 px-3 py-2 rounded-[10px] bg-surface-elevated shadow-[0_8px_24px_rgb(0_0_0_/_0.5),inset_0_0_0_0.5px_var(--color-border-2)] whitespace-nowrap"
      style={{ left: Math.min(Math.max(x, 74), width - 74), transform: 'translateX(-50%)' }}
    >
      <p className="text-[14px] font-semibold tnum">
        {nf(p.value)} {unit}
      </p>
      <p className="text-[12px] text-fg-tertiary">{p.label}</p>
      {p.detail && <p className="text-[12px] text-fg-tertiary tnum">{p.detail}</p>}
    </div>
  )
}

const L = 40
const T = 12
const B = 26

export function BarChart({ points, unit, title, height = 220 }: ChartProps) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const ys = ticks(0, Math.max(1, ...points.map(p => p.value)))
  const top = ys[ys.length - 1]
  const ih = height - T - B
  const slot = (width - L) / Math.max(1, points.length)
  const bw = Math.min(28, slot * 0.6)
  const y = (v: number) => T + ih * (1 - v / top)
  const every = Math.ceil(points.length / Math.max(1, Math.floor((width - L) / 62)))

  return (
    <div ref={ref} className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title}>
          {ys.map(v => (
            <g key={v}>
              <line x1={L} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-border)" strokeWidth={v === 0 ? 1 : 0.5} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize={11.5} fill="var(--color-fg-tertiary)">
                {nf(v)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const cx = L + slot * (i + 0.5)
            const h = Math.max(0, y(0) - y(p.value))
            const r = Math.min(4, h)
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                <rect x={cx - slot / 2} y={0} width={slot} height={height} fill="transparent" />
                {h > 0 && (
                  <path
                    d={`M${cx - bw / 2},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z`}
                    fill={MARK}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                  />
                )}
                {(points.length - 1 - i) % every === 0 && (
                  <text x={cx} y={height - 6} textAnchor="middle" fontSize={11.5} fill="var(--color-fg-tertiary)">
                    {p.label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {hover !== null && points[hover] && (
        <Tip x={L + slot * (hover + 0.5)} width={width} p={points[hover]} unit={unit} />
      )}
    </div>
  )
}

export function LineChart({ points, unit, title, height = 260 }: ChartProps) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const vals = points.map(p => p.value)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const pad = (hi - lo || hi * 0.1 || 1) * 0.15
  const ys = ticks(Math.max(0, lo - pad), hi + pad)
  const [y0, y1] = [ys[0], ys[ys.length - 1]]
  const ih = height - T - B
  const iw = width - L - 34
  const x = (i: number) => L + 12 + (points.length === 1 ? iw / 2 : (iw * i) / (points.length - 1))
  const y = (v: number) => T + ih * (1 - (v - y0) / (y1 - y0))
  const every = Math.ceil(points.length / Math.max(1, Math.floor(iw / 70)))

  return (
    <div
      ref={ref}
      className="relative"
      style={{ height }}
      onMouseLeave={() => setHover(null)}
      onMouseMove={e => {
        const px = e.clientX - e.currentTarget.getBoundingClientRect().left
        const i = points.length === 1 ? 0 : Math.round(((px - L - 12) / iw) * (points.length - 1))
        setHover(Math.max(0, Math.min(points.length - 1, i)))
      }}
    >
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title}>
          {ys.map(v => (
            <g key={v}>
              <line x1={L} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-border)" strokeWidth={0.5} />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize={11.5} fill="var(--color-fg-tertiary)">
                {nf(v)}
              </text>
            </g>
          ))}
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={height - B} stroke="var(--color-border-2)" />
          )}
          <polyline
            points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
            fill="none"
            stroke={MARK}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {points.map((p, i) => (
            <g key={i}>
              {(points.length <= 30 || i === hover) && (
                <circle cx={x(i)} cy={y(p.value)} r={i === hover ? 6 : 4.5} fill={MARK} stroke="var(--color-bg)" strokeWidth={2} />
              )}
              {(points.length - 1 - i) % every === 0 && (
                <text x={x(i)} y={height - 6} textAnchor="middle" fontSize={11.5} fill="var(--color-fg-tertiary)">
                  {p.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      )}
      {hover !== null && points[hover] && (
        <Tip x={x(hover)} width={width} p={points[hover]} unit={unit} />
      )}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex p-1 rounded-[11px] bg-surface-3">
      {options.map(([id, text]) => (
        <button
          key={id}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`h-7 px-3 rounded-[8px] text-[13px] font-semibold transition-colors ${
            value === id ? 'bg-fg text-bg' : 'text-fg-secondary hover:text-fg'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
