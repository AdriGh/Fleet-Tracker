// Geometría pura del gráfico de 24 h y de las sparklines (§3.3). Eje X por
// tiempo real (points[].time viene con zona); eje Y = setpoint ± max(6,
// |desvío máx| + 1) °F. Los tramos con |return − setpoint| > 5 se calculan
// interpolando, para repintar solo la parte que está fuera de banda.
import type { ReeferPoint } from '../../api'
import { fmtTemp, plural } from '../../cockpit/format'

export const DAY_MS = 24 * 3_600_000
export const BAND_F = 2
export const OUT_F = 5
const MIN_HALF_F = 6
const MIN_GAP_MS = 20 * 60_000

export interface Pt { t: number; ret: number | null; sp: number | null; sup: number | null }

const num = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : v)

/** Puntos con hora válida dentro de [from, to], en orden. */
export function toPts(points: ReeferPoint[] | undefined, from: number, to: number): Pt[] {
  return (points ?? [])
    .map((p) => ({ t: Date.parse(p.time), ret: num(p.return_f), sp: num(p.setpoint_f), sup: num(p.supply_f) }))
    .filter((p) => Number.isFinite(p.t) && p.t >= from && p.t <= to)
    .sort((a, b) => a.t - b.t)
}

/** Más de esto entre dos lecturas es un hueco: la línea se corta. */
export function gapLimit(pts: Pt[]): number {
  const dts: number[] = []
  for (let i = 1; i < pts.length; i++) dts.push(pts[i].t - pts[i - 1].t)
  if (dts.length === 0) return Infinity
  dts.sort((a, b) => a - b)
  const median = dts[Math.floor(dts.length / 2)]
  return Math.max(median * 2.5, MIN_GAP_MS)
}

/** Dominio Y centrado en el setpoint más reciente; todo lo dibujado entra. */
export function yDomain(pts: Pt[], fallbackSp: number | null): { lo: number; hi: number; center: number } | null {
  let center: number | null = null
  for (let i = pts.length - 1; i >= 0 && center == null; i--) center = pts[i].sp
  center ??= fallbackSp
  if (center == null) {
    const rets = pts.map((p) => p.ret).filter((v): v is number => v != null)
    if (rets.length === 0) return null
    center = rets.reduce((a, b) => a + b, 0) / rets.length
  }
  let half = MIN_HALF_F
  for (const p of pts) {
    if (p.ret != null && p.sp != null) half = Math.max(half, Math.abs(p.ret - p.sp) + 1)
    for (const v of [p.ret, p.sp, p.sup]) if (v != null) half = Math.max(half, Math.abs(v - center) + 0.5)
  }
  return { lo: center - half, hi: center + half, center }
}

export type Scale = (v: number) => number

export function linear(d0: number, d1: number, r0: number, r1: number): Scale {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  return (v) => r0 + (v - d0) * k
}

const f1 = (v: number) => Math.round(v * 10) / 10

/** Path "M…L…" de una serie, cortado en huecos y en lecturas nulas. */
export function linePath(pts: Pt[], key: 'ret' | 'sp' | 'sup', x: Scale, y: Scale, gap: number): string {
  let d = ''
  let prev: Pt | null = null
  for (const p of pts) {
    const v = p[key]
    if (v == null) { prev = null; continue }
    d += `${prev && p.t - prev.t <= gap ? 'L' : 'M'}${f1(x(p.t))} ${f1(y(v))}`
    prev = p
  }
  return d
}

/** Banda ±2 °F alrededor del setpoint (un polígono por tramo continuo). */
export function bandPath(pts: Pt[], x: Scale, y: Scale, gap: number): string {
  let d = ''
  let run: Pt[] = []
  const flush = () => {
    if (run.length >= 2) {
      const top = run.map((p) => `${f1(x(p.t))} ${f1(y(p.sp! + BAND_F))}`)
      const bottom = [...run].reverse().map((p) => `${f1(x(p.t))} ${f1(y(p.sp! - BAND_F))}`)
      d += `M${top.join('L')}L${bottom.join('L')}Z`
    }
    run = []
  }
  for (const p of pts) {
    if (p.sp == null) { flush(); continue }
    if (run.length && p.t - run[run.length - 1].t > gap) flush()
    run.push(p)
  }
  flush()
  return d
}

type Interval = { t0: number; r0: number; t1: number; r1: number }

/** Partes de la línea de return con |return − setpoint| > 5 (interpoladas). */
export function excursions(pts: Pt[], gap: number): { segments: Interval[]; dots: Pt[]; count: number } {
  const segments: Interval[] = []
  const dots: Pt[] = []
  const devAt = (p: Pt) => (p.ret != null && p.sp != null ? p.ret - p.sp : null)
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const da = devAt(a)
    const b = pts[i + 1]
    const db = b ? devAt(b) : null
    const linked = b != null && da != null && db != null && b.t - a.t <= gap
    if (!linked) {
      // Lectura aislada fuera de banda: un punto, para que no se pierda.
      const prev = pts[i - 1]
      const dp = prev ? devAt(prev) : null
      const linkedPrev = prev != null && dp != null && da != null && a.t - prev.t <= gap
      if (da != null && Math.abs(da) > OUT_F && !linkedPrev) dots.push(a)
      continue
    }
    for (const sign of [1, -1]) {
      const sa = sign * da!
      const sb = sign * db!
      if (sa <= OUT_F && sb <= OUT_F) continue
      const cross = (OUT_F - sa) / (sb - sa)
      const s0 = sa > OUT_F ? 0 : cross
      const s1 = sb > OUT_F ? 1 : cross
      if (s1 <= s0) continue
      const at = (s: number) => ({ t: a.t + s * (b.t - a.t), r: a.ret! + s * (b.ret! - a.ret!) })
      const p0 = at(s0)
      const p1 = at(s1)
      segments.push({ t0: p0.t, r0: p0.r, t1: p1.t, r1: p1.r })
    }
  }
  // Una excursión = intervalos que se tocan, más los puntos aislados.
  const sorted = [...segments].sort((m, n) => m.t0 - n.t0)
  let count = dots.length
  let end = -Infinity
  for (const s of sorted) {
    if (s.t0 > end) count += 1
    end = Math.max(end, s.t1)
  }
  return { segments, dots, count }
}

export function excursionPath(segments: Interval[], x: Scale, y: Scale): string {
  return segments.map((s) => `M${f1(x(s.t0))} ${f1(y(s.r0))}L${f1(x(s.t1))} ${f1(y(s.r1))}`).join('')
}

/** Marcas a las 00/06/12/18 h locales dentro de [from, to]. */
export function sixHourTicks(from: number, to: number): number[] {
  const d = new Date(from)
  d.setMinutes(0, 0, 0)
  for (let guard = 0; guard < 30 && (d.getTime() < from || d.getHours() % 6 !== 0); guard++) {
    d.setHours(d.getHours() + 1)
  }
  const out: number[] = []
  for (let guard = 0; guard < 8 && d.getTime() <= to; guard++) {
    out.push(d.getTime())
    d.setHours(d.getHours() + 6)
  }
  return out
}

/** 'HH:MM' en la hora local del navegador (el instante viene con zona). */
export function clock(t: number): string {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** "Return air last 24 h: min 33.1°F, max 48.6°F, 2 excursions" */
export function chartSummary(pts: Pt[], count: number): string {
  const rets = pts.map((p) => p.ret).filter((v): v is number => v != null)
  if (rets.length === 0) return 'Return air last 24 h: no readings'
  return `Return air last 24 h: min ${fmtTemp(Math.min(...rets))}, max ${fmtTemp(Math.max(...rets))}, ${plural(count, 'excursion')}`
}

/** "14:20 · Return 48.6°F · SP 34.0°F" */
export function cursorText(p: Pt): string {
  return `${clock(p.t)} · Return ${fmtTemp(p.ret)} · SP ${fmtTemp(p.sp)}`
}

/** Índice del punto más cercano a `t` (los puntos están ordenados). */
export function nearest(pts: Pt[], t: number): number {
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < pts.length; i++) {
    const d = Math.abs(pts[i].t - t)
    if (d < bestD) { best = i; bestD = d }
  }
  return best
}
