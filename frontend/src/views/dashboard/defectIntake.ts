// Defectos abiertos sin orden de trabajo (§4.4.2 y la sección 6 de la fusión
// DVIR + walkaround): una sola lista de defectos (la de Defects) y el cruce
// por unidad con las OT vivas. Sin JSX.
import { useQuery } from '@tanstack/react-query'
import { getOpenDefectsFeed, listWorkOrders, type Defect, type WorkOrder } from '../../api'
import { countable, normUnit, walkType } from '../../appDefects'
import { useAppDefectRows } from '../../components/defects/useAppDefectRows'
import { ageDays } from '../../cockpit/time'
import { LIVE_STATUSES, isTruncated } from '../../cockpit/wo'
import { bodyOf, items } from '../../defectGroups'
import type { Load } from './dashData'

/**
 * ÚNICO acceso a los defectos de la tarjeta: GET /api/dvir/open-defects, la
 * misma lista que Defects (los grupos de la app, una vez cada uno, y los del
 * ELD o de los archivos). Las filas sintéticas del ELD de demo no cuentan.
 * `partial`: el ELD no respondió y la lista cayó a los archivos, así que
 * pueden faltar defectos (la tarjeta lo avisa).
 */
export async function fetchOpenDefects(): Promise<{ defects: Defect[]; partial: boolean }> {
  const feed = await getOpenDefectsFeed()
  return { defects: feed.defects.filter(countable), partial: !!feed.error }
}

/**
 * Las OT vivas (open, assigned, in progress), pedidas por estado: la lista
 * general trae solo las 200 más nuevas de cualquier estado, y una OT viva vieja
 * puede quedar afuera. `capped`: alguna de estas listas también llegó al tope.
 */
export async function fetchLiveWos(): Promise<{ wos: WorkOrder[]; capped: boolean }> {
  const lists = await Promise.all([...LIVE_STATUSES].map((s) => listWorkOrders(s)))
  return { wos: lists.flatMap((l) => l.workorders), capped: lists.some(isTruncated) }
}

/** trim + minúsculas + espacios colapsados. */
export const norm = (s?: string | null) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/** El detalle, o "{tipo} defect" si viene vacío (el mismo respaldo que UnitDrawer). */
export const defectText = (d: Defect) => (d.detail || '').trim() || `${d.dvir_type || 'DVIR'} defect`

/**
 * Día del primer reporte 'YYYY-MM-DD' (o null): `opened_at` (el primer reporte
 * del grupo en la app y en el ELD; la fecha del bloque en los archivos) y, si
 * no viene, block_date. 1970-01-01 es el relleno de una fila sin fecha.
 */
export const dayOf = (d: Defect): string | null => {
  const day = (d.opened_at || d.block_date || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day !== '1970-01-01' ? day : null
}

/** Unidades (normUnit) con una OT viva de origen defect. */
export function unitsWithLiveDefectWo(wos: WorkOrder[]): Set<string> {
  const out = new Set<string>()
  for (const w of wos) {
    const unit = normUnit(w.unit)
    if (unit && w.source === 'defect' && LIVE_STATUSES.has(w.status)) out.add(unit)
  }
  return out
}

/** La OT viva de origen defect de la unidad (la más nueva), si hay. */
export function liveDefectWoFor(unit: string, wos: WorkOrder[]): WorkOrder | undefined {
  const key = normUnit(unit)
  if (!key) return undefined
  return wos
    .filter((w) => w.source === 'defect' && LIVE_STATUSES.has(w.status) && normUnit(w.unit) === key)
    .sort((a, b) => b.id - a.id)[0]
}

/**
 * Texto corto de la fila, solo de presentación: el cuerpo del primer ítem sin
 * la categoría ("Engine - Coolant leak" → "Coolant leak") y "+N more" si el
 * detalle trae varios.
 */
export function defectShort(d: Defect): string {
  const list = items(d.detail || '')
  if (!list.length) return defectText(d)
  const first = bodyOf(list[0]) || list[0]
  return list.length > 1 ? `${first} (+${list.length - 1} more)` : first
}

export type DefectRow = {
  key: string
  defect: Defect
  unit: string
  /** normUnit(unit): la clave del cruce con las OT. */
  unitKey: string
  /** El detalle completo (nombres accesibles y tooltip). */
  text: string
  /** Lo que se ve en la fila (defectShort). */
  short: string
  /** Primer reporte 'YYYY-MM-DD' (dayOf), o null. */
  firstDay: string | null
  /** Días calendario desde el primer reporte; null si no tiene fecha. */
  days: number | null
  /** ×N: las filas del grupo en la app, `reports` en el ELD y en los archivos. */
  reports: number
}

/** Clave estable de una fila: el grupo de la app por su id; el resto, por origen, empresa, unidad y texto. */
function rowKey(d: Defect): string {
  if (d.source === 'walkaround' && typeof d.id === 'number') return `app:${d.id}`
  return [d.source || 'eld', norm(d.company), normUnit(d.unit), norm(defectText(d))].join('|')
}

const UNIT_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/**
 * Los grupos abiertos cuya unidad no tiene una OT viva de origen defect (la
 * aproximación por unidad de la fase 5: una OT de defecto viva cubre todos los
 * defectos de su unidad). Cada grupo cuenta una vez y nada se fusiona solo:
 * es la misma lista que Defects, así que nunca pasa de los abiertos. Del más
 * viejo al más nuevo, después por unidad (numérico) y por texto; los que no
 * tienen fecha, al final.
 */
export function defectsWithoutWo(defects: Defect[], wos: WorkOrder[], now: Date): DefectRow[] {
  const covered = unitsWithLiveDefectWo(wos)
  const seen = new Map<string, number>()
  const rows: DefectRow[] = []
  for (const d of defects) {
    const unitKey = normUnit(d.unit)
    if (unitKey && covered.has(unitKey)) continue
    const base = rowKey(d)
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    const firstDay = dayOf(d)
    rows.push({
      key: n ? `${base}#${n}` : base,
      defect: d, unit: (d.unit || '').trim(), unitKey,
      text: defectText(d), short: defectShort(d),
      firstDay, days: ageDays(firstDay, now),
      reports: Math.max(1, Math.trunc(d.reports ?? 1) || 1),
    })
  }
  return rows.sort((a, b) => {
    if (a.days == null || b.days == null) {
      if (a.days != null) return -1
      if (b.days != null) return 1
    } else if (a.days !== b.days) return b.days - a.days
    return UNIT_COLLATOR.compare(a.unit, b.unit) || a.text.localeCompare(b.text)
  })
}

export type AgeBucket = 'today' | 'd1to3' | 'over3'

/** Los tramos del dueño (D10): Today, 1–3 d y Over 3 d. */
export function ageBucket(days: number | null): AgeBucket | null {
  if (days == null) return null
  if (days <= 0) return 'today'
  return days <= 3 ? 'd1to3' : 'over3'
}

/**
 * Cuerpo de createWorkOrder con el mismo formato que UnitDrawer (defectToWo):
 * "+ WO" crea la OT como hoy, sin enlace al defecto. Sin detalle, el complaint
 * lleva el texto de respaldo y el día del primer reporte.
 */
export function defectWoBody(d: Defect) {
  const detail = (d.detail || '').trim()
  const marker = detail || `${defectText(d)} (reported ${dayOf(d) ?? 'undated'})`
  return {
    unit: d.unit,
    company: d.company,
    source: 'defect',
    title: defectText(d).slice(0, 90),
    complaint: `From open defect (${walkType(d.dvir_type) || 'DVIR'}): ${marker}`,
  }
}

export type DefectIntake = {
  state: Load
  error: unknown
  rows: DefectRow[]
  buckets: Record<AgeBucket, number> & { undated: number }
  /** Unidades distintas (normUnit) entre las filas. */
  units: number
  /** Días del más viejo con fecha, o null. */
  oldest: number | null
  /** El ELD no respondió: pueden faltar defectos. */
  partial: boolean
  /** No se pudo ver todas las OT vivas: el cruce usó las 200 más nuevas. */
  truncated: boolean
  /** Las OT con las que se cruzó (para el "+ WO" de una unidad que ya tiene una). */
  wos: WorkOrder[]
  refetch: () => void
}

/**
 * Query ['defect-intake'] cruzada con la lista de OT del puente. Si esa lista
 * llegó al tope de 200, las OT vivas se piden aparte por estado. Mientras el
 * cruce no está completo, la tarjeta sigue en carga (o en error, si falló).
 */
export function useDefectIntake(list: {
  wos?: WorkOrder[]
  isError: boolean
  error: unknown
  truncated: boolean
  refetch: () => void
}, now: Date): DefectIntake {
  const q = useQuery({ queryKey: ['defect-intake'], queryFn: fetchOpenDefects })
  // Bajo ['workorders'] para que cualquier alta o cambio de OT la recargue.
  const liveQ = useQuery({ queryKey: ['workorders', 'live'], queryFn: fetchLiveWos, enabled: list.truncated })
  // Lo nuevo de la app (un chofer reportó, alguien cerró) recarga la tarjeta sola.
  useAppDefectRows()
  const liveSettled = !list.truncated || !!liveQ.data || liveQ.isError
  const ready = !!q.data && !!list.wos && liveSettled
  const failed = (!q.data && q.isError) || (!list.wos && list.isError)
  const state: Load = ready ? 'ready' : failed ? 'error' : 'loading'
  const wos = list.truncated && liveQ.data ? [...(list.wos ?? []), ...liveQ.data.wos] : (list.wos ?? [])
  const rows = ready ? defectsWithoutWo(q.data!.defects, wos, now) : []
  const buckets = { today: 0, d1to3: 0, over3: 0, undated: 0 }
  for (const r of rows) {
    const b = ageBucket(r.days)
    if (b) buckets[b]++
    else buckets.undated++
  }
  const dated = rows.filter((r) => r.days != null)
  return {
    state,
    error: !q.data && q.isError ? q.error : list.error,
    rows,
    buckets,
    units: new Set(rows.map((r) => r.unitKey || r.unit)).size,
    oldest: dated.length ? Math.max(...dated.map((r) => r.days!)) : null,
    partial: !!q.data?.partial,
    truncated: list.truncated && (!liveQ.data || liveQ.data.capped),
    wos,
    refetch: () => {
      if (!q.data || q.isError) void q.refetch()
      if (!list.wos || list.isError) list.refetch()
      if (list.truncated && liveQ.isError) void liveQ.refetch()
    },
  }
}
