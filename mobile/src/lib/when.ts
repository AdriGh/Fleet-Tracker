// Fechas y horas de los DVIR, en la hora del teléfono: "Today 7:42 AM",
// "Yesterday 6:15 PM", "Dec 12 7:42 AM" o, de otro año, "Dec 12, 2025
// 7:42 AM". El server manda `signed_at` en UTC con su zona, así que
// `new Date` ya lo pasa a la hora local. "Dec 12" y "7:42 AM" no se parten
// al final de una línea (espacio duro); entre el día y la hora, sí.
const NB = '\u00a0'

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate()
}

/** Un instante del server, o null si no se puede leer. */
export function parseInstant(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

/** "7:42 AM". */
export function clockTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .replace(/\s/g, NB)
}

/** "Today", "Yesterday", "Dec 12" o "Dec 12, 2025". */
export function dayWord(d: Date, now: Date = new Date()): string {
  if (sameDay(d, now)) return 'Today'
  const before = new Date(now)
  before.setDate(now.getDate() - 1)
  if (sameDay(d, before)) return 'Yesterday'
  return d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).replace(/\s/g, NB)
}

/** "Today 7:42 AM". Sin hora legible, el día de la flota (YYYY-MM-DD) como
 * "Dec 12"; sin nada, ''. */
export function signedWhen(iso: string | null | undefined, fleetDay = '',
  now: Date = new Date()): string {
  const d = parseInstant(iso)
  if (d) return `${dayWord(d, now)} ${clockTime(d)}`
  if (/^\d{4}-\d{2}-\d{2}$/.test(fleetDay)) {
    return dayWord(new Date(`${fleetDay}T12:00:00`), now)
  }
  return ''
}

/** "Signed today at 7:42 AM", "Signed yesterday at 6:15 PM" o "Signed Dec
 * 12 at 7:42 AM". Sin hora legible, con el día de la flota. */
export function signedLine(iso: string | null | undefined, fleetDay = '',
  now: Date = new Date()): string {
  const d = parseInstant(iso)
  if (!d) {
    const day = signedWhen(null, fleetDay, now)
    return day ? `Signed ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}` : ''
  }
  const day = dayWord(d, now)
  return `Signed ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day} at ${clockTime(d)}`
}
