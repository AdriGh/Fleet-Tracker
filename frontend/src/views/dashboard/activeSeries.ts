// Serie diaria de OT activas (§4.4.1), derivada de la lista de OT. Pura.
import type { WorkOrder } from '../../api'
import { serverDay } from '../../cockpit/time'
import { LIVE_STATUSES } from '../../cockpit/wo'

export interface DailyPoint { day: string; value: number }   // day = 'YYYY-MM-DD'

export const SERIES_DAYS = 14

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' de la fecha local (el mismo "hoy" que usa ageDays()). */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/**
 * 14 puntos, del más viejo a hoy, en días calendario locales. Para cada día D
 * cuenta las OT con serverDay(created_at) ≤ D y (closed_at nulo o
 * serverDay(closed_at) > D). El punto de hoy es el conteo de OT vivas
 * (LIVE_STATUSES) de la lista. Es aproximada: la lista tiene tope
 * (WO_LIST_CAP) y no guarda las OT que volvieron atrás de etapa.
 */
export function activeSeries(wos: WorkOrder[], now: Date): DailyPoint[] {
  const days: string[] = []
  for (let i = SERIES_DAYS - 1; i >= 0; i--) {
    days.push(localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)))
  }
  const spans = wos.map((w) => ({ open: serverDay(w.created_at), close: serverDay(w.closed_at) }))
  const out = days.map((day) => ({
    day,
    value: spans.filter((s) => s.open != null && s.open <= day && (s.close == null || s.close > day)).length,
  }))
  out[out.length - 1] = {
    day: days[days.length - 1],
    value: wos.filter((w) => LIVE_STATUSES.has(w.status)).length,
  }
  return out
}
