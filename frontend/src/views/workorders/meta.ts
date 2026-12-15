// Work Orders (§3.2): constantes y helpers puros de la pantalla. Otras
// vistas importan STATUS_META, PIPELINE y CAMPAIGN_OPTS desde
// WorkOrdersPage.tsx, que los re-exporta con la misma forma de siempre.
import type { Part, WorkOrder, WoPriority, WoStatus } from '../../api'
import { downloadCsv, fmtDelta, fmtTemp } from '../../cockpit/format'
import { parseReeferFault, rfCodeOf, type FaultDiag } from '../../cockpit/reefer'
import { serverDay } from '../../cockpit/time'
import {
  ORIGIN_LABEL, WO_LABEL, WO_PIPELINE, isWaitingParts, originOf, woNo,
} from '../../cockpit/wo'

export const STATUS_META: Record<WoStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'wo-open' },
  assigned: { label: 'Assigned', cls: 'wo-assigned' },
  in_progress: { label: 'In progress', cls: 'wo-progress' },
  completed: { label: 'Completed', cls: 'wo-done' },
  invoiced: { label: 'Invoiced', cls: 'wo-invoiced' },
}

// Pipeline secuencial; invoiced es terminal y vive en History.
export const PIPELINE: WoStatus[] = [...WO_PIPELINE]

// Estados activos: columnas del Board y filtros de estado de la placa.
export const ACTIVE_PIPELINE: WoStatus[] = ['open', 'assigned', 'in_progress', 'completed']

// Campañas de mantenimiento: una orden con campaña actualiza Components &
// PMs del perfil de la unidad al facturarse.
export const CAMPAIGN_OPTS: { key: string; label: string }[] = [
  { key: '', label: 'None' },
  { key: 'pm', label: 'Full Wet Service (PM)' },
  { key: 'dot', label: 'Federal Annual DOT Inspection' },
  { key: 'kingpins', label: 'Check kingpins' },
  { key: 'dpf', label: 'DPF replacement' },
  { key: 'clutch', label: 'Clutch replacement' },
]

export type WoView = 'list' | 'grid' | 'board' | 'history'
export type StatusFilter = '' | 'open' | 'assigned' | 'in_progress' | 'completed'

export function isStatusFilter(s: unknown): s is Exclude<StatusFilter, ''> {
  return s === 'open' || s === 'assigned' || s === 'in_progress' || s === 'completed'
}

/** Texto plano de la prioridad (CSV, selects). */
export const PRIORITY_TEXT: Record<WoPriority, string> = {
  high: 'High',
  normal: 'Normal',
  low: 'Low',
}
const PRIORITY_RANK: Record<WoPriority, number> = { low: 0, normal: 1, high: 2 }

// --- Falla de reefer ---------------------------------------------------------
export type FaultInfo = {
  diag: FaultDiag
  sp: number | null
  ret: number | null
  supply: number | null
  mode: string | null
}

/** Snapshot de la falla, leído del complaint real (solo WOs de reefer). */
export function faultInfo(w: Pick<WorkOrder, 'source' | 'complaint'>): FaultInfo | null {
  if (w.source !== 'reefer') return null
  const diag = parseReeferFault(w.complaint)
  if (!diag) return null
  const num = (k: string) => {
    const c = diag.cells.find((x) => x.k === k)
    if (!c) return null
    const n = Number(c.v)
    return Number.isFinite(n) ? n : null
  }
  return {
    diag,
    sp: num('Setpoint'),
    ret: num('Return air'),
    supply: num('Supply'),
    mode: diag.cells.find((x) => x.k === 'Run mode')?.v ?? null,
  }
}

/** "{code} · SP 34.0°F · RA 48.6°F · Δ +14.6°"; lo que falta se omite. */
export function faultStrip(w: Pick<WorkOrder, 'source' | 'complaint'>): string | null {
  const f = faultInfo(w)
  if (!f) return null
  const parts: string[] = []
  if (f.diag.code) parts.push(f.diag.code)
  if (f.sp != null) parts.push(`SP ${fmtTemp(f.sp)}`)
  if (f.ret != null) parts.push(`RA ${fmtTemp(f.ret)}`)
  if (f.sp != null && f.ret != null) parts.push(`Δ ${fmtDelta(f.ret - f.sp)}`)
  return parts.length ? parts.join(' · ') : null
}

/** Cómo nació la WO de reefer, según el comienzo del complaint. */
export function openedHow(complaint: string): string | null {
  const t = (complaint || '').trimStart()
  if (t.startsWith('Auto-created')) return 'Opened by the reefer fault rule'
  if (t.startsWith('Opened by hand')) return 'Opened by hand from a reefer fault'
  return null
}

// --- Línea de tiempo ----------------------------------------------------------
// Solo hitos reales del ciclo de vida (timestamps que el registro ya tiene):
// no hay auditoría por WO en el backend, así que no se fabrica un trail.
export type WoEvent = { when: string; label: string; sub?: string; origin?: boolean }

export function woTimeline(wo: WorkOrder): WoEvent[] {
  const ev: WoEvent[] = []
  if (wo.created_at) {
    ev.push({
      when: wo.created_at,
      label: wo.source === 'reefer' ? 'Opened from reefer fault'
        : wo.source === 'defect' ? 'Opened from defect'
          : wo.source === 'scan' ? 'Opened from scanned invoice'
            : 'Work order opened',
      origin: wo.source === 'reefer',
    })
  }
  if (wo.service_date) ev.push({ when: wo.service_date, label: 'Service date' })
  if (wo.closed_at) ev.push({ when: wo.closed_at, label: 'Marked completed' })
  if (wo.invoiced_at) {
    ev.push({
      when: wo.invoiced_at,
      label: 'Invoiced',
      sub: wo.invoice_number ? `#${wo.invoice_number}` : undefined,
    })
  }
  // ISO del mismo reloj: el orden de texto es el orden cronológico.
  return ev.sort((a, b) => a.when.localeCompare(b.when))
}

// --- Catálogo de partes -------------------------------------------------------
export function findPart(parts: Part[], pn: string): Part | undefined {
  const k = (pn || '').trim().toLowerCase()
  return k ? parts.find((p) => p.part_number.toLowerCase() === k) : undefined
}

/**
 * Mejor alternativa EN STOCK para el banner de decisión: misma categoría y
 * mayor solape de palabras significativas en la descripción. Sin solape
 * real no sugiere nada.
 */
export function bestAlternative(catalog: Part[], cp: Part): Part | null {
  const words = new Set(
    (cp.description || '').toLowerCase().split(/\W+/).filter((w) => w.length > 3))
  let best: Part | null = null
  let bestScore = 0
  for (const p of catalog) {
    if (p.part_number === cp.part_number) continue
    if ((p.category || '') !== (cp.category || '')) continue
    if ((p.on_hand || 0) <= 0) continue
    const score = (p.description || '').toLowerCase().split(/\W+/)
      .filter((w) => words.has(w)).length
    if (score > bestScore) { best = p; bestScore = score }
  }
  return bestScore > 0 ? best : null
}

// --- Orden ---------------------------------------------------------------------
export type WoSortKey = 'wo' | 'unit' | 'stage' | 'priority' | 'age' | 'total'
export type HistSortKey = 'wo' | 'unit' | 'invoiced' | 'total'
type Dir = 'asc' | 'desc'

const unitCmp = (a: string, b: string) =>
  (a || '').localeCompare(b || '', 'en', { numeric: true })

export function sortWos(rows: WorkOrder[], key: WoSortKey, dir: Dir): WorkOrder[] {
  const m = dir === 'asc' ? 1 : -1
  const cmp = (a: WorkOrder, b: WorkOrder): number => {
    switch (key) {
      case 'unit': return unitCmp(a.unit, b.unit)
      case 'stage': return PIPELINE.indexOf(a.status) - PIPELINE.indexOf(b.status)
      case 'priority': return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
      // Edad ascendente = la más nueva primero (created_at descendente).
      case 'age': return (b.created_at || '').localeCompare(a.created_at || '')
      case 'total': return (a.total || 0) - (b.total || 0)
      default: return a.id - b.id
    }
  }
  return [...rows].sort((a, b) => (cmp(a, b) * m) || (b.id - a.id))
}

export function sortHistory(rows: WorkOrder[], key: HistSortKey, dir: Dir): WorkOrder[] {
  const m = dir === 'asc' ? 1 : -1
  const cmp = (a: WorkOrder, b: WorkOrder): number => {
    switch (key) {
      case 'unit': return unitCmp(a.unit, b.unit)
      case 'invoiced': return (a.invoiced_at || '').localeCompare(b.invoiced_at || '')
      case 'total': return (a.total || 0) - (b.total || 0)
      default: return a.id - b.id
    }
  }
  return [...rows].sort((a, b) => (cmp(a, b) * m) || (b.id - a.id))
}

// --- Filas -----------------------------------------------------------------------
export const LIST_CAP_NOTE =
  'Only the 200 most recent work orders are loaded. Open a unit’s profile to see all of its work orders.'

/** aria-label del botón de cada fila/tarjeta. */
export function rowLabel(w: WorkOrder): string {
  return `Open work order ${woNo(w)}, unit ${w.unit}, ${WO_LABEL[w.status]}`
}

// --- CSV -------------------------------------------------------------------------
export function exportWorkOrdersCsv(rows: WorkOrder[], history: boolean): void {
  downloadCsv(
    history ? 'work-orders-invoiced.csv' : 'work-orders.csv',
    ['WO', 'Unit', 'Company', 'Title', 'Origin', 'Fault code', 'Status',
      'Waiting parts', 'Priority', 'Mechanic', 'Created', 'Invoiced', 'Total'],
    rows.map((w) => [
      woNo(w),
      w.unit,
      w.company,
      w.title,
      ORIGIN_LABEL[originOf(w)],
      rfCodeOf(w.complaint) ?? '',
      WO_LABEL[w.status],
      isWaitingParts(w) ? 'yes' : '',
      PRIORITY_TEXT[w.priority] ?? w.priority,
      w.mechanic,
      serverDay(w.created_at) ?? '',
      serverDay(w.invoiced_at) ?? '',
      (w.total || 0).toFixed(2),
    ]),
  )
}

/** Primera línea de un error, sin el prefijo "Error: ", ≤140 caracteres. */
export function errorLine(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  const line = raw.split('\n')[0].trim()
  return line.length > 140 ? line.slice(0, 139) + '…' : line
}

/** El error de la API es un 404 ("WO not found"). */
export function isNotFound(e: unknown): boolean {
  return /not found|\b404\b/i.test(errorLine(e))
}
