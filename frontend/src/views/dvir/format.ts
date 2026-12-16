// Textos y fechas del registro DVIR (lista, detalle, hoja impresa, perfil).
// Las horas del DVIR vienen en UTC con zona: se muestran en la hora local
// de quien mira. `fleet_day` es una fecha sin hora (el día de la flota).
import type { DvirRow } from '../../dvirApi'

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const DAY_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const DAY_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

function parse(iso?: string | null): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** "Today, 7:42 AM" · "Yesterday, 6:03 PM" · "Dec 11, 7:42 AM" · "Dec 11, 2025, 7:42 AM". */
export function fmtSigned(iso?: string | null, now = new Date()): string {
  const d = parse(iso)
  if (!d) return '—'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const day = sameDay(d, now) ? 'Today'
    : sameDay(d, yesterday) ? 'Yesterday'
      : d.getFullYear() === now.getFullYear() ? DAY_SHORT.format(d) : DAY_YEAR.format(d)
  return `${day}, ${TIME.format(d)}`
}

/** "Dec 11, 2026, 7:42 AM" (la hoja impresa y el encabezado del detalle). */
export function fmtWhen(iso?: string | null): string {
  const d = parse(iso)
  return d ? `${DAY_YEAR.format(d)}, ${TIME.format(d)}` : '—'
}

/** "Dec 11, 2026" desde una fecha sin hora (fleet_day). */
export function fmtDay(day?: string | null): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return '—'
  const [y, m, d] = day.slice(0, 10).split('-').map(Number)
  return DAY_YEAR.format(new Date(y, m - 1, d))
}

/** "14 min" · "1 h 5 min" · "under 1 min"; '' si falta una hora. */
export function fmtDuration(start?: string | null, end?: string | null): string {
  const a = parse(start)
  const b = parse(end)
  if (!a || !b) return ''
  const min = Math.round((b.getTime() - a.getTime()) / 60_000)
  if (min < 0) return ''
  if (min < 1) return 'under 1 min'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const rest = min % 60
  return rest ? `${h} h ${rest} min` : `${h} h`
}

export const fmtMiles = (n?: number | null) =>
  n == null ? '' : `${n.toLocaleString('en-US')} mi`

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** "Safe" o "2 defects": lo que se firmó. */
export function resultLabel(r: Pick<DvirRow, 'result' | 'defects_count'>): string {
  if (r.result === 'safe' || r.defects_count === 0) return 'Safe'
  return plural(r.defects_count, 'defect')
}

/** El estado de sus defectos hoy: "1 open", "Closed" o '' (sin defectos). */
export function defectsState(r: Pick<DvirRow, 'defects_count' | 'open_defects'>): string {
  if (r.defects_count === 0) return ''
  return r.open_defects > 0 ? `${r.open_defects.toLocaleString('en-US')} open` : 'Closed'
}

export const kindLabel = (kind?: string | null) => (kind === 'trailer' ? 'Trailer' : 'Truck')

type Signer = Pick<DvirRow, 'driver' | 'driver_user_id' | 'entered_by' | 'entered_by_user_id'>

/** Quién firmó, sin inventar: el chofer en la app, o quién lo cargó por él
 * desde el taller (D8; quién firma en ese caso es pregunta del dueño). */
export function signerText(dv: Signer): string {
  const driver = dv.driver || 'the driver'
  if (dv.entered_by) return `Entered by ${dv.entered_by} for ${driver}`
  if (dv.entered_by_user_id != null) return `Entered by a former user for ${driver}`
  return `Signed by ${driver}`
}

/** "Entered by" de la hoja: el nombre de quien lo cargó, el chofer en la app,
 * un usuario que ya no está, o "Not recorded" (una corrida vieja sin dueño). */
export function enteredByText(dv: Signer): string {
  if (dv.entered_by) return dv.entered_by
  if (dv.driver_user_id != null) return 'The driver, in the Rigsmith app'
  if (dv.entered_by_user_id != null) return 'A user no longer in the shop'
  return 'Not recorded'
}

/** 'YYYY-MM-DD' de hace `days` días, en la fecha local de quien mira. */
export function daysAgo(days: number, now = new Date()): string {
  const d = new Date(now)
  d.setDate(now.getDate() - days)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
