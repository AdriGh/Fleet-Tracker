// Grid (§5.2): tarjetas de radio 12 con la acción principal estirada (sin
// botones anidados): número mono, unidad, título, origen, mecánico,
// prioridad, etapa y total. ↑/↓/Home/End recorren las tarjetas en orden de
// lectura.
import type { WorkOrder } from '../../api'
import { SourceBadge, WoStage } from '../../components/cockpit'
import { fmtMoney } from '../../cockpit/format'
import { useRowNav } from '../../cockpit/hooks'
import { ageDays, fmtAgeDays } from '../../cockpit/time'
import { isWaitingParts, originOf, woNo } from '../../cockpit/wo'
import { MechanicName, PriorityMark } from './bits'
import { LIST_CAP_NOTE, faultStrip, rowLabel } from './meta'

type Props = {
  rows: WorkOrder[]
  openId: number | null
  onOpen: (id: number) => void
  fresh: Set<number>
  truncated: boolean
}

export function WoGrid({ rows, openId, onOpen, fresh, truncated }: Props) {
  const rowNav = useRowNav()
  return (
    <>
      <ul className="wov-grid" aria-label="Work orders" onKeyDown={rowNav}>
        {rows.map((w) => {
          const strip = faultStrip(w)
          const selected = openId === w.id
          return (
            <li key={w.id} className={'ck-stretch wov-card' + (selected ? ' is-selected' : '')}>
              <div className="wov-card-top">
                <button
                  type="button"
                  className="ck-stretch-main ck-rowbtn ck-code wov-card-no"
                  data-wo-row={w.id}
                  aria-label={rowLabel(w)}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => onOpen(w.id)}
                >
                  #{woNo(w)}
                </button>
                <span className="wov-unit">{w.unit}</span>
                <span className="fx-age wov-card-age">{fmtAgeDays(ageDays(w.created_at))}</span>
              </div>
              <p className="wov-card-title" title={w.title}>{w.title}</p>
              {(originOf(w) !== 'manual' || strip) && (
                <p className="wov-card-src">
                  <SourceBadge source={w.source} status={w.status} compact
                    fresh={fresh.has(w.id) && originOf(w) === 'reefer'} />
                  {strip && <span className="wov-strip">{strip}</span>}
                </p>
              )}
              <div className="wov-card-meta">
                <MechanicName name={w.mechanic} />
                <PriorityMark priority={w.priority} />
              </div>
              <div className="wov-card-foot">
                <WoStage status={w.status} waitingParts={isWaitingParts(w)} compact />
                <span className="ck-num wov-card-total">{w.total ? fmtMoney(w.total) : '—'}</span>
              </div>
            </li>
          )
        })}
      </ul>
      {truncated && <p className="fx-note wov-cap wov-cap--loose">{LIST_CAP_NOTE}</p>}
    </>
  )
}
