// Parts to reorder (§4.4.5): piezas en o bajo el punto de pedido, y las POs
// abiertas (estado propio: si caen las POs, la cifra sigue).
import { fmtInt, fmtMoney0, plural } from '../../cockpit/format'
import { useNav } from '../../cockpit/nav'
import { Btn, MetricLabel } from '../../components/cockpit'
import { Delta } from './Delta'
import { TrendChart } from './TrendChart'
import type { DashCounts } from './counts'
import { useMetricHistory } from './history'

const LABEL_ID = 'dsh-reorder-label'

type ReorderCardProps = {
  counts: DashCounts
  onRetryLow: () => void
}

export function ReorderCard({ counts, onRetryLow }: ReorderCardProps) {
  const nav = useNav()
  const history = useMetricHistory('parts_to_reorder')
  const state = counts.lowState
  const n = counts.low
  const points = history.points

  let value
  let context
  if (state === 'loading') {
    value = <span className="ck-skel ck-skel--value dsh-skel-v" />
    context = <span className="ck-skel ck-skel--sub dsh-skel-ctx" />
  } else if (state === 'error') {
    value = <p className="fx-metric-value">—</p>
    context = <p className="fx-metric-context">Couldn’t load parts.</p>
  } else {
    value = <p className="fx-metric-value">{fmtInt(n)}<span className="sr-only"> parts to reorder</span></p>
    if (n === 0) context = <p className="fx-metric-context">All parts above reorder point</p>
    else if (counts.poState === 'loading') context = <span className="ck-skel ck-skel--sub dsh-skel-ctx" />
    else if (counts.poState === 'error') context = <p className="fx-metric-context">Couldn’t load POs.</p>
    else if (counts.openPos > 0) {
      context = (
        <p className="fx-metric-context">
          {plural(counts.openPos, 'PO')} open · {fmtMoney0(counts.openValue)} not received
        </p>
      )
    } else context = <p className="fx-metric-context">No open POs</p>
  }

  return (
    <article className="fx-tile dsh-reorder" aria-labelledby={LABEL_ID} aria-busy={state === 'loading' || undefined}>
      <MetricLabel icon="purchasing" id={LABEL_ID}>Parts to reorder</MetricLabel>
      <div className="fx-metric-row">
        {value}
        {state === 'ready' && points && (
          <TrendChart variant="spark" values={points.map((p) => p.value)} label="Parts to reorder" className="dsh-chart-spark" />
        )}
      </div>
      {context}
      {/* Mientras carga, solo esqueletos (como las otras tarjetas). */}
      {state !== 'loading' && (
        <div className="fx-metric-foot">
          {state === 'error'
            ? <Btn kind="quiet" size="sm" onClick={onRetryLow}>Try again</Btn>
            : points && points.length >= 8
              ? <Delta now={points[points.length - 1].value} before={points[points.length - 8].value} />
              : <span />}
          <button type="button" className="fx-link-quiet dsh-foot-link" onClick={() => nav.navigate('purchasing')}>
            Open Purchasing
          </button>
        </div>
      )}
    </article>
  )
}
