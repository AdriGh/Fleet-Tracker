// History (§5.2): WOs facturadas. El resumen de 30 días vive acá, en una
// línea fx-note (no en la fila de filtros). En ≤760, tarjetas apiladas.
import type { CSSProperties } from 'react'
import type { WoStats, WorkOrder } from '../../api'
import { SortHeader, SourceBadge } from '../../components/cockpit'
import { fmtInt, fmtMoney, fmtMoney0 } from '../../cockpit/format'
import { useMediaQuery, useRowNav, type SortState } from '../../cockpit/hooks'
import { fmtServerDate } from '../../cockpit/time'
import { originOf, woNo } from '../../cockpit/wo'
import { MechanicName } from './bits'
import { LIST_CAP_NOTE, rowLabel, type HistSortKey } from './meta'

const FIRST_DIR: Record<HistSortKey, 'asc' | 'desc'> = {
  wo: 'desc', unit: 'asc', invoiced: 'desc', total: 'desc',
}

const TABLE_MAX = { '--table-max': 'max(360px, calc(100vh - var(--sticky-top) - 320px))' } as CSSProperties

/**
 * "Last 30 days: 12 completed · $1,240 cost". completed_30d cuenta las WOs
 * completadas o facturadas con cierre en los últimos 30 días; cost_30d suma
 * sus líneas (stats() del backend).
 */
export function HistorySummary({ stats }: { stats?: WoStats }) {
  if (!stats) return null
  return (
    <p className="fx-note wov-hist-note">
      Last 30 days: <strong>{fmtInt(stats.completed_30d)}</strong> completed
      {' · '}<strong>{fmtMoney0(stats.cost_30d)}</strong> cost
    </p>
  )
}

type Props = {
  rows: WorkOrder[]
  sort: SortState<HistSortKey>
  onSort: (k: HistSortKey, defaultDir?: 'asc' | 'desc') => void
  openId: number | null
  onOpen: (id: number) => void
  truncated: boolean
}

export function WoHistory({ rows, sort, onSort, openId, onOpen, truncated }: Props) {
  const rowNav = useRowNav()
  const hideMechanic = useMediaQuery('(max-width: 1100px)')
  const stacked = useMediaQuery('(max-width: 760px)')
  const sortBy = (k: HistSortKey) => onSort(k, FIRST_DIR[k])

  if (stacked) {
    return (
      <div className="ck-panel wov-panel">
        <ul className="wov-stack" aria-label="Invoiced work orders" onKeyDown={rowNav}>
          {rows.map((w) => {
            const selected = openId === w.id
            return (
              <li key={w.id} className={'wov-stack-row' + (selected ? ' is-selected' : '')}>
                <button
                  type="button"
                  className="ck-rowbtn wov-stack-btn"
                  data-wo-row={w.id}
                  aria-label={rowLabel(w)}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => onOpen(w.id)}
                >
                  <span className="wov-stack-l1">
                    <span className="wov-stack-id">
                      <span className="ck-code">#{woNo(w)}</span>
                      <span className="wov-unit">{w.unit}</span>
                    </span>
                    <span className="ck-num wov-stack-total">{w.total ? fmtMoney(w.total) : '—'}</span>
                  </span>
                  <span className="wov-stack-l2">
                    <span className="wov-title-text">{w.title}</span>
                  </span>
                  <span className="wov-stack-l3">
                    Invoiced {fmtServerDate(w.invoiced_at)}
                    {w.invoice_number ? ` · ${w.invoice_number}` : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {truncated && <p className="ck-panel-foot wov-cap">{LIST_CAP_NOTE}</p>}
      </div>
    )
  }

  return (
    <div className="ck-panel wov-panel">
      <div className="ck-table-wrap" style={TABLE_MAX}>
        <table className="ck-table wov-table">
          <caption className="sr-only">Invoiced work orders</caption>
          <colgroup>
            <col style={{ width: 96 }} />
            <col style={{ width: 112 }} />
            <col />
            {!hideMechanic && <col style={{ width: 168 }} />}
            <col style={{ width: 136 }} />
            <col style={{ width: 140 }} />
            <col style={{ width: 112 }} />
          </colgroup>
          <thead>
            <tr>
              <SortHeader label="WO" sortKey="wo" sort={sort} onSort={sortBy} />
              <SortHeader label="Unit" sortKey="unit" sort={sort} onSort={sortBy} />
              <th scope="col">Title</th>
              {!hideMechanic && <th scope="col">Mechanic</th>}
              <SortHeader label="Invoiced" sortKey="invoiced" sort={sort} onSort={sortBy} />
              <th scope="col">Invoice #</th>
              <SortHeader label="Total" sortKey="total" sort={sort} onSort={sortBy} align="right" />
            </tr>
          </thead>
          <tbody onKeyDown={rowNav}>
            {rows.map((w) => (
              <tr
                key={w.id}
                className="wov-row"
                aria-selected={openId === w.id ? true : undefined}
                onClick={() => onOpen(w.id)}
              >
                <td>
                  <button type="button" className="ck-rowbtn wov-rowbtn ck-code"
                    data-wo-row={w.id} aria-label={rowLabel(w)}>
                    #{woNo(w)}
                  </button>
                </td>
                <td><span className="wov-unit" title={w.company || undefined}>{w.unit}</span></td>
                <td className="wov-title-cell">
                  <span className="wov-title-line">
                    <span className="wov-title-text" title={w.title}>{w.title}</span>
                  </span>
                  {originOf(w) !== 'manual' && (
                    <span className="wov-title-sub">
                      <SourceBadge source={w.source} status={w.status} compact />
                    </span>
                  )}
                </td>
                {!hideMechanic && <td><MechanicName name={w.mechanic} /></td>}
                <td className="ck-num">{fmtServerDate(w.invoiced_at)}</td>
                <td className="ck-code wov-invno">{w.invoice_number || '—'}</td>
                <td className="num ck-num wov-total-cell">{w.total ? fmtMoney(w.total) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {truncated && <p className="ck-panel-foot wov-cap">{LIST_CAP_NOTE}</p>}
    </div>
  )
}
