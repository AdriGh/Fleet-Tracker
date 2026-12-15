// Reefers: fuente del feed, severidad, desvío, marcador [rf:CODE] y la WO
// manual desde una falla (§2.9). Funciones puras.
import type { ReeferAlarm, ReeferResponse, ReeferUnit, createWorkOrder } from '../api'
import { tzAgoMs } from './time'

export type FeedSource = 'live' | 'simulator' | 'simulated' | 'unavailable' | 'locked'

/**
 * locked → 'locked'; sin datos o !available → 'unavailable'; demo pedida a
 * propósito → 'simulator'; demo de fallback (sin credenciales) → 'simulated';
 * si no → 'live'.
 */
export function feedSource(data: ReeferResponse | undefined, locked: boolean): FeedSource {
  if (locked) return 'locked'
  if (!data || !data.available) return 'unavailable'
  if (data.demo && data.demo_explicit) return 'simulator'
  if (data.demo) return 'simulated'
  return 'live'
}

/** Regla de hoy del Dashboard: datos reales o el simulador pedido a propósito. */
export function isLiveFeed(data?: ReeferResponse): boolean {
  return !!data?.available && (!data.demo || !!data.demo_explicit)
}

// Labels propios: nunca se muestra el id crudo del proveedor ni una marca.
const OWN_LABELS: ReadonlySet<string> = new Set(['OEM telematics', 'Tracker server', 'Simulator', 'Reefer feed'])

export function sourceLabel(raw?: string | null): string {
  const s = (raw ?? '').trim()
  if (OWN_LABELS.has(s)) return s
  switch (s.toLowerCase()) {
    case 'lynx':
    case 'thermoking':
      return 'OEM telematics'
    case 'traccar':
      return 'Tracker server'
    case 'demo':
      return 'Simulator'
    default:
      return 'Reefer feed'
  }
}

/** Alarmas del tracker que nunca abren WO. */
export const WO_SKIP_CODES: ReadonlySet<string> = new Set(['no_data', 'low_battery'])

/** 1 ok-to-run · 2 check · 3 immediate (comentario de api.ts). */
export const SEV_LABEL: Record<number, string> = { 1: 'OK to run', 2: 'Check', 3: 'Immediate' }

export function sevOf(a: ReeferAlarm): number {
  return Number(a.severity) || 0
}

export function maxSev(u: ReeferUnit): number {
  return (u.alarms ?? []).reduce((m, a) => Math.max(m, sevOf(a)), 0)
}

/** return_f − setpoint_f */
export function devOf(u: ReeferUnit): number | null {
  if (u.setpoint_f == null || u.return_f == null) return null
  return u.return_f - u.setpoint_f
}

// Copia de ReeferPage: ≤2 ok, ≤5 warn, si no danger; '' sin datos.
export function devTone(u: ReeferUnit): '' | 'ok' | 'warn' | 'danger' {
  if (u.setpoint_f == null || u.return_f == null) return ''
  const d = Math.abs(u.return_f - u.setpoint_f)
  if (d <= 2) return 'ok'
  if (d <= 5) return 'warn'
  return 'danger'
}

// Copia de ReeferPage: alto = ok, bajo = warn/danger.
export function fuelTone(v: number | null): '' | 'ok' | 'warn' | 'danger' {
  if (v == null) return ''
  if (v < 15) return 'danger'
  if (v < 25) return 'warn'
  return 'ok'
}

export const STALE_MS = 15 * 60_000

/** El último reporte de la unidad (ISO con zona) tiene más de 15 min. */
export function isStale(u: ReeferUnit, now = Date.now()): boolean {
  const ago = tzAgoMs(u.updated, now)
  return ago != null && ago > STALE_MS
}

export const rfMarker = (code: string) => `[rf:${code}]`

export function rfCodeOf(complaint: string): string | null {
  const m = (complaint || '').match(/\[rf:([^\]]+)\]/)
  return m ? m[1].trim() : null
}

export function stripRfMarker(text: string): string {
  return text.replace(/\s*\[rf:[^\]]+\]/g, '').trimEnd()
}

/** Conserva el marcador del complaint original al editarlo (dedupe del backend). */
export function withRfMarker(edited: string, original: string): string {
  const m = original.match(/\[rf:[^\]]+\]/)
  return m ? `${stripRfMarker(edited)}\n${m[0]}` : edited
}

// --- Copia idéntica de WorkOrdersPage.tsx (tipo + función) ----------------
// El backend incrusta el snapshot de la alarma en el complaint con un
// formato estable ("Code <X>: <desc>." / "Operator action: <act>." /
// "Snapshot: setpoint N°F, return N°F, mode <m>." / "[rf:<X>]"). Esto parsea
// ESE texto real; si un campo no está, se omite la celda.
export type FaultDiag = {
  code?: string
  desc?: string
  action?: string
  source?: string
  cells: { k: string; v: string; u?: string }[]
}
export function parseReeferFault(complaint: string): FaultDiag | null {
  const text = complaint || ''
  const diag: FaultDiag = { cells: [] }
  const code = text.match(/\[rf:([^\]]+)\]/)
    || text.match(/\bCode\s+([^\s:]+)/i)
  if (code) diag.code = code[1].trim()
  const desc = text.match(/\bCode\s+[^\s:]+:\s*([^\n.]+)/i)
  if (desc) diag.desc = desc[1].trim()
  const action = text.match(/Operator action:\s*([^\n.]+)/i)
  if (action) diag.action = action[1].trim()
  const src = text.match(/\(([^)]+)\)\.?\s*\n/) // "...on UNIT (source)."
  if (src) diag.source = src[1].trim()
  // Celdas del snapshot: solo las realmente presentes en el texto.
  const setp = text.match(/setpoint\s+(-?[\d.]+)\s*°?F/i)
  if (setp) diag.cells.push({ k: 'Setpoint', v: setp[1], u: '°F' })
  const ret = text.match(/return\s+(-?[\d.]+)\s*°?F/i)
  if (ret) diag.cells.push({ k: 'Return air', v: ret[1], u: '°F' })
  const sup = text.match(/(?:supply|discharge)\s+(-?[\d.]+)\s*°?F/i)
  if (sup) diag.cells.push({ k: 'Supply', v: sup[1], u: '°F' })
  const mode = text.match(/mode\s+([A-Za-z0-9_-]+)/i)
  if (mode) diag.cells.push({ k: 'Run mode', v: mode[1] })
  // Solo vale la pena la tarjeta si hay código o al menos una celda real.
  return (diag.code || diag.cells.length) ? diag : null
}

/**
 * WO manual desde una falla, con el formato del backend (reefer_wo.py) para
 * que parseReeferFault y la dedupe del backend la reconozcan. Números en
 * ASCII con String(n): nunca fmtTemp ni U+2212.
 */
export function buildReeferWo(
  u: ReeferUnit, a: ReeferAlarm, srcLabel: string,
): Parameters<typeof createWorkOrder>[0] {
  const code = String(a.code).trim()
  const desc = (a.description || '').trim()
  const action = (a.operator_action || '').trim()
  const ctx = [
    u.setpoint_f != null ? `setpoint ${u.setpoint_f}°F` : null,
    u.return_f != null ? `return ${u.return_f}°F` : null,
    u.run_mode ? `mode ${u.run_mode}` : null,
  ].filter(Boolean)
  return {
    unit: u.unit,
    company: u.company || undefined,
    source: 'reefer',
    priority: sevOf(a) >= 3 ? 'high' : 'normal',
    title: (`Reefer fault ${code}` + (desc ? `: ${desc}` : '')).slice(0, 140),
    complaint:
      `Opened by hand from a reefer fault on ${u.unit} (${srcLabel}).\n`
      + `Code ${code}: ${desc || 'fault reported'}.\n`
      + (action ? `Operator action: ${action}.\n` : '')
      + (ctx.length ? `Snapshot: ${ctx.join(', ')}.\n` : '')
      + rfMarker(code),
  }
}
