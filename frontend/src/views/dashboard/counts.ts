// Conteos compartidos por las tarjetas y el Shop floor del Dashboard (§4.4).
import type { LowStockPart, MaintBoardResult, POStats, WorkOrder } from '../../api'
import type { BridgeState } from '../../cockpit/useBridge'
import { attnData, loadState, oldestWaiting, type AttnData, type Load } from './dashData'

export type DashCounts = {
  woState: Load
  /** stats.open + assigned + in_progress: toda la base, no la lista. */
  active: number
  completed: number
  waiting: number
  oldest: { days: number; wo: WorkOrder } | null
  attnState: Load
  attn: AttnData
  lowState: Load
  low: number
  poState: Load
  openPos: number
  /** stats.open_value: incluye borradores (no es "in flight"). */
  openValue: number
}

type Q<T> = { isPending: boolean; isError: boolean; data?: T }

export function dashCounts({ bridge, pm, dot, low, po, now }: {
  bridge: BridgeState
  pm: Q<MaintBoardResult>
  dot: Q<MaintBoardResult>
  low: Q<LowStockPart[]>
  po: Q<{ stats: POStats }>
  now: Date
}): DashCounts {
  const stats = bridge.woList.data?.stats
  const wos = bridge.woList.data?.workorders ?? []

  const pmState = loadState(pm)
  const dotState = loadState(dot)
  const attnState: Load = pmState === 'error' || dotState === 'error' ? 'error'
    : pmState === 'loading' || dotState === 'loading' ? 'loading' : 'ready'

  const poStats = po.data?.stats
  return {
    woState: loadState(bridge.woList),
    active: stats ? stats.open + stats.assigned + stats.in_progress : 0,
    completed: stats?.completed ?? 0,
    waiting: stats?.waiting_parts ?? 0,
    oldest: oldestWaiting(wos, now),
    attnState,
    attn: attnData(pm.data, dot.data),
    lowState: loadState(low),
    low: low.data?.length ?? 0,
    poState: loadState(po),
    openPos: poStats ? poStats.draft + poStats.ordered : 0,
    openValue: poStats?.open_value ?? 0,
  }
}
