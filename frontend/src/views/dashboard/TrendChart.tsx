// Gráfico de 14 días (§4.4.1): port de drawChart de la maqueta, variantes
// hero (área con grilla y etiquetas) y spark (línea chica). El SVG va en
// position: absolute: el alto lo da el layout y nunca sostiene la fila.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { fmtInt } from '../../cockpit/format'
import { announce } from './dashData'

type TrendChartProps = {
  values: number[]
  variant: 'hero' | 'spark'
  /** Lo que se cuenta, para el nombre accesible: "{label} per day, last 14 days…" */
  label: string
  className?: string
}

const dayLabel = (i: number, n: number) => {
  const ago = n - 1 - i
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : `${ago} days ago`
}
const niceMax = (v: number, step: number) => Math.max(step, Math.ceil(v / step) * step)
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

const PAD = {
  hero: { l: 26, r: 30, t: 10, b: 24 },
  spark: { l: 2, r: 8, t: 8, b: 22 },
} as const

export function TrendChart({ values, variant, label, className }: TrendChartProps) {
  const figRef = useRef<HTMLElement>(null)
  const startRef = useRef<SVGTextElement>(null)
  const midRef = useRef<SVGTextElement>(null)
  const endRef = useRef<SVGTextElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [active, setActive] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const [midOk, setMidOk] = useState(true)

  const hero = variant === 'hero'
  const n = values.length
  const W = size.w
  const H = size.h
  const drawable = W >= 40 && H >= 30 && n >= 2

  // Tamaño real de la figura (ResizeObserver): se redibuja solo si cambia.
  useLayoutEffect(() => {
    const el = figRef.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.clientWidth)
      const h = Math.round(el.clientHeight)
      setSize((s) => (Math.abs(s.w - w) < 1 && Math.abs(s.h - h) < 1 ? s : { w, h }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Gráfico angosto: si "7 days ago" choca con una vecina, se oculta.
  useLayoutEffect(() => {
    const a = startRef.current
    const m = midRef.current
    const b = endRef.current
    if (!a || !m || !b) return
    const A = a.getBBox()
    const M = m.getBBox()
    const B = b.getBBox()
    setMidOk(!(M.x < A.x + A.width + 8 || M.x + M.width > B.x - 8))
  }, [W, H, hero, drawable])

  const peak = n ? Math.max(0, ...values) : 0
  const last = n ? values[n - 1] : 0
  const name = `${label} per day, last ${n} days. Today ${fmtInt(last)}, peak ${fmtInt(peak)}. `
    + `Oldest to today: ${values.map((v) => fmtInt(v)).join(', ')}. Use the arrow keys to read each day.`

  const pad = PAD[variant]
  // Serie toda en 0: sin escala inventada (solo el 0) y una línea que lo dice.
  const flat = hero && peak === 0
  const max = hero ? (flat ? 1 : niceMax(peak, 4)) : Math.max(1, peak)
  const ticks = flat ? [0] : [0, max / 2, max]
  const x = (i: number) => pad.l + (W - pad.l - pad.r) * (i / Math.max(1, n - 1))
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max)

  const show = (i: number | null, speak = false) => {
    setActive(i)
    if (speak && i != null) announce(`${dayLabel(i, n)}: ${fmtInt(values[i])}`)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (n < 2) return
    const cur = active ?? n - 1
    let i: number
    if (e.key === 'ArrowLeft') i = Math.max(0, cur - 1)
    else if (e.key === 'ArrowRight') i = Math.min(n - 1, cur + 1)
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = n - 1
    else return
    e.preventDefault()
    show(i, true)
  }
  const idxAt = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const step = (W - pad.l - pad.r) / Math.max(1, n - 1)
    return clamp(Math.round((e.clientX - r.left - pad.l) / step), 0, n - 1)
  }

  let svg = null
  let tip = null
  if (drawable) {
    const pts = values.map((v, i) => [x(i), y(v)] as const)
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
    const base = y(0)
    const area = `${line} L${x(n - 1).toFixed(1)} ${base} L${x(0).toFixed(1)} ${base} Z`
    const lp = pts[n - 1]
    const ap = active != null ? pts[active] : null
    svg = (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        aria-hidden="true"
        focusable="false"
        onPointerMove={(e) => show(idxAt(e))}
        onPointerLeave={() => { if (!focused) show(null) }}
      >
        {hero ? (
          <>
            {ticks.map((t) => {
              const yy = Math.round(y(t)) + 0.5
              return (
                <g key={t}>
                  <line className={t === 0 ? 'dsh-c-axis' : 'dsh-c-grid'} x1={pad.l} x2={W - pad.r + 6} y1={yy} y2={yy} />
                  <text className="dsh-c-ylab" x={pad.l - 8} y={yy + 4} textAnchor="end">{t}</text>
                </g>
              )
            })}
            <text ref={startRef} className="dsh-c-xlab" x={x(0)} y={H - 4} textAnchor="start">{n - 1} days ago</text>
            <text
              ref={midRef}
              className="dsh-c-xlab"
              x={x(Math.max(0, n - 8))}
              y={H - 4}
              textAnchor="middle"
              visibility={midOk ? undefined : 'hidden'}
            >
              7 days ago
            </text>
            <text ref={endRef} className="dsh-c-xlab" x={W - pad.r + 6} y={H - 4} textAnchor="end">Today</text>
            {flat && (
              <text
                className="dsh-c-empty"
                x={(pad.l + W - pad.r) / 2}
                y={pad.t + (H - pad.t - pad.b) / 2}
                textAnchor="middle"
                dominantBaseline="middle"
              >
                No {label.toLowerCase()} in the last {n} days
              </text>
            )}
          </>
        ) : (
          <>
            <line className="dsh-c-axis" x1={x(0)} x2={W - 2} y1={Math.round(base) + 0.5} y2={Math.round(base) + 0.5} />
            <text className="dsh-c-xlab" x={x(0)} y={H - 4} textAnchor="start">Last {n} days</text>
            <text className="dsh-c-xlab" x={W - 2} y={H - 4} textAnchor="end">Today</text>
          </>
        )}
        <path className="dsh-c-area" d={area} />
        <path className="dsh-c-line" d={line} />
        {ap && (
          <line className="dsh-c-cross" x1={ap[0]} x2={ap[0]} y1={pad.t} y2={base} />
        )}
        {ap && active !== n - 1 && <circle className="dsh-c-hover" r={4} cx={ap[0]} cy={ap[1]} />}
        <circle className="dsh-c-today" cx={lp[0].toFixed(1)} cy={lp[1].toFixed(1)} r={hero ? 5 : 4.5} />
        {hero && (
          <text className="dsh-c-val" x={(lp[0] + 10).toFixed(1)} y={(lp[1] + 4.5).toFixed(1)}>{fmtInt(last)}</text>
        )}
        <rect className="dsh-c-hit" x={0} y={0} width={W} height={H} />
      </svg>
    )
    if (ap && active != null) {
      tip = (
        <div className="dsh-chart-tip" style={{ left: `${clamp(ap[0], 40, W - 40)}px`, top: `${ap[1]}px` }}>
          <strong>{fmtInt(values[active])}</strong>
          {dayLabel(active, n)}
        </div>
      )
    }
  }

  return (
    <figure
      ref={figRef}
      className={`dsh-chart dsh-chart--${variant}${className ? ' ' + className : ''}`}
      role="img"
      tabIndex={0}
      aria-label={name}
      onKeyDown={onKeyDown}
      onFocus={() => { setFocused(true); show(active ?? n - 1) }}
      onBlur={() => { setFocused(false); show(null) }}
    >
      {svg}
      {tip}
    </figure>
  )
}
