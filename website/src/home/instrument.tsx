// Primitivos de instrumento (StatCard/StatCluster del DS) en tema CLARO (spec §7.5).
// API idéntica a la versión dark: TONES, Tone, useCountUp, Gauge, Cluster, Pill (+ kinds nuevos).
// Placa de instrumento clara (bg-panel = blanco), colores SOLO por tokens (sin hex).
// Uso:
//   <Cluster className="grid-cols-2 lg:grid-cols-4">
//     <Gauge label="Units in production" countTo={430} sub="140 trucks · 290 trailers" tone="info" progress={0.78} />
//     <Gauge label="Invoice scan" value="~3 s" tone="accent" progress={0.14} />
//   </Cluster>
//   <Pill kind="reefer" />  <Pill kind="high" />  <Pill kind="low">LOW</Pill>
// Las labels de Pill son UI de producto (inglés mientras FLAGS.productUiEs sea false).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useInView } from 'motion/react'
import { useReducedEffects } from '../components/effects'

const TICKS = 22

export const TONES = {
  neutral: { led: 'var(--color-control)', tick: 'var(--color-control)', glow: false },
  danger: { led: 'var(--color-gauge-danger)', tick: 'var(--color-gauge-danger)', glow: false },
  ok: { led: 'var(--color-gauge-ok)', tick: 'var(--color-gauge-ok)', glow: false },
  warn: { led: 'var(--color-gauge-warn)', tick: 'var(--color-gauge-warn)', glow: false },
  info: { led: 'var(--color-gauge-info)', tick: 'var(--color-gauge-info)', glow: false },
  accent: { led: 'var(--color-brand)', tick: 'var(--color-brand)', glow: false },
} as const
export type Tone = keyof typeof TONES

// Cuenta 0 -> target con ease-out cúbico cuando `active` pasa a true.
export function useCountUp(target: number, active: boolean, duration = 1400) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!active) return
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / duration)
      setV(target * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [active, target, duration])
  return v
}

export function Gauge({
  label,
  value,
  countTo,
  decimals = 0,
  suffix = '',
  sub,
  tone = 'neutral',
  progress,
}: {
  label: string
  value?: string
  countTo?: number
  decimals?: number
  suffix?: string
  sub?: string
  tone?: Tone
  progress?: number
}) {
  const t = TONES[tone]
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.5 })
  const reduced = useReducedEffects()
  const active = inView || reduced
  const n = useCountUp(countTo ?? 0, active && !reduced)
  const shown = countTo != null ? (reduced ? countTo : n).toFixed(decimals) + suffix : value
  const lit = progress == null ? 0 : Math.round(Math.min(1, Math.max(0, progress)) * TICKS)

  return (
    <div ref={ref} className="flex min-w-0 flex-col bg-panel px-5 pb-3.5 pt-4">
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-label uppercase text-faint">{label}</span>
        <span aria-hidden="true" className="h-[7px] w-[7px] flex-none rounded-full" style={{ background: t.led }} />
      </span>
      <span className="mt-2 font-display text-[1.75rem] font-bold leading-[1.05] tracking-[-0.02em] text-ink tnum">
        {shown}
      </span>
      {sub != null && <span className="mt-1.5 font-mono text-[11px] text-muted">{sub}</span>}
      {/* Riel: 22 ticks de 2 px; encendido = scaleY 0.7→1 + capa de color por opacity (sin animar height). */}
      <span aria-hidden="true" className="mt-auto flex items-end gap-[4px] pt-3">
        {Array.from({ length: TICKS }, (_, i) => {
          const on = active && i < lit
          const delay = reduced ? '0ms' : `${i * 45 + 300}ms`
          return (
            <span
              key={i}
              className="relative h-[10px] w-[2px] flex-none origin-bottom rounded-[1px] transition-transform duration-300"
              style={{
                background: 'var(--color-surface-3)',
                transform: on ? 'scaleY(1)' : 'scaleY(0.7)',
                transitionDelay: delay,
              }}
            >
              <span
                className="absolute inset-0 rounded-[inherit] transition-opacity duration-300"
                style={{ background: t.tick, opacity: on ? 1 : 0, transitionDelay: delay }}
              />
            </span>
          )
        })}
      </span>
    </div>
  )
}

// El panel de instrumentos: funde gauges en UNA sola placa con divisores hairline
// (bg-line vía gap-px). Nunca tiles sueltos en grilla.
export function Cluster({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`grid gap-px overflow-hidden rounded-card border border-line-strong bg-line ${className}`}>
      {children}
    </div>
  )
}

// StatusPill del DS: tinte 10 % sobre BLANCO (los contrastes de §4.3 se calcularon así).
const OK = 'bg-gauge-ok/10 text-ok-ink'
const INFO = 'bg-gauge-info/10 text-info-ink'
const DANGER = 'bg-gauge-danger/10 text-danger-ink'
const WARN = 'bg-heat-warm/10 text-warn-ink'
const ALARM = 'bg-brand-soft text-brand-deep'
const NEUTRAL = 'bg-surface-2 text-muted'

const PILL_TONES = {
  safe: { cls: OK, label: 'SAFE' },
  ok: { cls: OK, label: 'OK' },
  ready: { cls: OK, label: 'READY' },
  completed: { cls: OK, label: 'COMPLETED' },
  resolved: { cls: INFO, label: 'RESOLVED' },
  assigned: { cls: INFO, label: 'ASSIGNED' },
  progress: { cls: INFO, label: 'IN PROGRESS' },
  unsafe: { cls: DANGER, label: 'UNSAFE' },
  overdue: { cls: DANGER, label: 'OVERDUE' },
  open: { cls: WARN, label: 'OPEN' },
  low: { cls: WARN, label: 'LOW' },
  upcoming: { cls: WARN, label: 'UPCOMING' },
  alarm: { cls: ALARM, label: 'ALARM' },
  high: { cls: ALARM, label: 'HIGH' },
  draft: { cls: NEUTRAL, label: 'DRAFT' },
  normal: { cls: NEUTRAL, label: 'NORMAL' },
  reefer: { cls: 'bg-brand text-white', label: 'FROM REEFER FAULT' },
} as const

export type PillKind = keyof typeof PILL_TONES

export function Pill({ kind, children, className = '' }: { kind: PillKind; children?: ReactNode; className?: string }) {
  const t = PILL_TONES[kind]
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-[9px] py-[3px] text-[11.5px] font-bold tracking-[0.02em] ${t.cls} ${className}`}
    >
      {children ?? t.label}
    </span>
  )
}
