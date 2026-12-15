import type { ReeferUnit } from '../../api'
import { FaultTickets, Icon, Pill } from '../../components/cockpit'
import type { BridgeState } from '../../cockpit/useBridge'
import { fmtAgo, fmtTemp } from '../../cockpit/format'
import { useNav } from '../../cockpit/nav'
import { fuelTone, isStale } from '../../cockpit/reefer'
import { tzAgoMs } from '../../cockpit/time'
import { DevChip } from '../workorders/bits'
import { ReeferChart24h } from './ReeferChart24h'
import { RemoteControl } from './RemoteControl'

type Props = {
  unit: ReeferUnit
  bridge: BridgeState
  remote: boolean
  now: number
  onOpenWo: (woId: number) => void
}

/**
 * Detalle de la fila expandida (§5.3): gráfico de 24 h a la izquierda;
 * lecturas, fallas, control y perfil a la derecha. El desvío va en texto con
 * el chip fx-dev y el combustible en texto con el tono de fuelTone (sin
 * escala ni riel).
 */
export function UnitDetail({ unit: u, bridge, remote, now, onOpenWo }: Props) {
  const nav = useNav()
  const fTone = fuelTone(u.fuel_pct)
  const ago = tzAgoMs(u.updated, now)
  const stale = isStale(u, now)
  const door = (u.door || '').trim()

  return (
    <div className="cc-detail">
      <div className="cc-detail-main">
        <ReeferChart24h unit={u} />
      </div>
      <div className="cc-detail-side">
        <dl className="cc-dl">
          <div className="cc-dl-row">
            <dt>Setpoint</dt>
            <dd className="ck-num">{fmtTemp(u.setpoint_f)}</dd>
          </div>
          <div className="cc-dl-row">
            <dt>Return</dt>
            <dd className="cc-dd-return">
              <span className="ck-num">{fmtTemp(u.return_f)}</span>
              <DevChip setpoint={u.setpoint_f} value={u.return_f} />
            </dd>
          </div>
          <div className="cc-dl-row">
            <dt>Supply</dt>
            <dd className="ck-num">{fmtTemp(u.supply_f)}</dd>
          </div>
          <div className="cc-dl-row">
            <dt>Ambient</dt>
            <dd className="ck-num ck-muted">{fmtTemp(u.ambient_f)}</dd>
          </div>
          <div className="cc-dl-row">
            <dt>Mode</dt>
            <dd>{u.run_mode || '—'}</dd>
          </div>
          <div className="cc-dl-row">
            <dt>Fuel</dt>
            <dd className={'ck-num cc-dd-fuel' + (fTone ? ` rt-${fTone}` : '')}>
              {u.fuel_pct != null ? `${u.fuel_pct}%` : '—'}
            </dd>
          </div>
          <div className="cc-dl-row">
            <dt>Door</dt>
            <dd>
              {door === 'Open' ? <Pill tone="warn" size="sm">Open</Pill>
                : door ? <span className="ck-muted">{door}</span> : '—'}
            </dd>
          </div>
          <div className="cc-dl-row">
            <dt>Updated</dt>
            <dd className={stale ? 'ck-warn' : undefined}>
              {ago != null ? fmtAgo(ago) : '—'}
              {stale && <span className="sr-only"> Stale</span>}
            </dd>
          </div>
        </dl>

        <div className="cc-detail-faults">
          <FaultTickets bridge={bridge} tone="plain" size="compact" unit={u.unit} onOpenWo={onOpenWo} />
        </div>

        {remote && <RemoteControl unit={u} simulator={bridge.source === 'simulator'} />}

        <div className="cc-detail-foot">
          <button type="button" className="fx-link" onClick={() => nav.openUnit(u.unit)}>
            Open unit profile <Icon name="arrowRight" size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
