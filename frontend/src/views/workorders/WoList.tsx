// List (§5.2): tabla del rediseño fusión (cabeceras mono, regla de tinta,
// chips de etapa, avatar del mecánico, barras de prioridad) con orden,
// teclado y columnas que se ocultan; en ≤760 pasa a tarjetas apiladas.
import type { CSSProperties } from 'react'
import type { WorkOrder } from '../../api'
import { Pill, SortHeader, SourceBadge, WoStage } from '../../components/cockpit'
import { fmtMoney } from '../../cockpit/format'
import { useMediaQuery, useRowNav, type SortState } from '../../cockpit/hooks'
import { ageDays, fmtAgeDays } from '../../cockpit/time'
import { isWaitingParts, originOf, woNo } from '../../cockpit/wo'
import { MechanicName, PriorityMark } from './bits'
import { LIST_CAP_NOTE, faultStrip, rowLabel, type WoSortKey } from './meta'

// Dirección con la que entra cada columna la primera vez que se ordena.
const FIRST_DIR: Record<WoSortKey, 'asc' | 'desc'> = {
  wo: 'desc', unit: 'asc', stage: 'asc', priority: 'desc', age: 'desc', total: 'desc',
}

const TABLE_MAX = { '--table-max': 'max(360px, calc(100vh - var(--sticky-top) - 320px))' } as CSSProperties

type Props = {
  rows: WorkOrder[]
  sort: SortState<WoSortKey>
  onSort: (k: WoSortKey, defaultDir?: 'asc' | 'desc') => void
  openId: number | null
  onOpen: (id: number) => void
  fresh: Set<number>
  truncated: boolean
}

export function WoList({ rows, sort, onSort, openId, onOpen, fresh, truncated }: Props) {
  const rowNav = useRowNav()
  const hidePriority = useMediaQuery('(max-width: 1279px)')
  // ≤1100 (sin Mechanic): WO y Unit más angostos y el badge baja a la
  // segunda línea, así el título no queda reducido a dos letras.
  const narrow = useMediaQuery('(max-width: 1100px)')
  const hideMechanic = narrow
  const stacked = useMediaQuery('(max-width: 760px)')
  const sortBy = (k: WoSortKey) => onSort(k, FIRST_DIR[k])

  if (stacked) {
    return (
      <div className="ck-panel wov-panel">
        <ul className="wov-stack" aria-label="Work orders" onKeyDown={rowNav}>
          {rows.map((w) => {
            const strip = faultStrip(w)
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
                    <span className="fx-age">{fmtAgeDays(ageDays(w.created_at))}</span>
                  </span>
                  <span className="wov-stack-l2">
                    <PriorityMark priority={w.priority} glyph />
                    <span className="wov-title-text">{w.title}</span>
                  </span>
                  <span className="wov-stack-l3">
                    <WoStage status={w.status} waitingParts={isWaitingParts(w)} compact />
                    <MechanicName name={w.mechanic} />
                  </span>
                  {(originOf(w) !== 'manual' || strip) && (
                    <span className="wov-title-sub">
                      <SourceBadge source={w.source} status={w.status} compact
                        fresh={fresh.has(w.id) && originOf(w) === 'reefer'} />
                      {strip && <span className="wov-strip">{strip}</span>}
                    </span>
                  )}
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
          <caption className="sr-only">Work orders</caption>
          <colgroup>
            <col style={{ width: narrow ? 80 : 96 }} />
            <col style={{ width: narrow ? 96 : 112 }} />
            <col />
            <col style={{ width: narrow ? 168 : 200 }} />
            {!hideMechanic && <col style={{ width: 168 }} />}
            {!hidePriority && <col style={{ width: 112 }} />}
            <col style={{ width: 80 }} />
            <col style={{ width: 112 }} />
          </colgroup>
          <thead>
            <tr>
              <SortHeader label="WO" sortKey="wo" sort={sort} onSort={sortBy} />
              <SortHeader label="Unit" sortKey="unit" sort={sort} onSort={sortBy} />
              <th scope="col">Title</th>
              <SortHeader label="Stage" sortKey="stage" sort={sort} onSort={sortBy} />
              {!hideMechanic && <th scope="col">Mechanic</th>}
              {!hidePriority && <SortHeader label="Priority" sortKey="priority" sort={sort} onSort={sortBy} />}
              <SortHeader label="Age" sortKey="age" sort={sort} onSort={sortBy} align="right" />
              <SortHeader label="Total" sortKey="total" sort={sort} onSort={sortBy} align="right" />
            </tr>
          </thead>
          <tbody onKeyDown={rowNav}>
            {rows.map((w) => {
              const strip = faultStrip(w)
              // Línea de origen bajo el título (mono, con ícono), como en la maqueta.
              const below = originOf(w) !== 'manual' || !!strip
              return (
                <tr
                  key={w.id}
                  className={'wov-row' + (below ? ' wov-row--strip' : '')}
                  aria-selected={openId === w.id ? true : undefined}
                  onClick={() => onOpen(w.id)}
                >
                  <td>
                    {/* El clic del botón sube a la fila: un solo onOpen. */}
                    <button type="button" className="ck-rowbtn wov-rowbtn ck-code"
                      data-wo-row={w.id} aria-label={rowLabel(w)}>
                      #{woNo(w)}
                    </button>
                  </td>
                  <td>
                    <span className="wov-unit" title={w.company || undefined}>{w.unit}</span>
                  </td>
                  <td className="wov-title-cell">
                    <span className="wov-title-line">
                      {hidePriority && <PriorityMark priority={w.priority} glyph />}
                      <span className="wov-title-text" title={w.title}>{w.title}</span>
                      {w.is_pm && <Pill tone="outline" size="sm">PM</Pill>}
                    </span>
                    {below && (
                      <span className="wov-title-sub">
                        <SourceBadge source={w.source} status={w.status} compact
                          fresh={fresh.has(w.id) && originOf(w) === 'reefer'} />
                        {strip && <span className="wov-strip">{strip}</span>}
                      </span>
                    )}
                  </td>
                  <td><WoStage status={w.status} waitingParts={isWaitingParts(w)} compact={narrow} /></td>
                  {!hideMechanic && <td><MechanicName name={w.mechanic} /></td>}
                  {!hidePriority && <td><PriorityMark priority={w.priority} /></td>}
                  <td className="num fx-age">{fmtAgeDays(ageDays(w.created_at))}</td>
                  <td className="num ck-num wov-total-cell">{w.total ? fmtMoney(w.total) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {truncated && <p className="ck-panel-foot wov-cap">{LIST_CAP_NOTE}</p>}
    </div>
  )
}
