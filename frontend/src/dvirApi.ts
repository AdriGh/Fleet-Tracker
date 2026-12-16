// El registro DVIR (fase 3 de la fusión DVIR + walkaround): la lista y el
// detalle que leen la página DVIR, el perfil de la unidad y Defects. Las
// rutas son de lectura (GET /api/dvirs y /api/dvirs/{id}): cualquier rol
// del taller las ve. Piden con el fetch de api.ts, así que un 401 (sesión
// vencida) vuelve a la entrada, como en el resto de la app.
//
// Horas: `signed_at`, `started_at` y `created_at` vienen en UTC con zona y
// se muestran en la hora local de quien mira; `fleet_day` es el día de la
// flota (fecha sin hora), el que usan los filtros since/until.
import { apiError, apiFetch, type DefectResolution, type EvidencePhoto, type WorkflowStepType } from './api'
import type { TireRating, UnitLayout } from './unitTypes'

/** Lo que se firmó (no cambia). */
export type DvirResult = 'safe' | 'defects'
/** El estado de hoy: 'resolved' cuando se cerraron todos sus defectos. */
export type DvirStatus = 'safe' | 'unsafe' | 'resolved'

export interface DvirRow {
  id: number
  /** 'app' hoy; 'eld' y 'csv' llegan con la extensión E2. */
  source: string
  walkaround_id: number | null
  unit: string
  unit_kind: string
  trailer: string
  company: string
  driver: string
  driver_user_id: number | null
  entered_by_user_id: number | null
  /** Quién lo cargó por el chofer (D8); vacío si lo firmó el chofer. */
  entered_by: string
  inspection_type: string
  signed: boolean
  result: DvirResult | string
  status: DvirStatus | string
  driver_declared: string
  defects_count: number
  open_defects: number
  signed_at: string | null
  fleet_day: string | null
  started_at: string | null
  odometer: number | null
  merged_into: number | null
  withdrawn: boolean
  created_at: string | null
}

export interface DvirFilters {
  unit?: string
  driver?: string
  result?: DvirResult
  status?: DvirStatus
  /** Días de la flota, inclusive (YYYY-MM-DD). */
  since?: string
  until?: string
  limit?: number
  offset?: number
}

export interface DvirListPage {
  dvirs: DvirRow[]
  total: number
  limit: number
  offset: number
}

export async function listDvirs(f: DvirFilters = {}): Promise<DvirListPage> {
  const q = new URLSearchParams()
  if (f.unit) q.set('unit', f.unit)
  if (f.driver) q.set('driver', f.driver)
  if (f.result) q.set('result', f.result)
  if (f.status) q.set('status', f.status)
  if (f.since) q.set('since', f.since)
  if (f.until) q.set('until', f.until)
  if (f.limit != null) q.set('limit', String(f.limit))
  if (f.offset) q.set('offset', String(f.offset))
  const qs = q.toString()
  const res = await apiFetch(`/api/dvirs${qs ? `?${qs}` : ''}`)
  if (!res.ok) throw await apiError(res)
  return (await res.json()) as DvirListPage
}

export interface DvirTire {
  pos: string
  rating: TireRating
  tread: number | null
  note: string
}

export interface DvirStep {
  id: number
  pos: number
  type: WorkflowStepType
  label: string
  category: string
  required: boolean
  /** 'ok' | 'defect' en chequeos y fotos; null en firma y lectura. */
  verdict: string | null
  /** La lectura (odómetro) o el layout del paso de llantas. */
  value: string
  note: string
  /** Fotos del paso (firma incluida), con lápidas. Las de un paso con
   *  defecto pasan al defecto al enviar: se leen en `defects[].photos`. */
  photos: EvidencePhoto[]
  tires?: DvirTire[]
}

export interface DvirDefect {
  id: number
  detail: string
  category: string
  tire_pos: string
  status: 'open' | 'resolved' | string
  resolution: DefectResolution | ''
  resolved_at: string | null
  opened_at: string | null
  walkaround_step_id: number | null
  photos: EvidencePhoto[]
}

export interface DvirDetail extends DvirRow {
  workflow_name: string
  /** El mapa de llantas que se inspeccionó, o null si no hubo paso de llantas. */
  layout: UnitLayout | null
  steps: DvirStep[]
  defects: DvirDefect[]
}

export async function getDvir(id: number): Promise<DvirDetail> {
  const res = await apiFetch(`/api/dvirs/${id}`)
  if (!res.ok) throw await apiError(res)
  return (await res.json()) as DvirDetail
}
