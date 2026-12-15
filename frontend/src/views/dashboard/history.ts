// Historia diaria de las métricas sin fuente (§4.5). Hoy devuelve null.
import type { DailyPoint } from './activeSeries'

export type HistoryMetric = 'waiting_parts' | 'parts_to_reorder' | 'pm_dot_overdue'

export type MetricHistory = { points: DailyPoint[] | null; isPending: boolean; isError: boolean }

const NO_HISTORY: MetricHistory = { points: null, isPending: false, isError: false }

/**
 * Historia diaria de 14 días de una métrica. Hoy el backend no guarda una foto
 * diaria: devuelve { points: null } sin pedir nada. Cuando exista el endpoint,
 * se cambia solo esta función (y el hook pasa a ser una query).
 */
export function useMetricHistory(metric: HistoryMetric): MetricHistory {
  void metric
  return NO_HISTORY
}

/**
 * Las métricas de la fila 2 que todavía no tienen historia: deciden la nota
 * única debajo de la fila (NoTrend), en lugar de repetirla en cada pie.
 */
export function useMissingHistory(): HistoryMetric[] {
  const pm = useMetricHistory('pm_dot_overdue')
  const waiting = useMetricHistory('waiting_parts')
  const reorder = useMetricHistory('parts_to_reorder')
  const missing: HistoryMetric[] = []
  if (!pm.points) missing.push('pm_dot_overdue')
  if (!waiting.points) missing.push('waiting_parts')
  if (!reorder.points) missing.push('parts_to_reorder')
  return missing
}
