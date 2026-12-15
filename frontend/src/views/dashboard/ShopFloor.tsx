// Shop floor (§4.7): vista previa de las OT por urgencia, con el segmentado
// All / Waiting on parts / From reefer fault. Sin encabezados ordenables: el
// orden por columna vive en Work Orders.
import type { ReactNode } from 'react'
import type { WorkOrder } from '../../api'
import { fmtInt, plural } from '../../cockpit/format'
import { useRowNav } from '../../cockpit/hooks'
import { useNav } from '../../cockpit/nav'
import { ageDays, fmtAgeDays } from '../../cockpit/time'
import { WO_LABEL, isWaitingParts, originOf, woNo } from '../../cockpit/wo'
import type { BridgeState } from '../../cockpit/useBridge'
import {
  Icon, MechAvatar, PanelState, PriorityBars, Segmented, SourceBadge, WoStage,
} from '../../components/cockpit'
import type { DashCounts } from './counts'
import {
  SECTION, announce, reeferTitle, shopIntent, shopRows, shopView, titleId, type ShopSeg,
} from './dashData'
import { useNarrowerThan } from './useNarrowerThan'

const TITLE = titleId(SECTION.shop)
const SEG_LABEL: Record<ShopSeg, string> = { all: 'All', waiting: 'Waiting on parts', reefer: 'From reefer fault' }
const EMPTY: Record<ShopSeg, string> = {
  all: 'No open work orders.',
  waiting: 'Nothing is waiting on parts.',
  reefer: 'No open work orders from reefer faults.',
}
const NOUN: Record<ShopSeg, string> = {
  all: 'active work orders',
  waiting: 'waiting on parts',
  reefer: 'from reefer faults',
}

function stageText(w: WorkOrder): string {
  const label = WO_LABEL[w.status] ?? w.status
  return isWaitingParts(w) ? `${label}, waiting on parts` : label
}

function WorkCell({ w }: { w: WorkOrder }) {
  const title = originOf(w) === 'reefer' ? reeferTitle(w).desc : w.title
  const meta = originOf(w) !== 'manual' || w.is_pm
  return (
    <>
      <span className="dsh-work-title">{title || '—'}</span>
      {meta && (
        <span className="dsh-work-meta">
          <SourceBadge source={w.source} status={w.status} />
          {w.is_pm && <span className="dsh-pm-chip">PM</span>}
        </span>
      )}
    </>
  )
}

type ShopFloorProps = {
  bridge: BridgeState
  counts: DashCounts
  coldChain: boolean
  seg: ShopSeg
  onSeg: (s: ShopSeg) => void
  now: number
  openWo: number | null
  onOpen: (woId: number, el: HTMLElement) => void
  onRetry: () => void
}

export function ShopFloor({
  bridge, counts, coldChain, seg, onSeg, now, openWo, onOpen, onRetry,
}: ShopFloorProps) {
  const nav = useNav()
  const rowNav = useRowNav()
  // Panel angosto (≤ 560 px, el mismo corte que el CSS): la etapa queda en su
  // ícono, con el nombre en title y en aria-label.
  const [panelRef, narrow] = useNarrowerThan(561)
  const today = new Date(now)
  const list = bridge.woList.data?.workorders
  const status: 'loading' | 'error' | 'ready' = list ? 'ready' : bridge.woList.isError ? 'error' : 'loading'
  const shown: ShopSeg = seg === 'reefer' && !coldChain ? 'all' : seg
  const { rows, total } = shopView(list ?? [], shown, counts, today)
  const reeferCount = list ? shopRows(list, 'reefer').length : 0

  // Al cambiar el filtro se anuncia cuántas filas quedan a la vista.
  const changeSeg = (s: ShopSeg) => {
    onSeg(s)
    const n = shopView(list ?? [], s, counts, today).rows.length
    announce(`${SEG_LABEL[s]}: ${plural(n, 'work order')} shown.`)
  }
  const truncated = bridge.woList.truncated

  const options = [
    { value: 'all' as const, label: SEG_LABEL.all, count: counts.active },
    { value: 'waiting' as const, label: SEG_LABEL.waiting, count: counts.waiting },
    ...(coldChain ? [{ value: 'reefer' as const, label: SEG_LABEL.reefer, count: reeferCount }] : []),
  ]

  let footText = ''
  if (total > 0) {
    footText = rows.length < total
      ? `Showing the ${fmtInt(rows.length)} most urgent of ${fmtInt(total)}${shown === 'all' ? '' : ` ${NOUN[shown]}`} · sorted by urgency`
      : `All ${fmtInt(total)} ${NOUN[shown]} · sorted by urgency`
    if (truncated) footText += ' · from the latest 200 work orders'
  }

  let body: ReactNode
  if (status !== 'ready') {
    body = (
      <PanelState status={status} what="work orders" error={bridge.woList.error} rows={6} onRetry={onRetry} />
    )
  } else {
    body = (
      <div className="ck-table-wrap dsh-shop-wrap">
        <table className="ck-table dsh-shop-table" aria-describedby={footText ? 'dsh-shop-foot-text' : undefined}>
          <caption className="sr-only">{`Work orders on the shop floor: ${SEG_LABEL[shown]}, sorted by urgency`}</caption>
          <thead>
            <tr>
              <th scope="col" className="dsh-th-wo">WO</th>
              <th scope="col" className="dsh-th-unit">Unit</th>
              <th scope="col" className="dsh-th-work">Work</th>
              <th scope="col" className="dsh-th-stage">Stage</th>
              <th scope="col" className="dsh-th-mech">Mechanic</th>
              <th scope="col" className="dsh-th-age num">Age</th>
              <th scope="col" className="dsh-th-prio">Priority</th>
            </tr>
          </thead>
          <tbody onKeyDown={rowNav}>
            {rows.length === 0 ? (
              <tr className="dsh-empty-row">
                <td colSpan={7}>{EMPTY[shown]}</td>
              </tr>
            ) : rows.map((w) => {
              const d = ageDays(w.created_at, today)
              return (
                <tr key={w.id} className="ck-stretch" aria-selected={openWo === w.id ? true : undefined}>
                  <td className="dsh-td-wo">
                    <button
                      type="button"
                      className="ck-rowbtn ck-stretch-main dsh-wo-btn"
                      data-wo={w.id}
                      aria-label={`Open work order ${woNo(w)}, unit ${w.unit}, ${stageText(w)}`}
                      onClick={(e) => onOpen(w.id, e.currentTarget)}
                    >
                      #{woNo(w)}
                    </button>
                    <span className="dsh-shop-sub" aria-hidden="true">{w.unit}</span>
                  </td>
                  <td className="dsh-td-unit"><span className="dsh-unit">{w.unit}</span></td>
                  <td className="dsh-td-work"><WorkCell w={w} /></td>
                  <td className="dsh-td-stage"><WoStage status={w.status} waitingParts={isWaitingParts(w)} showLabel={!narrow} /></td>
                  <td className="dsh-td-mech"><MechAvatar name={w.mechanic} /></td>
                  <td className="dsh-td-age num">{fmtAgeDays(d)}</td>
                  <td className="dsh-td-prio"><PriorityBars priority={w.priority} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <section className="dsh-shop" id={SECTION.shop} aria-labelledby={TITLE}>
      <div className="fx-section-head dsh-shop-head">
        <div className="fx-section-title">
          <h2 className="fx-h2" id={TITLE} tabIndex={-1}>Shop floor</h2>
          {status === 'ready' && (
            <span className="fx-count"><b>{fmtInt(rows.length)}</b> of {fmtInt(total)}</span>
          )}
        </div>
        {status === 'ready' && (
          <Segmented
            label="Filter the shop floor"
            selectBelow={560}
            options={options}
            value={shown}
            onChange={changeSeg}
            className="dsh-shop-seg"
          />
        )}
      </div>
      <div className="ck-panel dsh-shop-panel" ref={panelRef}>
        {body}
        {status === 'ready' && (
          <div className="ck-panel-foot dsh-shop-foot" id="dsh-shop-foot">
            <span className="dsh-shop-foot-text" id="dsh-shop-foot-text">{footText}</span>
            <button
              type="button"
              className="fx-link"
              onClick={() => nav.navigate('workorders', shopIntent(shown))}
            >
              {total > 0 ? `View all ${fmtInt(total)} in Work Orders` : 'Open Work Orders'}
              <Icon name="arrowRight" size={16} />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
