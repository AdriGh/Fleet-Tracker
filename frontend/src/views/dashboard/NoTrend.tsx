import type { HistoryMetric } from './history'

const NAMES: Record<HistoryMetric, string> = {
  pm_dot_overdue: 'PM & DOT',
  waiting_parts: 'waiting on parts',
  parts_to_reorder: 'parts to reorder',
}

/**
 * Sin historia diaria (§4.5): una sola línea debajo de la fila 2 del bento, en
 * lugar de repetirla en el pie de cada tarjeta. Nombra las métricas que no
 * tienen tendencia ni delta.
 */
export function NoTrend({ metrics }: { metrics: HistoryMetric[] }) {
  if (!metrics.length) return null
  const names = metrics.map((m) => NAMES[m])
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0]
  return <p className="dsh-notrend">No trend yet for {list} · daily history isn’t recorded</p>
}
