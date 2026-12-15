// Hero del bento (§4.4.1): OT activas (stats), listas para facturar, delta
// contra la semana pasada y el gráfico de 14 días derivado de la lista.
import { useMemo } from 'react'
import type { WorkOrder } from '../../api'
import { fmtInt } from '../../cockpit/format'
import { Btn, MetricLabel } from '../../components/cockpit'
import { Delta } from './Delta'
import { TrendChart } from './TrendChart'
import { activeSeries, localDay } from './activeSeries'
import type { DashCounts } from './counts'

const LABEL_ID = 'dsh-active-label'
const NO_WOS: WorkOrder[] = []

type ActiveCardProps = {
  counts: DashCounts
  wos?: WorkOrder[]
  truncated: boolean
  now: number
  onRetry: () => void
}

export function ActiveCard({ counts, wos, truncated, now, onRetry }: ActiveCardProps) {
  const state = counts.woState
  const list = wos ?? NO_WOS
  // La serie cambia con la lista o con el día; no con cada tic del reloj.
  const today = localDay(new Date(now))
  const series = useMemo(() => activeSeries(list, new Date(`${today}T12:00:00`)), [list, today])
  const values = series.map((p) => p.value)
  const today14 = values[values.length - 1]
  const weekAgo = values[values.length - 8]
  // Sin OT activas ni hoy ni hace una semana, el delta no dice nada: no va.
  const showDelta = !truncated && !(today14 === 0 && weekAgo === 0)

  return (
    <article
      className="fx-tile dsh-hero"
      aria-labelledby={LABEL_ID}
      aria-busy={state === 'loading' || undefined}
    >
      <MetricLabel icon="workorders" id={LABEL_ID}>Active work orders</MetricLabel>
      <div className="dsh-hero-body">
        <div className="dsh-hero-stat">
          {state === 'loading' && (
            <>
              <span className="ck-skel ck-skel--value dsh-skel-xl" />
              <span className="ck-skel ck-skel--sub dsh-skel-ctx" />
            </>
          )}
          {state === 'error' && (
            <>
              <p className="fx-metric-value is-xl">—</p>
              <p className="fx-metric-context">Couldn’t load work orders.</p>
              <div className="dsh-retry">
                <Btn kind="quiet" size="sm" onClick={onRetry}>Try again</Btn>
              </div>
            </>
          )}
          {state === 'ready' && (
            <>
              <p className="fx-metric-value is-xl">
                {fmtInt(counts.active)}<span className="sr-only"> active work orders</span>
              </p>
              <p className="fx-metric-context">
                {counts.completed > 0 ? `${fmtInt(counts.completed)} ready to invoice` : 'None ready to invoice'}
              </p>
              {showDelta && <Delta now={today14} before={weekAgo} />}
            </>
          )}
        </div>
        {state === 'ready' && (
          <TrendChart variant="hero" values={values} label="Active work orders" className="dsh-chart-hero" />
        )}
        {state === 'loading' && <span className="ck-skel dsh-chart-hero dsh-skel-chart" aria-hidden="true" />}
        {state === 'ready' && truncated && (
          <p className="dsh-note-small dsh-hero-note">Approximate: built from the latest 200 work orders.</p>
        )}
      </div>
    </article>
  )
}
