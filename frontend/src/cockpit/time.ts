// Hora del servidor (§1.4). created_at, closed_at, invoiced_at y el ts de
// AlertEvent son ISO SIN zona (reloj del servidor): nunca se calculan
// relativos con ellos. La fecha y la hora se muestran literales; las edades
// van en días calendario; la duración entre dos timestamps del mismo reloj
// sí vale. Los relativos solo salen de ISO CON zona (ReeferUnit.updated).

const ZONED = /(?:Z|[+-]\d{2}:\d{2})$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const CLOCK = /^\d{2}:\d{2}$/
const DAY_MS = 86_400_000

const DATE_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
})

/** true si no termina en Z ni en ±HH:MM. */
export function isNaive(s: string): boolean {
  return !ZONED.test(s.trim())
}

/** 'YYYY-MM-DD' literal (s.slice(0, 10)), o null. */
export function serverDay(s?: string | null): string | null {
  if (!s) return null
  const d = s.slice(0, 10)
  return DAY.test(d) ? d : null
}

/** 'HH:MM' literal (s.slice(11, 16)), o null. */
export function serverClock(s?: string | null): string | null {
  if (!s) return null
  const c = s.slice(11, 16)
  return CLOCK.test(c) ? c : null
}

function dayUtc(day: string): number | null {
  const [y, m, d] = day.split('-').map(Number)
  const t = Date.UTC(y, m - 1, d)
  const dt = new Date(t)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return t
}

/** 'Nov 28, 2026' desde la fecha literal (Date.UTC + timeZone UTC); '—' si falta. */
export function fmtServerDate(s?: string | null): string {
  const day = serverDay(s)
  const t = day ? dayUtc(day) : null
  return t == null ? '—' : DATE_FMT.format(new Date(t))
}

/** Días calendario entre la fecha literal y la fecha local de hoy (≥0). */
export function ageDays(s?: string | null, now = new Date()): number | null {
  const day = serverDay(s)
  const t = day ? dayUtc(day) : null
  if (t == null) return null
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.round((today - t) / DAY_MS))
}

/** 'today', '1 d', '6 d', '—' */
export function fmtAgeDays(d: number | null): string {
  if (d == null || !Number.isFinite(d)) return '—'
  return d <= 0 ? 'today' : `${d} d`
}

/** ms desde un ISO CON zona; null si es naive o inválido. */
export function tzAgoMs(s?: string | null, now = Date.now()): number | null {
  if (!s || isNaive(s)) return null
  const t = Date.parse(s)
  if (Number.isNaN(t)) return null
  return Math.max(0, now - t)
}

/** Date.parse(b) − Date.parse(a): vale porque los dos salen del mismo reloj. */
export function serverDiffMs(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null
  const ta = Date.parse(a)
  const tb = Date.parse(b)
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null
  return tb - ta
}
