// Etapas del drawer (§5.2, rediseño fusión): una fila de chips sin ticks.
// Las pasadas llevan check y contorno, la actual va en bloque de tinta y las
// futuras en --ink-3. Debajo, solo fechas reales en forma literal y las
// compuertas anticipadas de gateHint (el botón queda aria-disabled con el
// motivo). Sin maint.edit es solo lectura.
import { useId, useState } from 'react'
import type { WorkOrder, WoStatus } from '../../api'
import { Icon, Switch } from '../../components/cockpit'
import { fmtServerDate } from '../../cockpit/time'
import { WO_LABEL, gateHint } from '../../cockpit/wo'
import { PIPELINE } from './meta'

type Props = {
  wo: WorkOrder
  busy: boolean
  editable: boolean
  canInvoice: boolean
  onGo: (s: WoStatus) => void
  onWaiting: (v: boolean) => void
}

export function StageBar({ wo, busy, editable, canInvoice, onGo, onWaiting }: Props) {
  const baseId = useId()
  const [hover, setHover] = useState<number | null>(null)
  const idx = PIPELINE.indexOf(wo.status)
  const dates: Partial<Record<WoStatus, string | null>> = {
    open: wo.created_at,
    completed: wo.closed_at,
    invoiced: wo.invoiced_at,
  }
  const steps = PIPELINE.map((s, i) => ({
    s,
    i,
    state: i < idx ? 'past' : i === idx ? 'now' : 'future',
    gate: editable && i !== idx ? gateHint(wo, s, canInvoice) : null,
  }))
  const hints = [...new Set(steps.map((x) => x.gate).filter((g): g is string => !!g))]
  const hintId = (g: string) => `${baseId}-gate-${hints.indexOf(g)}`

  return (
    <section className="ud-sec wov-sec" aria-labelledby={`${baseId}-h`}>
      <h3 id={`${baseId}-h`}>Stage</h3>
      <ol className="wov-stagebar" onMouseLeave={() => setHover(null)}>
        {steps.map(({ s, i, state, gate }) => {
          const label = WO_LABEL[s]
          const preview = editable && hover != null && i > idx && i <= hover && !gate
          const date = dates[s]
          const inner = (
            <>
              {state === 'past' && <Icon name="stDone" size={16} className="wov-stage-check" />}
              <span className="wov-stage-label">{label}</span>
            </>
          )
          return (
            <li key={s} className={`wov-stage is-${state}` + (preview ? ' is-preview' : '')}>
              {editable ? (
                <button
                  type="button"
                  className="wov-stage-btn"
                  aria-label={state === 'now' ? `${label}, current stage`
                    : state === 'past' ? `Back to ${label}` : `Move to ${label}`}
                  aria-current={state === 'now' ? 'step' : undefined}
                  aria-disabled={busy || state === 'now' || gate != null || undefined}
                  aria-describedby={gate ? hintId(gate) : undefined}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onClick={() => {
                    if (busy || state === 'now' || gate) return
                    onGo(s)
                  }}
                >
                  {inner}
                </button>
              ) : (
                <span className="wov-stage-btn" aria-current={state === 'now' ? 'step' : undefined}>
                  {inner}
                  {state === 'now' && <span className="sr-only">, current stage</span>}
                </span>
              )}
              <span className="wov-stage-date">{date ? fmtServerDate(date) : ''}</span>
            </li>
          )
        })}
      </ol>
      {hints.length > 0 && (
        <div className="wov-gates">
          {hints.map((g, i) => <p key={g} id={`${baseId}-gate-${i}`} className="wov-gate">{g}</p>)}
        </div>
      )}
      <div className="wov-waiting">
        <Switch
          checked={wo.waiting_parts}
          onChange={onWaiting}
          label="Waiting for parts"
          disabled={!editable}
        />
      </div>
    </section>
  )
}
