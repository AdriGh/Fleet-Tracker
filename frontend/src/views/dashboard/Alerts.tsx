// Alerts (§4.8, reemplaza a EventsPanel): el único lugar donde se ven y se
// reconocen los eventos de alerta. Ack por ids, solo con alerts.manage.
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ackAlertEvents, type AlertEvent, type WorkOrder } from '../../api'
import { fmtInt, plural } from '../../cockpit/format'
import { fmtServerDate, serverClock } from '../../cockpit/time'
import { woLabel } from '../../cockpit/wo'
import { Btn, Led, PanelState, type LedTone } from '../../components/cockpit'
import { usePerms } from '../../perms'
import { notifyErr, notifyOk } from '../../toast'
import { SECTION, announce, eventMessage, eventWoId, focusEl, titleId, type Load } from './dashData'

const ID = SECTION.alerts
const TITLE = titleId(ID)

/** Fecha y hora literales del servidor, sin relativos: "Dec 9, 2026 · 14:02". */
function when(ts: string): string {
  const clock = serverClock(ts)
  const date = fmtServerDate(ts)
  return clock ? `${date} · ${clock}` : date
}

/** Punto según el tipo: reefer (falla o temperatura) en rojo, el resto ámbar; reconocidos, hueco. */
function ledTone(e: AlertEvent): LedTone {
  if (e.acked) return 'off'
  if (e.rule === 'reefer_fault_wo' || e.rule === 'reefer_temp') return 'danger'
  return 'warn'
}

type AlertsProps = {
  state: Load
  events: AlertEvent[]
  error: unknown
  wos: WorkOrder[]
  onRetry: () => void
  onOpenWo: (woId: number, el: HTMLElement) => void
}

export function Alerts({ state, events, error, wos, onRetry, onOpenWo }: AlertsProps) {
  const qc = useQueryClient()
  const { can } = usePerms()
  const canAck = can('alerts.manage')
  const [pending, setPending] = useState<number | 'all' | null>(null)

  const unacked = events.filter((e) => !e.acked)
  const byId = new Map(wos.map((w) => [w.id, w]))

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['alert-events'] }),
    qc.invalidateQueries({ queryKey: ['alert-events-unacked'] }),
  ])

  // Después de un ack por fila, el foco pasa al ack siguiente (o al anterior,
  // o al título) para no perderse en <body> cuando el botón desaparece.
  const focusAfter = (order: number[], id: number) => {
    requestAnimationFrame(() => {
      const root = document.getElementById(ID)
      const at = order.indexOf(id)
      const candidates = [...order.slice(at + 1), ...order.slice(0, at).reverse()]
      for (const other of candidates) {
        const btn = root?.querySelector<HTMLElement>(`.dsh-al-ack[data-id="${other}"]`)
        if (btn) { btn.focus(); return }
      }
      focusEl(document.getElementById(TITLE))
    })
  }

  const ackOne = async (e: AlertEvent) => {
    if (pending != null) return
    const order = unacked.map((x) => x.id)
    setPending(e.id)
    try {
      await ackAlertEvents([e.id])
      await refresh()
      announce('Alert acknowledged.')
      focusAfter(order, e.id)
    } catch (err) {
      notifyErr('Couldn’t acknowledge', err)
    } finally {
      setPending(null)
    }
  }

  const ackShown = async () => {
    const ids = unacked.map((e) => e.id)
    if (pending != null || ids.length === 0) return
    setPending('all')
    try {
      await ackAlertEvents(ids)
      notifyOk(`Acknowledged ${plural(ids.length, 'alert')}.`)
      await refresh()
      requestAnimationFrame(() => focusEl(document.getElementById(TITLE)))
    } catch (err) {
      notifyErr('Couldn’t acknowledge', err)
    } finally {
      setPending(null)
    }
  }

  let body: ReactNode
  if (state !== 'ready') {
    body = <PanelState status={state} what="alerts" error={error} rows={4} onRetry={onRetry} />
  } else if (events.length === 0) {
    body = <p className="dsh-al-empty">No alerts.</p>
  } else {
    body = (
      <ul className="dsh-al-list">
        {events.map((e) => {
          const woId = eventWoId(e)
          const wo = woId != null ? byId.get(woId) : undefined
          const msg = eventMessage(e)
          return (
            <li key={e.id} className={'dsh-al' + (e.acked ? ' is-acked' : '')}>
              <Led tone={ledTone(e)} />
              <span className="dsh-al-msg">
                {e.unit && <span className="dsh-al-unit">{e.unit}</span>}
                <span>{msg}</span>
                {e.acked && <span className="sr-only"> (acknowledged)</span>}
              </span>
              <span className="dsh-al-time">{when(e.ts)}</span>
              <span className="dsh-al-actions">
                {woId != null && (
                  <button
                    type="button"
                    className="fx-link dsh-al-wo"
                    data-wo={woId}
                    onClick={(ev) => onOpenWo(woId, ev.currentTarget)}
                  >
                    {wo ? woLabel(wo) : 'Open work order'}
                  </button>
                )}
                {!e.acked && canAck && (
                  <Btn
                    kind="quiet"
                    size="sm"
                    className="dsh-al-ack"
                    data-id={e.id}
                    aria-label={`Acknowledge: ${e.unit ? `${e.unit} · ` : ''}${e.rule_label}`}
                    loading={pending === e.id}
                    aria-disabled={(pending != null && pending !== e.id) || undefined}
                    onClick={() => { void ackOne(e) }}
                  >
                    Acknowledge
                  </Btn>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <section className="dsh-alerts" id={ID} aria-labelledby={TITLE}>
      <div className="fx-section-head dsh-al-head">
        <div className="fx-section-title">
          <h2 className="fx-h2" id={TITLE} tabIndex={-1}>Alerts</h2>
          {state === 'ready' && (
            <span className="fx-count"><b>{fmtInt(unacked.length)}</b> new</span>
          )}
        </div>
      </div>
      <div className="ck-panel dsh-al-panel">
        {body}
        {state === 'ready' && canAck && unacked.length > 1 && (
          <div className="ck-panel-foot dsh-al-foot">
            <span />
            <Btn size="sm" loading={pending === 'all'} onClick={() => { void ackShown() }}>
              Acknowledge {fmtInt(unacked.length)} shown
            </Btn>
          </div>
        )}
      </div>
    </section>
  )
}
