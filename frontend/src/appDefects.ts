// Defectos reportados en la app de Rigsmith (walkaround): helpers que
// comparten Defects, el perfil de la unidad, su cajón, Fleet y el Dashboard.
//
// open-defects y defect-stats traen esos defectos agrupados por unidad y por
// defecto (posición de la llanta o texto normalizado): `id` es el reporte más
// nuevo, `ids` todos los del grupo, `reports` cuántas veces se reportó y
// `opened_at` el primer reporte. Las filas del ELD o de un CSV traen id null
// e ids vacío, y no se cierran desde acá.
import type { QueryClient } from '@tanstack/react-query'
import type { Defect, DefectResolution } from './api'

/** Un grupo de la app que se puede cerrar o reabrir desde la web. */
export const isAppDefect = (d: Defect): boolean =>
  d.source === 'walkaround' && groupIds(d).length > 0

/** Fila sintética del ELD de demo: no entra en KPIs, filtros, perfil, cajón, Fleet ni Dashboard. */
export const isDemoDefect = (d: Defect): boolean => d.demo === true

/** Lo que cuenta en las listas y los totales: todo menos lo sintético del demo. */
export const countable = (d: Defect): boolean => !isDemoDefect(d)

/** Igual que engine.norm del backend: sin espacios y en mayúsculas. */
export const normUnit = (s: string | null | undefined): string =>
  (s ?? '').replace(/\s+/g, '').toUpperCase()

/** Ids del grupo (los de la fila Resolved son el cierre entero). */
export function groupIds(d: Defect): number[] {
  if (d.ids && d.ids.length) return d.ids
  return typeof d.id === 'number' ? [d.id] : []
}

export const RESOLUTIONS: { value: DefectResolution; label: string; help: string }[] = [
  { value: 'repaired', label: 'Repaired', help: 'It was fixed. Say what was done or the work order number.' },
  { value: 'not_needed', label: 'No repair needed', help: 'Checked and nothing to fix. Say what was checked.' },
  { value: 'duplicate', label: 'Duplicate', help: 'Already reported or already fixed. Say where.' },
]

export function resolutionLabel(r: string | null | undefined): string {
  const hit = RESOLUTIONS.find((x) => x.value === r)
  return hit ? hit.label : 'Closed'
}

/** Primer reporte del grupo (ISO), o la fecha del reporte si no lo trae. */
export const firstReported = (d: Defect): string => d.opened_at || d.block_date || ''

function dayStart(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
}

/** Días enteros desde una fecha ISO hasta hoy (calendario local); null si no se puede leer. */
export function daysSince(iso: string, now: Date = new Date()): number | null {
  const t = dayStart(iso)
  if (t === null) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.max(0, Math.round((today - t) / 86_400_000))
}

/** "Today", "1 day", "12 days": la edad del defecto desde su primer reporte. */
export function ageLabel(iso: string, now: Date = new Date()): string {
  const n = daysSince(iso, now)
  if (n === null) return ''
  if (n === 0) return 'Today'
  return n === 1 ? '1 day' : `${n} days`
}

/** Fecha de calendario: "Dec 2, 2026" (de un ISO 'YYYY-MM-DD…'). */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** Fecha corta para la historia: "Dec 12, 2026 3:40 PM". */
export function eventWhen(iso: string): string {
  const d = new Date(iso.includes('T') && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? `${iso}Z` : iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

/**
 * Todo lo que muestra defectos abiertos o cerrados, para refrescarlo después
 * de un walkaround o de cerrar y reabrir: Defects (tabla, KPIs, evidencia,
 * historia), el perfil (lista y llantas), el cajón, Fleet y la tarjeta del
 * Dashboard.
 */
export function invalidateDefectQueries(qc: QueryClient): Promise<unknown> {
  const keys = [
    ['open-defects'], ['defect-stats'], ['db-defects'], ['unit-open-defects'],
    ['unit-tires'], ['fleet'], ['defect-intake'], ['evidence-counts'],
    ['defect-events'],
  ]
  return Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
}
