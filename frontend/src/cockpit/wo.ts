// Work orders: pipeline, etiquetas, origen, búsqueda y compuertas (§2.9).
import type { WorkOrder, WoStatus } from '../api'
import { rfCodeOf } from './reefer'

export const WO_PIPELINE: WoStatus[] = ['open', 'assigned', 'in_progress', 'completed', 'invoiced'] // = PIPELINE, sin importar de views

export const WO_LABEL: Record<WoStatus, string> = {
  open: 'Open',
  assigned: 'Assigned',
  in_progress: 'In progress',
  completed: 'Completed',
  invoiced: 'Invoiced',
}

/** WOs vivas en el taller. */
export const LIVE_STATUSES: ReadonlySet<WoStatus> = new Set<WoStatus>(['open', 'assigned', 'in_progress'])

/** = _OPEN_STATUSES del backend (dedupe de la WO automática de reefer). */
export const DEDUP_STATUSES: ReadonlySet<WoStatus> = new Set<WoStatus>(['open', 'assigned', 'in_progress', 'completed'])

/** Tope de la lista del backend: con 200 filas, la lista puede estar truncada. */
export const WO_LIST_CAP = 200

export type WoOrigin = 'reefer' | 'defect' | 'scan' | 'manual'

/** 'reefer' | 'defect' | 'scan'; cualquier otro valor ('manual', 'marketplace', '') → 'manual'. */
export function originOf(w: Pick<WorkOrder, 'source'>): WoOrigin {
  const s = w.source
  return s === 'reefer' || s === 'defect' || s === 'scan' ? s : 'manual'
}

export const ORIGIN_LABEL: Record<WoOrigin, string> = {
  reefer: 'Reefer fault',
  defect: 'Defect',
  scan: 'Scanned',
  manual: 'Manual',
}

/** display_no || String(id) */
export function woNo(w: Pick<WorkOrder, 'id' | 'display_no'>): string {
  return w.display_no || String(w.id)
}

/** 'WO #' + woNo(w) */
export function woLabel(w: Pick<WorkOrder, 'id' | 'display_no'>): string {
  return 'WO #' + woNo(w)
}

/**
 * Búsqueda de WOs: q sin espacios a los costados, en minúsculas y sin el '#'
 * inicial. Coincide por unidad, título o mecánico (contiene), por número
 * exacto (o padre: '41' encuentra '41.2'), por id o por código de falla de
 * reefer.
 */
export function woMatches(w: WorkOrder, q: string): boolean {
  const t = q.trim().toLowerCase().replace(/^#/, '')
  const has = (v?: string | null) => !!v && v.toLowerCase().includes(t)
  if (has(w.unit) || has(w.title) || has(w.mechanic)) return true
  const no = woNo(w).toLowerCase()
  if (no === t || no.startsWith(t + '.')) return true
  if (String(w.id) === t) return true
  if (w.source === 'reefer') {
    const code = rfCodeOf(w.complaint)
    if (code != null && code.toLowerCase() === t) return true
  }
  return false
}

/** Misma definición que stats.waiting_parts. */
export function isWaitingParts(w: WorkOrder): boolean {
  return !!w.waiting_parts && w.status !== 'invoiced'
}

/** Por qué no se puede mover la WO a `target` (el primer caso que aplique), o null. */
export function gateHint(w: WorkOrder, target: WoStatus, canInvoice: boolean): string | null {
  if (target === w.status) return null
  if (target !== 'open' && !(w.mechanic || '').trim()) return 'Assign a mechanic before moving past Open.'
  if (target === 'invoiced' && !canInvoice) return 'You need invoice permission.'
  if (target === 'invoiced' && (w.n_lines ?? 0) === 0) return 'Add parts or labor lines before invoicing.'
  return null
}

export function countsFor(wos: WorkOrder[]): {
  open: number; assigned: number; in_progress: number; completed: number; waiting_parts: number
} {
  const c = { open: 0, assigned: 0, in_progress: 0, completed: 0, waiting_parts: 0 }
  for (const w of wos) {
    if (w.status === 'open') c.open++
    else if (w.status === 'assigned') c.assigned++
    else if (w.status === 'in_progress') c.in_progress++
    else if (w.status === 'completed') c.completed++
    if (isWaitingParts(w)) c.waiting_parts++
  }
  return c
}

/** workorders.length >= WO_LIST_CAP */
export function isTruncated(list?: { workorders: WorkOrder[] }): boolean {
  return !!list && list.workorders.length >= WO_LIST_CAP
}
