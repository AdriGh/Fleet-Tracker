// Waiting on parts (§4.4.4): stats.waiting_parts, la OT más vieja que espera
// y el salto al filtro del Shop floor.
import { fmtInt } from '../../cockpit/format'
import { fmtAgeDays } from '../../cockpit/time'
import { woNo } from '../../cockpit/wo'
import { Btn, Icon, MetricLabel } from '../../components/cockpit'
import { Delta } from './Delta'
import { TrendChart } from './TrendChart'
import type { DashCounts } from './counts'
import { useMetricHistory } from './history'

const LABEL_ID = 'dsh-wait-label'

type WaitingCardProps = {
  counts: DashCounts
  onRetry: () => void
  onShowInShop: () => void
}

export function WaitingCard({ counts, onRetry, onShowInShop }: WaitingCardProps) {
  const history = useMetricHistory('waiting_parts')
  const state = counts.woState
  const n = counts.waiting
  const points = history.points

  let body
  if (state === 'loading') {
    body = (
      <>
        <div className="fx-metric-row"><span className="ck-skel ck-skel--value dsh-skel-v" /></div>
        <span className="ck-skel ck-skel--sub dsh-skel-ctx" />
      </>
    )
  } else if (state === 'error') {
    body = (
      <>
        <div className="fx-metric-row"><p className="fx-metric-value">—</p></div>
        <p className="fx-metric-context">Couldn’t load work orders.</p>
        <div className="fx-metric-foot"><Btn kind="quiet" size="sm" onClick={onRetry}>Try again</Btn></div>
      </>
    )
  } else {
    const o = counts.oldest
    body = (
      <>
        <div className="fx-metric-row">
          <p className="fx-metric-value">{fmtInt(n)}<span className="sr-only"> waiting on parts</span></p>
          {points && <TrendChart variant="spark" values={points.map((p) => p.value)} label="Waiting on parts" className="dsh-chart-spark" />}
        </div>
        {n === 0 ? (
          <p className="fx-metric-context">None waiting</p>
        ) : o ? (
          <p className="fx-metric-context">Oldest {fmtAgeDays(o.days)} · #{woNo(o.wo)}</p>
        ) : null}
        <div className="fx-metric-foot">
          {points && points.length >= 8
            ? <Delta now={points[points.length - 1].value} before={points[points.length - 8].value} />
            : <span />}
          <button type="button" className="fx-link-quiet dsh-foot-link" onClick={onShowInShop}>
            Show in Shop floor
            <Icon name="arrowDown" size={16} />
          </button>
        </div>
      </>
    )
  }

  return (
    <article className="fx-tile dsh-wait" aria-labelledby={LABEL_ID} aria-busy={state === 'loading' || undefined}>
      <MetricLabel icon="stParts" warn={state === 'ready' && n > 0} id={LABEL_ID}>Waiting on parts</MetricLabel>
      {body}
    </article>
  )
}
