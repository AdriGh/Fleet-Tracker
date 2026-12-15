// PM & DOT overdue (§4.4.3): cifra roja solo si hay vencidos, barra PM/DOT
// con la leyenda que lleva a cada tablero (DOT en 0 también se lee), y "due
// soon". Sin historia, el pie lleva solo el link (la nota va debajo de la fila).
import { fmtInt } from '../../cockpit/format'
import { useNav } from '../../cockpit/nav'
import { Btn, MetricLabel } from '../../components/cockpit'
import { Delta } from './Delta'
import { SplitBar } from './SplitBar'
import type { DashCounts } from './counts'
import { useMetricHistory } from './history'

const LABEL_ID = 'dsh-pm-label'

export function PmDotCard({ counts, onRetry }: { counts: DashCounts; onRetry: () => void }) {
  const nav = useNav()
  const history = useMetricHistory('pm_dot_overdue')
  const state = counts.attnState
  const a = counts.attn
  const total = a.overduePm + a.overdueDot
  const points = history.points

  const link = (
    <button type="button" className="fx-link-quiet dsh-foot-link" onClick={() => nav.navigate('pm')}>
      Open PM Tracker
    </button>
  )

  let body
  if (state === 'loading') {
    body = (
      <>
        <div className="fx-metric-row"><span className="ck-skel ck-skel--value dsh-skel-v" /></div>
        <span className="ck-skel ck-skel--sub dsh-skel-ctx" />
      </>
    )
  } else if (state === 'error' || !a.available) {
    body = (
      <>
        <div className="fx-metric-row"><p className="fx-metric-value">—</p></div>
        <p className="fx-metric-context">{state === 'error' ? 'Couldn’t load PM and DOT.' : 'Needs odometer data'}</p>
        <div className="fx-metric-foot">
          {state === 'error' ? <Btn kind="quiet" size="sm" onClick={onRetry}>Try again</Btn> : <span />}
          {link}
        </div>
      </>
    )
  } else {
    body = (
      <>
        <div className="fx-metric-row">
          <p className={'fx-metric-value' + (total > 0 ? ' is-urgent' : '')}>
            {fmtInt(total)}<span className="sr-only"> overdue</span>
          </p>
          {total > 0 && (
            <SplitBar
              legendZero
              segments={[
                {
                  key: 'pm', value: a.overduePm, label: 'PM', tone: 'm1',
                  onClick: () => nav.navigate('pm'), name: `${fmtInt(a.overduePm)} PM overdue. Open PM Tracker`,
                },
                {
                  key: 'dot', value: a.overdueDot, label: 'DOT', tone: 'm2',
                  onClick: () => nav.navigate('dot'), name: `${fmtInt(a.overdueDot)} DOT overdue. Open DOT Inspections`,
                },
              ]}
            />
          )}
        </div>
        <p className="fx-metric-context">{a.upcoming > 0 ? `${fmtInt(a.upcoming)} due soon` : 'Nothing due soon'}</p>
        <div className="fx-metric-foot">
          {points && points.length >= 8
            ? <Delta now={points[points.length - 1].value} before={points[points.length - 8].value} />
            : <span />}
          {link}
        </div>
      </>
    )
  }

  return (
    <article className="fx-tile dsh-pm" aria-labelledby={LABEL_ID} aria-busy={state === 'loading' || undefined}>
      <MetricLabel icon="pm" id={LABEL_ID}>PM &amp; DOT overdue</MetricLabel>
      {body}
    </article>
  )
}
