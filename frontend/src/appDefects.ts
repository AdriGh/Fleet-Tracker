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

// ---- Texto del defecto -----------------------------------------------------
// open-defects trae el texto de cada grupo como "<Categoría> - <paso>: <nota>"
// (display_detail del backend). Si el paso ya nombra la categoría ("Lights -
// Lights & reflectors: …", "Air Lines - Coupling & air lines: …"), se muestra
// solo el paso; si no ("Tires - LF: bad"), la categoría y el resto.

const DASH = ' — '      // raya larga con la que el walkaround une el paso y la nota
const TIRE = /^Tires - ([A-Za-z0-9]{1,6}):/
const DEFAULT_CATEGORIES: Record<string, string> = {
  'lights & reflectors': 'Lights',
  'tires & wheels': 'Tires',
  'coupling & air lines': 'Air Lines',
}

/** Un reporte crudo de la app (/dvir/defects) con el formato de open-defects (display_detail del backend). */
export function displayDetail(raw: string | null | undefined): string {
  let text = (raw ?? '').trim()
  if (!TIRE.test(text)) {
    const at = text.indexOf(DASH)
    const label = (at >= 0 ? text.slice(0, at) : text).trim()
    const note = at >= 0 ? text.slice(at + DASH.length).trim() : ''
    const category = DEFAULT_CATEGORIES[label.toLowerCase()]
    if (category) text = `${category} - ${label}${note ? `: ${note}` : ''}`
  }
  return text.split(DASH).join(' - ').replace(/;/g, ',')
}

/** Las partes del texto: `lead` va en negrita; `sep` y `rest`, después. */
export type DefectParts = { lead: string; sep: string; rest: string }

export function defectParts(detail: string | null | undefined): DefectParts {
  const text = (detail ?? '').trim()
  const at = text.indexOf(' - ')
  if (at <= 0) return { lead: '', sep: '', rest: text }
  const category = text.slice(0, at).trim()
  const body = text.slice(at + 3).trim()
  const colon = body.indexOf(': ')
  const label = colon > 0 ? body.slice(0, colon) : body
  if (label && label.toLowerCase().includes(category.toLowerCase())) {
    return colon > 0
      ? { lead: label, sep: ': ', rest: body.slice(colon + 2).trim() }
      : { lead: label, sep: '', rest: '' }
  }
  return { lead: category, sep: body ? ' · ' : '', rest: body }
}

/** En una línea y sin la categoría repetida: "Lights & reflectors: Lamp out", "Tires · LF: bad". */
export function defectText(detail: string | null | undefined): string {
  const p = defectParts(detail)
  return `${p.lead}${p.sep}${p.rest}`.trim()
}

/** "Pre-trip (walkaround)" (lo que guardan los defectos de la app) →
 * "Pre-trip DVIR"; los demás tipos, tal cual. */
export function walkType(dvirType: string | null | undefined): string {
  const t = (dvirType ?? '').trim()
  const m = /^(.*?)\s*\(walkaround\)$/i.exec(t)
  return m ? `${m[1] || 'Pre-trip'} DVIR` : t
}

const sameText = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[.,;]+$/, '').trim()

/**
 * Lo que dijeron los otros reportes de un grupo (crudos, de /dvir/defects, del
 * más nuevo al más viejo), sin repetir el texto que ya se ve. En una llanta,
 * sin la categoría: "LF: bad, 4/32" - Cut in the sidewall".
 */
export function alsoReported(group: Defect, reports: Defect[]): string[] {
  const parts = defectParts(group.detail)
  const lead = parts.lead && parts.sep === ' · ' ? `${parts.lead} · ` : ''
  const seen = new Set([sameText(defectText(group.detail))])
  const out: string[] = []
  for (const r of reports) {
    const text = defectText(displayDetail(r.detail))
    const key = sameText(text)
    if (!text || seen.has(key)) continue
    seen.add(key)
    out.push(lead && text.startsWith(lead) ? text.slice(lead.length) : text)
  }
  return out
}

/** Los reportes crudos de un grupo que estén en `byId`, del más nuevo al más viejo. */
export function reportsOf(d: Defect, byId: Map<number, Defect>): Defect[] {
  return groupIds(d).map((i) => byId.get(i)).filter((x): x is Defect => !!x)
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
 * Dashboard. Desde la fase 3 también los DVIR (la lista, su detalle y el
 * historial del perfil): cerrar o reabrir cambia su estado.
 */
export function invalidateDefectQueries(qc: QueryClient): Promise<unknown> {
  const keys = [
    ['open-defects'], ['defect-stats'], ['db-defects'], ['unit-open-defects'],
    ['unit-tires'], ['fleet'], ['defect-intake'], ['evidence-counts'],
    ['defect-events'], ['dvirs'], ['dvir'],
  ]
  return Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
}
