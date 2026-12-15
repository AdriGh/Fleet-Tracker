// El puente falla de reefer → work order (§2.9). Puro: decide el estado de
// cada alarma de cada unidad contra la lista de WOs y la regla de alertas.
import type { ReeferAlarm, ReeferUnit, WorkOrder } from '../api'
import { WO_SKIP_CODES, rfMarker, sevOf } from './reefer'
import { ageDays, serverDiffMs } from './time'
import { DEDUP_STATUSES, LIVE_STATUSES } from './wo'

export type FaultState = 'linked' | 'pending' | 'below_min' | 'rule_off' | 'unknown' | 'simulated' | 'tracker'

export type BridgeRule = { status: 'on' | 'off' | 'unknown' | 'locked'; minSeverity: number; tempLimitF: number | null }

export interface FaultLink {
  key: string            // `${unit}|${code}` (o `${unit}|#${i}` si la alarma no tiene código)
  unit: ReeferUnit
  alarm: ReeferAlarm
  code: string           // '' si no tiene
  sev: number
  state: FaultState
  wo?: WorkOrder         // solo en linked
}

export const STATE_ORDER: FaultState[] = ['pending', 'linked', 'below_min', 'rule_off', 'unknown', 'simulated', 'tracker']

const unitCmp = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })

/**
 * Estado de cada falla (el primero que aplique): simulated → tracker (sin
 * código o código de tracker) → linked (WO reefer abierta de la misma unidad
 * con el marcador [rf:CODE]; vale aunque la regla esté apagada) → unknown →
 * rule_off → below_min → pending. Orden: severidad desc, STATE_ORDER, unidad.
 */
export function linkFaults(
  units: ReeferUnit[], wos: WorkOrder[], rule: BridgeRule, simulated: boolean,
): FaultLink[] {
  const open = wos.filter((w) => w.source === 'reefer' && DEDUP_STATUSES.has(w.status))
  const out: FaultLink[] = []
  const keys = new Set<string>()
  for (const u of units) {
    const unitId = (u.unit || '').trim()
    ;(u.alarms ?? []).forEach((a, i) => {
      const code = a.code == null ? '' : String(a.code).trim()
      const sev = sevOf(a)
      let key = code ? `${u.unit}|${code}` : `${u.unit}|#${i}`
      if (keys.has(key)) key = `${key}|#${i}`   // mismo código dos veces en la unidad
      keys.add(key)
      let state: FaultState
      let wo: WorkOrder | undefined
      if (simulated) state = 'simulated'
      else if (!code || WO_SKIP_CODES.has(code)) state = 'tracker'
      else {
        const marker = rfMarker(code)
        wo = open.find((w) => (w.unit || '').trim() === unitId && (w.complaint || '').includes(marker))
        if (wo) state = 'linked'
        else if (rule.status === 'unknown') state = 'unknown'
        else if (rule.status === 'off') state = 'rule_off'
        else if (sev < rule.minSeverity) state = 'below_min'
        else state = 'pending'
      }
      out.push(wo ? { key, unit: u, alarm: a, code, sev, state, wo } : { key, unit: u, alarm: a, code, sev, state })
    })
  }
  return out.sort((a, b) =>
    (b.sev - a.sev)
    || (STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state))
    || unitCmp(a.unit.unit, b.unit.unit))
}

export interface LoopStats { open: number; closed30d: number; medianCloseMs: number | null; truncated: boolean }

/**
 * Sobre las WOs de reefer: abiertas (LIVE_STATUSES), cerradas en los últimos
 * 30 días (fecha literal de closed_at) y la mediana de cierre
 * (closed_at − created_at, mismo reloj).
 */
export function loopStats(wos: WorkOrder[], truncated: boolean, now = new Date()): LoopStats {
  const reefer = wos.filter((w) => w.source === 'reefer')
  const open = reefer.filter((w) => LIVE_STATUSES.has(w.status)).length
  const closed = reefer.filter((w) => {
    const d = ageDays(w.closed_at, now)
    return d != null && d <= 30
  })
  const durs = closed
    .map((w) => serverDiffMs(w.created_at, w.closed_at))
    .filter((d): d is number => d != null && d >= 0)
    .sort((a, b) => a - b)
  const n = durs.length
  const medianCloseMs = n === 0 ? null
    : n % 2 ? durs[(n - 1) / 2] : (durs[n / 2 - 1] + durs[n / 2]) / 2
  return { open, closed30d: closed.length, medianCloseMs, truncated }
}
