// Formato de números, temperaturas, duraciones y CSV (§2.9). Funciones puras.
// Los negativos usan el signo menos tipográfico (U+2212), nunca el guion.

export const MINUS = '\u2212'

const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const MONEY = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
})
const MONEY0 = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0,
})

// Sin "−0": lo que redondea a cero se muestra sin signo.
function signed(fmt: Intl.NumberFormat, n: number, step: number): string {
  if (!Number.isFinite(n)) return '—'
  const r = Math.round(n / step) * step
  return fmt.format(r === 0 ? 0 : r).replace('-', MINUS)
}

/** '$1,240.00' */
export function fmtMoney(n: number): string {
  return signed(MONEY, n, 0.01)
}

/** '$1,240' */
export function fmtMoney0(n: number): string {
  return signed(MONEY0, n, 1)
}

/** '1,240' */
export function fmtInt(n: number): string {
  return signed(INT, n, 1)
}

/** '34.0°F', '−4.2°F', '—' */
export function fmtTemp(f: number | null | undefined, digits = 1): string {
  if (f == null || !Number.isFinite(f)) return '—'
  let s = f.toFixed(digits)
  if (Number(s) === 0) s = (0).toFixed(digits)
  return s.replace('-', MINUS) + '°F'
}

/** '+14.6°', '−3.0°', '0.0°', '—' */
export function fmtDelta(d: number | null | undefined): string {
  if (d == null || !Number.isFinite(d)) return '—'
  const s = Math.abs(d).toFixed(1)
  if (Number(s) === 0) return '0.0°'
  return (d > 0 ? '+' : MINUS) + s + '°'
}

/** '1,250 mi' */
export function fmtMiles(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${fmtInt(n)} mi`
}

/** '<1m', '42m', '5h 10m', '2 d 4 h', '—' */
export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  const min = Math.floor(ms / 60_000)
  if (min < 1) return '<1m'
  if (min < 60) return `${min}m`
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`
  const d = Math.floor(h / 24)
  const hh = h % 24
  return hh ? `${d} d ${hh} h` : `${d} d`
}

/** 'just now' (<10 s), '40 s ago', '6 min ago', '3 h ago', '2 d ago' */
export function fmtAgo(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  if (ms < 10_000) return 'just now'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s} s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  return `${Math.floor(h / 24)} d ago`
}

/** '1 fault', '3 faults' */
export function plural(n: number, one: string, many?: string): string {
  return `${fmtInt(n)} ${n === 1 ? one : (many ?? one + 's')}`
}

/**
 * CSV con el mismo formato que el exportCsv de Cold Chain: cada celda entre
 * comillas (duplicadas adentro), separador ',', filas con '\n', BOM al
 * principio y text/csv;charset=utf-8. null/undefined → ''.
 */
export function downloadCsv(
  filename: string,
  header: string[],
  rows: (string | number | null | undefined)[][],
): void {
  const csv = [header, ...rows]
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
