// Defectos abiertos sin orden de trabajo (§4.4.2): una sola fuente de datos
// (fetchOpenDefects) y el cruce con la lista de OT. Sin JSX.
import { useQuery } from '@tanstack/react-query'
import { listDefects, listOpenDefects, type Defect, type WorkOrder } from '../../api'
import { groupIds, isAppDefect, isDemoDefect } from '../../appDefects'
import { useAppDefectRows } from '../../components/defects/useAppDefectRows'
import { ageDays } from '../../cockpit/time'
import { bodyOf, items } from '../../defectGroups'
import type { Load } from './dashData'

/**
 * Un defecto de la tarjeta. Los grupos de la app traen además el texto crudo
 * de cada reporte (`aliases`): las OT creadas antes de la fase 1 copiaron ese
 * texto al complaint, y con él siguen cruzando.
 */
export type IntakeDefect = Defect & { aliases?: string[] }

/** Tope de filas de GET /api/dvir/defects (db.list_defects). */
const SAVED_LIMIT = 400

/**
 * ÚNICO acceso a los defectos de la tarjeta. Desde la fase 1 de la fusión,
 * GET /api/dvir/open-defects trae en una sola lista el feed del ELD o el CSV y
 * los defectos de la app, agrupados por unidad y defecto: la tarjeta lee solo
 * esa lista (antes sumaba también /api/dvir/defects y contaba dos veces los de
 * la app). Las filas sintéticas del ELD de demo no cuentan.
 * /api/dvir/defects?status=open se pide aparte solo para el texto crudo de los
 * reportes de la app (el cruce con las OT viejas); si falla, la tarjeta igual
 * carga y cruza con el texto agrupado (y avisa: `partial`).
 */
export async function fetchOpenDefects(): Promise<{ defects: IntakeDefect[]; partial: boolean }> {
  const [feed, saved] = await Promise.allSettled([listOpenDefects(), listDefects({ status: 'open' })])
  if (feed.status === 'rejected') throw feed.reason
  const raw = new Map<number, string>()
  const seen = new Set<number>()
  if (saved.status === 'fulfilled') {
    for (const d of saved.value) {
      if (typeof d.id === 'number') seen.add(d.id)
      if (d.source === 'walkaround' && typeof d.id === 'number' && d.detail) raw.set(d.id, d.detail)
    }
  }
  // /dvir/defects trae como mucho los 400 reportes más nuevos: si llegó al
  // tope, a un grupo viejo le pueden faltar sus textos crudos.
  const capped = saved.status === 'fulfilled' && saved.value.length >= SAVED_LIMIT
  let missing = saved.status === 'rejected'
  const defects: IntakeDefect[] = []
  for (const d of feed.value) {
    if (isDemoDefect(d)) continue
    if (!isAppDefect(d)) { defects.push(d); continue }
    if (capped && groupIds(d).some((id) => !seen.has(id))) missing = true
    const aliases = [...new Set(groupIds(d).map((id) => raw.get(id)).filter((s): s is string => !!s))]
      .filter((s) => norm(s) !== norm(d.detail))
    defects.push(aliases.length ? { ...d, aliases } : d)
  }
  // Sin los textos crudos, un grupo con OT de antes de la fase 1 puede
  // contarse como sin OT: la tarjeta lo avisa.
  return { defects, partial: missing }
}

/** trim + minúsculas + espacios colapsados. */
export const norm = (s?: string | null) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/** El detalle, o "{tipo} defect" si viene vacío (el mismo respaldo que UnitDrawer). */
export const defectText = (d: Defect) => (d.detail || '').trim() || `${d.dvir_type || 'DVIR'} defect`

/**
 * Día del primer reporte 'YYYY-MM-DD' (o null): el más viejo gana en la
 * deduplicación. En los grupos de la app es opened_at (block_date es el
 * reporte más nuevo); en el resto, block_date.
 */
const dayOf = (d: Defect) => {
  const day = d.opened_at || d.block_date || ''
  return /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) : null
}

/**
 * Lo que identifica al defecto dentro del complaint de su OT. Con detalle, el
 * detalle. Sin detalle, el texto de respaldo más el día del reporte: es la misma
 * referencia en las dos fuentes (el feed no trae id), así el mismo defecto se
 * deduplica, la OT creada cruza y dos defectos sin detalle de la misma unidad en
 * días distintos no se funden en una fila.
 */
const woMarker = (d: Defect) => {
  const detail = (d.detail || '').trim()
  return detail || `${defectText(d)} (reported ${dayOf(d) ?? 'undated'})`
}

/** Clave de deduplicación entre fuentes: unidad y detalle normalizados. */
export const defectKey = (d: Defect) => `${norm(d.unit)}|${norm(woMarker(d))}`

/**
 * ¿Ya tiene OT? Una OT de origen defect, de la misma unidad, cuyo complaint
 * contiene el detalle (o, sin detalle, la referencia de woMarker), normalizados.
 * En un grupo de la app vale también el texto crudo de cualquiera de sus
 * reportes (`aliases`). Cualquier estado vale.
 */
export function hasWorkOrder(d: IntakeDefect, wos: WorkOrder[]): boolean {
  const markers = [norm(woMarker(d)), ...(d.aliases ?? []).map(norm)].filter(Boolean)
  const unit = norm(d.unit)
  return wos.some((w) => w.source === 'defect' && norm(w.unit) === unit
    && markers.some((m) => norm(w.complaint).includes(m)))
}

/**
 * Texto corto de la fila, solo de presentación: el cuerpo del primer ítem sin
 * la categoría ("Engine - Coolant leak" → "Coolant leak") y "+N more" si el
 * detalle trae varios. El cruce con las OT sigue usando el detalle completo.
 */
export function defectShort(d: Defect): string {
  const list = items(d.detail || '')
  if (!list.length) return defectText(d)
  const first = bodyOf(list[0]) || list[0]
  return list.length > 1 ? `${first} (+${list.length - 1} more)` : first
}

export type DefectRow = {
  key: string
  defect: IntakeDefect
  unit: string
  /** El detalle completo (nombres accesibles y tooltip). */
  text: string
  /** Lo que se ve en la fila (defectShort). */
  short: string
  /** Días calendario desde el primer reporte (dayOf); null si no tiene fecha. */
  days: number | null
}

const UNIT_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/**
 * Deduplica (se queda con el primer reporte más viejo), quita los que ya tienen
 * OT y ordena del más viejo al más nuevo, después por unidad (numérico) y por
 * texto. Los que no tienen fecha van al final.
 */
export function defectsWithoutWo(defects: IntakeDefect[], wos: WorkOrder[], now: Date): DefectRow[] {
  const byKey = new Map<string, IntakeDefect>()
  for (const d of defects) {
    const k = defectKey(d)
    const prev = byKey.get(k)
    if (!prev) { byKey.set(k, d); continue }
    const a = dayOf(prev)
    const b = dayOf(d)
    if (b != null && (a == null || b < a)) byKey.set(k, d)
  }
  const rows: DefectRow[] = []
  for (const [key, d] of byKey) {
    if (hasWorkOrder(d, wos)) continue
    rows.push({
      key, defect: d, unit: (d.unit || '').trim(), text: defectText(d), short: defectShort(d),
      days: ageDays(dayOf(d), now),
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

export function ageBucket(days: number | null): AgeBucket | null {
  if (days == null) return null
  if (days <= 0) return 'today'
  return days <= 3 ? 'd1to3' : 'over3'
}

/**
 * Cuerpo de createWorkOrder con el mismo formato que UnitDrawer (defectToWo):
 * así hasWorkOrder reconoce la OT creada. Sin detalle, el complaint lleva la
 * referencia de woMarker en lugar del detalle vacío.
 */
export function defectWoBody(d: Defect) {
  return {
    unit: d.unit,
    company: d.company,
    source: 'defect',
    title: defectText(d).slice(0, 90),
    complaint: `From open defect (${d.dvir_type || 'DVIR'}): ${woMarker(d)}`,
  }
}

export type DefectIntake = {
  state: Load
  error: unknown
  rows: DefectRow[]
  buckets: Record<AgeBucket, number> & { undated: number }
  units: number
  /** Días del más viejo con fecha, o null. */
  oldest: number | null
  partial: boolean
  truncated: boolean
  refetch: () => void
}

/**
 * Query ['defect-intake'] cruzada con la lista de OT del puente. Mientras la
 * lista no está, la tarjeta no puede saber qué defecto ya tiene OT: sigue en
 * carga (o en error, si la lista falló).
 */
export function useDefectIntake(list: {
  wos?: WorkOrder[]
  isError: boolean
  error: unknown
  truncated: boolean
  refetch: () => void
}, now: Date): DefectIntake {
  const q = useQuery({ queryKey: ['defect-intake'], queryFn: fetchOpenDefects })
  // Lo nuevo de la app (un chofer reportó, alguien cerró) recarga la tarjeta sola.
  useAppDefectRows()
  const ready = !!q.data && !!list.wos
  const failed = (!q.data && q.isError) || (!list.wos && list.isError)
  const state: Load = ready ? 'ready' : failed ? 'error' : 'loading'
  const rows = ready ? defectsWithoutWo(q.data!.defects, list.wos!, now) : []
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
    units: new Set(rows.map((r) => r.unit)).size,
    oldest: dated.length ? Math.max(...dated.map((r) => r.days!)) : null,
    partial: !!q.data?.partial,
    truncated: list.truncated,
    refetch: () => {
      if (!q.data || q.isError) void q.refetch()
      if (!list.wos || list.isError) list.refetch()
    },
  }
}
