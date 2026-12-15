import { Fragment } from 'react'
import type { ReeferResponse, ReeferUnit } from '../../api'
import { Icon, Pill, SortHeader } from '../../components/cockpit'
import type { FaultLink } from '../../cockpit/bridge'
import { fmtAgo, fmtDelta, fmtTemp } from '../../cockpit/format'
import { useRowNav } from '../../cockpit/hooks'
import { SEV_LABEL, devOf, devTone, fuelTone, isStale, sevOf } from '../../cockpit/reefer'
import { tzAgoMs } from '../../cockpit/time'
import type { BridgeState } from '../../cockpit/useBridge'
import { woNo } from '../../cockpit/wo'
import {
  TABLE_ID, alarmTitle, alarmsBySeverity, canRemote, domId, rowBtnId, sortCaption, stateClass,
  type CcSort, type CcSortKey,
} from './model'
import { UnitDetail } from './UnitDetail'

type Props = {
  units: ReeferUnit[]
  data: ReeferResponse | undefined
  faultsOf: (unit: string) => FaultLink[]
  sort: CcSort
  onSort: (key: CcSortKey) => void
  expanded: string | null
  onToggle: (unitId: string) => void
  now: number
  canFleetEdit: boolean
  bridge: BridgeState
  onOpenWo: (woId: number) => void
}

function sevTone(sev: number): 'danger' | 'warn' | 'neutral' {
  return sev >= 3 ? 'danger' : sev === 2 ? 'warn' : 'neutral'
}

/**
 * Tabla aprobada de Cold Chain: mismas 10 columnas en el mismo orden,
 * temperaturas y fuel centrados, celdas .rt-* (tonos ok/warn/danger del
 * rediseño fusión, §5.3). Cada fila expande el detalle; ↑/↓/Home/End mueven
 * entre filas.
 */
export function ReeferTable({
  units, data, faultsOf, sort, onSort, expanded, onToggle, now, canFleetEdit, bridge, onOpenWo,
}: Props) {
  const rowNav = useRowNav()

  return (
    <div className="ck-table-wrap cc-table-wrap">
      <table id={TABLE_ID} className="ck-table cc-table reefer-table">
        <caption className="sr-only">{sortCaption(sort)}</caption>
        <colgroup>
          <col className="cc-col-unit" />
          <col className="cc-col-sp" />
          <col className="cc-col-ret" />
          <col className="cc-col-sup" />
          <col className="cc-col-amb" />
          <col className="cc-col-mode" />
          <col className="cc-col-fuel" />
          <col className="cc-col-door" />
          <col className="cc-col-alarms" />
          <col className="cc-col-upd" />
        </colgroup>
        <thead>
          <tr>
            <SortHeader label="Unit" sortKey="unit" sort={sort} onSort={onSort} className="cc-cell-unit" />
            <th scope="col" className="center cc-th-plain">Setpoint</th>
            <SortHeader label="Return" sortKey="return" sort={sort} onSort={onSort} align="center" />
            <th scope="col" className="center cc-th-plain">Supply</th>
            <th scope="col" className="center cc-th-plain">Ambient</th>
            <th scope="col" className="cc-th-plain">Mode</th>
            <SortHeader label="Fuel" sortKey="fuel" sort={sort} onSort={onSort} align="center" />
            <th scope="col" className="cc-th-plain">Door</th>
            <th scope="col" className="cc-th-plain">Alarms</th>
            <SortHeader label="Updated" sortKey="updated" sort={sort} onSort={onSort} className="cc-th-upd" />
          </tr>
        </thead>
        <tbody onKeyDown={rowNav}>
          {units.map((u) => {
            const did = domId(u.id)
            const open = expanded === u.id
            const tone = devTone(u)
            const fTone = fuelTone(u.fuel_pct)
            const dev = devOf(u)
            const ago = tzAgoMs(u.updated, now)
            const stale = isStale(u, now)
            const remote = canRemote(u, data, canFleetEdit)
            const alarms = alarmsBySeverity(u)
            const linked = faultsOf(u.unit).find((f) => f.state === 'linked' && f.wo)?.wo
            const door = (u.door || '').trim()
            return (
              <Fragment key={u.id}>
                <tr className={'cc-row' + (open ? ' is-open' : '')} aria-selected={open} onClick={() => onToggle(u.id)}>
                  <td className="cc-cell-unit">
                    <span className="reefer-unit">
                      <span className={`reefer-state ${stateClass(u)}`} aria-hidden="true" />
                      <button
                        type="button"
                        id={rowBtnId(u.id)}
                        className="ck-rowbtn"
                        aria-expanded={open}
                        aria-controls={`cc-detail-${did}`}
                        aria-label={`Show details for ${u.unit}`}
                        onClick={(e) => { e.stopPropagation(); onToggle(u.id) }}
                      >
                        <strong>{u.unit}</strong>
                      </button>
                      {u.state && <span className="sr-only">Reefer {u.state}</span>}
                      {remote && <Pill tone="outline" size="sm">Remote</Pill>}
                    </span>
                  </td>
                  <td className="center cc-cell-sp" data-label="SP">{fmtTemp(u.setpoint_f)}</td>
                  <td className={'center cc-cell-ret' + (tone ? ` rt-${tone}` : '')}>
                    {fmtTemp(u.return_f)}
                    {dev != null && <small className="cc-delta">{fmtDelta(dev)}</small>}
                  </td>
                  <td className="center cc-cell-sup" data-label="Supply">{fmtTemp(u.supply_f)}</td>
                  <td className="center cc-cell-amb" data-label="Ambient">{fmtTemp(u.ambient_f)}</td>
                  <td className="cc-cell-mode" data-label="Mode">{u.run_mode || '—'}</td>
                  <td className={'center cc-cell-fuel' + (fTone ? ` rt-${fTone}` : '')} data-label="Fuel">
                    {u.fuel_pct != null ? `${u.fuel_pct}%` : '—'}
                  </td>
                  <td className="cc-cell-door" data-label="Door">
                    {door === 'Open' ? <Pill tone="warn" size="sm">Open</Pill>
                      : door ? <span className="cc-door">{door}</span> : <span className="cc-door">—</span>}
                  </td>
                  <td className={'cc-cell-alarms' + (alarms.length || linked ? '' : ' is-empty')}>
                    <span className="cc-alarms">
                      {alarms.length === 0 && <span className="cc-none">—</span>}
                      {alarms.slice(0, 2).map((a, i) => {
                        const sev = sevOf(a)
                        const code = a.code == null ? '' : String(a.code).trim()
                        return (
                          <Pill key={i} tone={sevTone(sev)} size="sm" title={alarmTitle(a)} className="cc-alarm">
                            {SEV_LABEL[sev] && <span className="sr-only">{SEV_LABEL[sev]}: </span>}
                            {code || '!'}
                          </Pill>
                        )
                      })}
                      {alarms.length > 2 && (
                        <span className="cc-alarm-more" title={alarms.slice(2).map(alarmTitle).join('\n')}>
                          +{alarms.length - 2}
                        </span>
                      )}
                      {linked && (
                        <button
                          type="button"
                          className="ck-link cc-wo-link"
                          onClick={(e) => { e.stopPropagation(); onOpenWo(linked.id) }}
                        >
                          <Icon name="arrowRight" size={16} />
                          WO #{woNo(linked)}
                        </button>
                      )}
                    </span>
                  </td>
                  <td className={'cc-cell-upd' + (stale ? ' is-stale' : '')}>
                    {ago != null ? fmtAgo(ago) : '—'}
                    {stale && <span className="sr-only"> Stale</span>}
                  </td>
                </tr>
                {open && (
                  <tr className="cc-detail-row">
                    <td colSpan={10} id={`cc-detail-${did}`} className="cc-detail-cell">
                      <div className="cc-detail-sticky">
                        <UnitDetail key={u.id} unit={u} bridge={bridge} remote={remote} now={now} onOpenWo={onOpenWo} />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
