import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { ReeferUnit } from '../../api'
import { Btn } from '../../components/cockpit'
import { fmtTemp } from '../../cockpit/format'
import { useNow } from '../../cockpit/hooks'
import {
  DAY_MS, bandPath, chartSummary, clock, cursorText, excursionPath, excursions, gapLimit,
  linePath, linear, nearest, sixHourTicks, toPts, yDomain,
} from './chart'
import { useReeferHistory } from './history'

const H = 180
const M = { l: 44, r: 10, t: 8, b: 22 }

/**
 * Return air de las últimas 24 h (§5.3): eje X por tiempo real, banda ±2 °F
 * en --ok-bg, setpoint punteado, return en --chart-line con área, supply
 * tenue y solo los tramos fuera de banda (|desvío| > 5) en --red-ink.
 * ←/→/Home/End mueven un cursor; Esc lo quita.
 */
export function ReeferChart24h({ unit }: { unit: ReeferUnit }) {
  const { q, retry } = useReeferHistory(unit.id, true)
  const now = useNow(60_000)
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [cursor, setCursor] = useState<number | null>(null)
  const [live, setLive] = useState('')

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect.width ?? 0)
      setWidth((prev) => (prev === w ? prev : w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const raw = q.data?.points
  const model = useMemo(() => {
    let maxT = -Infinity
    for (const p of raw ?? []) {
      const t = Date.parse(p.time)
      if (Number.isFinite(t)) maxT = Math.max(maxT, t)
    }
    const to = Math.max(now, maxT)
    const from = to - DAY_MS
    const pts = toPts(raw, from, to)
    const gap = gapLimit(pts)
    const exc = excursions(pts, gap)
    return { from, to, pts, gap, exc, domain: yDomain(pts, unit.setpoint_f) }
  }, [raw, now, unit.setpoint_f])

  const { from, to, pts, gap, exc, domain } = model
  const readings = pts.filter((p) => p.ret != null).length
  const ci = cursor != null && cursor < pts.length ? cursor : null

  let body: ReactNode = null
  if (q.isPending) {
    body = <span className="ck-skel cc-chart-skel" />
  } else if (q.isError && !q.data) {
    body = (
      <div className="cc-chart-state" role="status">
        <p>Couldn’t load the 24 h history.</p>
        <Btn size="sm" onClick={retry}>Try again</Btn>
      </div>
    )
  } else if (readings < 2 || !domain) {
    body = <div className="cc-chart-state" role="status"><p>No readings in the last 24 h.</p></div>
  } else if (width > 0) {
    const w = width
    const x = linear(from, to, M.l, w - M.r)
    const y = linear(domain.lo, domain.hi, H - M.b, M.t)
    const xTicks = sixHourTicks(from, to)
    const yTicks = [domain.hi, domain.center, domain.lo]
    const cp = ci != null ? pts[ci] : null

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      const last = pts.length - 1
      let next: number | null
      switch (e.key) {
        case 'ArrowLeft': next = ci == null ? last : Math.max(0, ci - 1); break
        case 'ArrowRight': next = ci == null ? 0 : Math.min(last, ci + 1); break
        case 'Home': next = 0; break
        case 'End': next = last; break
        case 'Escape':
          if (ci == null) return
          next = null
          break
        default: return
      }
      e.preventDefault()
      e.stopPropagation()
      setCursor(next)
      setLive(next == null ? '' : cursorText(pts[next]))
    }
    const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const ratio = (e.clientX - rect.left - M.l) / Math.max(1, w - M.l - M.r)
      const i = nearest(pts, from + Math.min(1, Math.max(0, ratio)) * (to - from))
      setCursor((prev) => (prev === i ? prev : i))
    }

    body = (
      <>
        <div
          className="cc-chart-plot"
          role="img"
          aria-label={chartSummary(pts, exc.count)}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setCursor(null)}
          onBlur={() => setLive('')}
        >
          <svg className="cc-chart-svg" width={w} height={H} viewBox={`0 0 ${w} ${H}`}
            aria-hidden="true" focusable="false">
            <g className="cc-chart-grid">
              {xTicks.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={M.t} y2={H - M.b} />)}
              <line x1={M.l} x2={w - M.r} y1={H - M.b} y2={H - M.b} />
            </g>
            <path className="cc-chart-band" d={bandPath(pts, x, y, gap)} />
            <path className="cc-chart-sp" d={linePath(pts, 'sp', x, y, gap)} />
            <path className="cc-chart-sup" d={linePath(pts, 'sup', x, y, gap)} />
            <path className="cc-chart-ret" d={linePath(pts, 'ret', x, y, gap)} />
            <path className="cc-chart-exc" d={excursionPath(exc.segments, x, y)} />
            {exc.dots.map((p) => <circle key={p.t} className="cc-chart-exc-dot" cx={x(p.t)} cy={y(p.ret!)} r={2.5} />)}
            {cp && (
              <g className="cc-chart-cursor">
                <line x1={x(cp.t)} x2={x(cp.t)} y1={M.t} y2={H - M.b} />
                {cp.ret != null && <circle cx={x(cp.t)} cy={y(cp.ret)} r={3.5} />}
              </g>
            )}
            <g className="cc-chart-axis">
              {xTicks.map((t) => (
                <text key={t} x={x(t)} y={H - 6} textAnchor="middle">{clock(t)}</text>
              ))}
              {yTicks.map((v, i) => (
                <text key={i} x={M.l - 8} y={y(v) + (i === 0 ? 9 : i === 2 ? -3 : 3.5)} textAnchor="end">
                  {fmtTemp(v, 0)}
                </text>
              ))}
            </g>
          </svg>
        </div>
        <p className="cc-chart-read" aria-hidden="true">{cp ? cursorText(cp) : ' '}</p>
        <p className="sr-only" aria-live="polite">{live}</p>
        <details className="cc-readings">
          <summary>Show readings</summary>
          <div className="cc-readings-wrap">
            <table className="ck-table cc-readings-table">
              <caption className="sr-only">Readings, last 24 h</caption>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col" className="center">Setpoint</th>
                  <th scope="col" className="center">Return</th>
                  <th scope="col" className="center">Supply</th>
                </tr>
              </thead>
              <tbody>
                {[...pts].reverse().map((p) => (
                  <tr key={p.t}>
                    <td>{clock(p.t)}</td>
                    <td className="center">{fmtTemp(p.sp)}</td>
                    <td className="center">{fmtTemp(p.ret)}</td>
                    <td className="center">{fmtTemp(p.sup)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </>
    )
  }

  return (
    <div className="cc-chart">
      <div className="cc-chart-head">
        <span className="cc-key cc-key--ret">Return</span>
        <span className="cc-key cc-key--sup">Supply</span>
        <span className="cc-key cc-key--sp">Setpoint ±2°F</span>
        {q.data?.demo && <span className="cc-chart-demo">Demo history</span>}
      </div>
      <div ref={boxRef} className="cc-chart-box">{body}</div>
    </div>
  )
}
