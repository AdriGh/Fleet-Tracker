// Defectos abiertos sin orden de trabajo (§4.4.2): una sola fuente de datos
// (fetchOpenDefects) y el cruce con la lista de OT. Sin JSX.
import { useQuery } from '@tanstack/react-query'
import { listDefects, listOpenDefects, type Defect, type WorkOrder } from '../../api'
import { ageDays } from '../../cockpit/time'
import { bodyOf, items } from '../../defectGroups'
import type { Load } from './dashData'

/**
 * ÚNICO acceso a los defectos de la tarjeta. Hoy une el feed en vivo o el CSV
 * (listOpenDefects → GET /api/dvir/open-defects) con los guardados abiertos
 * (listDefects({ status: 'open' }) → GET /api/dvir/defects, donde están los del
 * walkaround). Cuando DVIR y Walkaround se fusionen, se cambia solo esta función.
 * Promise.allSettled: si falla una fuente, devuelve la otra con partial = true;
 * si fallan las dos, lanza.
 */
export async function fetchOpenDefects(): Promise<{ defects: Defect[]; partial: boolean }> {
  const [feed, saved] = await Promise.allSettled([listOpenDefects(), listDefects({ status: 'open' })])
  if (feed.status === 'rejected' && saved.status === 'rejected') throw feed.reason
  const defects: Defect[] = []
  if (feed.status === 'fulfilled') defects.push(...feed.value)
  if (saved.status === 'fulfilled') defects.push(...saved.value)
  return { defects, partial: feed.status === 'rejected' || saved.status === 'rejected' }
}

/** trim + minúsculas + espacios colapsados. */
export const norm = (s?: string | null) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/** El detalle, o "{tipo} defect" si viene vacío (el mismo respaldo que UnitDrawer). */
export const defectText = (d: Defect) => (d.detail || '').trim() || `${d.dvir_type || 'DVIR'} defect`

/** block_date 'YYYY-MM-DD' (o null): el más viejo gana en la deduplicación. */
const dayOf = (d: Defect) => (/^\d{4}-\d{2}-\d{2}/.test(d.block_date || '') ? d.block_date.slice(0, 10) : null)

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
 * Cualquier estado vale.
 */
export function hasWorkOrder(d: Defect, wos: WorkOrder[]): boolean {
  const marker = norm(woMarker(d))
  const unit = norm(d.unit)
  return wos.some((w) => w.source === 'defect' && norm(w.unit) === unit && norm(w.complaint).includes(marker))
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
  defect: Defect
  unit: string
  /** El detalle completo (nombres accesibles y tooltip). */
  text: string
  /** Lo que se ve en la fila (defectShort). */
  short: string
  /** Días calendario desde block_date; null si no tiene fecha. */
  days: number | null
}

const UNIT_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/**
 * Deduplica (se queda con el block_date más viejo), quita los que ya tienen
 * OT y ordena del más viejo al más nuevo, después por unidad (numérico) y por
 * texto. Los que no tienen fecha van al final.
 */
export function defectsWithoutWo(defects: Defect[], wos: WorkOrder[], now: Date): DefectRow[] {
  const byKey = new Map<string, Defect>()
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
