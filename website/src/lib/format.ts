// Formatos de datos US en AMBOS idiomas (Intl 'en-US'): el sitio en español
// también muestra $1,284.50 · 48.6°F · 305,800 mi · 2:14 a.m. (spec §8.1).
// Signo menos verdadero U+2212 en temperaturas, deltas y negativos.
// Uso:
//   import { fmtUSD, fmtInt, fmtTemp, fmtDelta, fmtClock } from '../lib/format'
//   fmtUSD(1284.5)                 // '$1,284.50'  (centavos solo si hacen falta)
//   fmtUSD(300)                    // '$300'
//   fmtUSD(300, { cents: true })   // '$300.00'   (forzar centavos)
//   fmtUSD(1284.5, { cents: false })// '$1,285'    (forzar entero)
//   fmtInt(305800)                 // '305,800'
//   fmtTemp(48.6) / fmtTemp(-9.4)  // '48.6°F' / '−9.4°F'
//   fmtDelta(14.6) / fmtDelta(-2)  // '+14.6°' / '−2.0°'
//   fmtClock(8047)                 // '2:14 a.m.'   (segundos desde medianoche)
//   fmtClock(8047, { seconds: true }) // '2:14:07 a.m.'
// Sin imports y TS "borrable": importable desde node:test con extensión .ts.

export const MINUS = '−'

const int0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const usd0 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
const usd2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const one = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Redondeo a n decimales que nunca devuelve −0. */
function round(n: number, decimals: number): number {
  const f = 10 ** decimals
  const r = Math.round(n * f) / f
  return r === 0 ? 0 : r
}

function safe(n: number): number {
  return Number.isFinite(n) ? n : 0
}

/** '$1,284.50' | '$300'. Sin opts: centavos solo si el valor no es entero. */
export function fmtUSD(n: number, opts?: { cents?: boolean }): string {
  const v = round(safe(n), 2)
  const cents = opts?.cents ?? !Number.isInteger(v)
  const abs = cents ? Math.abs(v) : round(Math.abs(v), 0)
  const body = cents ? usd2.format(abs) : usd0.format(abs)
  return `${v < 0 && abs !== 0 ? MINUS : ''}$${body}`
}

/** '305,800' (redondea al entero). */
export function fmtInt(n: number): string {
  const v = round(safe(n), 0)
  return `${v < 0 ? MINUS : ''}${int0.format(Math.abs(v))}`
}

/** '48.6°F' | '−9.4°F' (un decimal siempre). */
export function fmtTemp(f: number): string {
  const v = round(safe(f), 1)
  return `${v < 0 ? MINUS : ''}${one.format(Math.abs(v))}°F`
}

/** '+14.6°' | '−2.0°' (cero => '+0.0°'). */
export function fmtDelta(d: number): string {
  const v = round(safe(d), 1)
  return `${v < 0 ? MINUS : '+'}${one.format(Math.abs(v))}°`
}

/** Segundos desde medianoche -> reloj de 12 h estilo AP: 8047 -> '2:14 a.m.'.
 *  Envuelve cada 24 h; 0 -> '12:00 a.m.', 43200 -> '12:00 p.m.'. */
export function fmtClock(totalSeconds: number, opts?: { seconds?: boolean }): string {
  const day = 24 * 3600
  const t = ((Math.floor(safe(totalSeconds)) % day) + day) % day
  const h24 = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  const mer = h24 < 12 ? 'a.m.' : 'p.m.'
  const mm = String(m).padStart(2, '0')
  const ss = opts?.seconds ? `:${String(s).padStart(2, '0')}` : ''
  return `${h12}:${mm}${ss} ${mer}`
}
