// Hook del puente falla de reefer → work order, compartido por Dashboard y
// Cold Chain (§2.9). Respeta el plan: sin cold_chain no pide ['reefer'] ni
// ['alerts-settings'] (enabled + guard en cada refetch, porque refetch
// ignora enabled). Del ajuste de alertas solo lee `rules`.
import { keepPreviousData, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { createWorkOrder, getAlertsSettings, getReefer, listWorkOrders } from '../api'
import type { AlertsSettings, ReeferResponse, WorkOrder } from '../api'
import { usePerms } from '../perms'
import { usePlan } from '../plan'
import { linkFaults, loopStats } from './bridge'
import type { BridgeRule, FaultLink, FaultState, LoopStats } from './bridge'
import { buildReeferWo, feedSource, rfMarker, sourceLabel } from './reefer'
import type { FeedSource } from './reefer'
import { DEDUP_STATUSES, isTruncated } from './wo'

export type WoListData = Awaited<ReturnType<typeof listWorkOrders>>

export interface BridgeOptions { paused?: boolean }   // true mientras haya un WoDrawer abierto en la pantalla

export interface BridgeState {
  enabled: boolean                                    // plan.has('cold_chain')
  source: FeedSource
  reefer: { data?: ReeferResponse; isPending: boolean; isError: boolean; error: unknown; dataUpdatedAt: number; isFetching: boolean }
  rule: BridgeRule
  faults: FaultLink[]                                 // ya ordenadas; [] si locked
  woList: { data?: WoListData; isPending: boolean; isError: boolean; error: unknown; dataUpdatedAt: number; isFetching: boolean; truncated: boolean }
  loop: LoopStats
  hasPending: boolean
  pendingSince: (key: string) => number | null        // ms del primer avistamiento en la sesión
  refetchAll: () => Promise<unknown>                  // respeta el plan
  createFromFault: (f: FaultLink) => Promise<{ status: 'existing' | 'created'; wo: WorkOrder }>
}

// Referencia estable para `select` (react-query re-ejecuta si cambia).
const selectRules = (s: AlertsSettings) => s.rules

// Primer avistamiento de cada falla en `pending`, a nivel de módulo: así
// sobrevive la navegación entre pantallas.
const pendingSeen = new Map<string, number>()
const pendingSince = (key: string): number | null => pendingSeen.get(key) ?? null

const CREATABLE: ReadonlySet<FaultState> = new Set<FaultState>(['pending', 'below_min', 'rule_off', 'unknown'])
const FALLBACK_MAX = 10

export function useBridge(opts?: BridgeOptions): BridgeState {
  const plan = usePlan()
  const { can } = usePerms()
  const qc = useQueryClient()
  const enabled = plan.has('cold_chain')
  const paused = !!opts?.paused

  // Polling de la lista: 30 s mientras haya fallas esperando la WO.
  const [pendingPoll, setPendingPoll] = useState(false)
  const woInterval: number | false = paused ? false : (pendingPoll ? 30_000 : 60_000)

  const reeferQ = useQuery({
    queryKey: ['reefer'],
    queryFn: getReefer,
    enabled,
    refetchInterval: 60_000,
  })
  const settingsQ = useQuery({
    queryKey: ['alerts-settings'],
    queryFn: getAlertsSettings,
    enabled,
    select: selectRules,
  })
  const woQ = useQuery({
    queryKey: ['workorders', ''],
    queryFn: () => listWorkOrders(''),
    placeholderData: keepPreviousData,
    refetchInterval: woInterval,
  })

  const rules = settingsQ.data
  const ruleStatus: BridgeRule['status'] = !enabled ? 'locked'
    : (settingsQ.isPending || settingsQ.isError || !rules) ? 'unknown'
      : rules.reefer_fault_wo?.enabled ? 'on' : 'off'
  const minSeverity = (ruleStatus === 'on' || ruleStatus === 'off')
    ? (rules?.reefer_fault_wo?.min_severity ?? 2) : 2
  const tempLimitF = (ruleStatus === 'on' || ruleStatus === 'off') && rules?.reefer_temp?.enabled
    ? (rules.reefer_temp.deviation_f ?? 5) : null
  const rule = useMemo<BridgeRule>(
    () => ({ status: ruleStatus, minSeverity, tempLimitF }),
    [ruleStatus, minSeverity, tempLimitF],
  )

  const source = feedSource(reeferQ.data, !enabled)
  const simulated = source === 'simulated'
  const units = useMemo(
    () => (enabled && reeferQ.data ? reeferQ.data.units ?? [] : []),
    [enabled, reeferQ.data],
  )
  const mainList = woQ.data?.workorders
  const truncated = isTruncated(woQ.data)

  // Lista truncada: se piden las WOs de hasta 10 unidades con una falla
  // elegible (no tracker ni simulated) que no encontró su WO en la lista.
  const fallbackUnits = useMemo(() => {
    if (!truncated || simulated || !mainList) return []
    const out: string[] = []
    for (const f of linkFaults(units, mainList, rule, false)) {
      if (f.state === 'linked' || f.state === 'tracker' || f.state === 'simulated') continue
      if (!out.includes(f.unit.unit)) out.push(f.unit.unit)
      if (out.length >= FALLBACK_MAX) break
    }
    return out
  }, [truncated, simulated, mainList, units, rule])

  const fallbackQs = useQueries({
    queries: fallbackUnits.map((u) => ({
      queryKey: ['unit-wos', u],
      queryFn: () => listWorkOrders('', u),
      refetchInterval: woInterval,
    })),
  })

  // Lista principal + las del fallback, sin repetir por id.
  let merged: WorkOrder[] = mainList ?? []
  if (fallbackQs.some((q) => q.data)) {
    const byId = new Map<number, WorkOrder>()
    for (const w of merged) byId.set(w.id, w)
    for (const q of fallbackQs) {
      for (const w of q.data?.workorders ?? []) if (!byId.has(w.id)) byId.set(w.id, w)
    }
    merged = [...byId.values()]
  }

  // Sin lista de WOs (cargando o con error) no se puede saber si una falla
  // ya tiene su WO: la regla se trata como desconocida (nunca "pending").
  const faults = enabled && reeferQ.data
    ? linkFaults(units, merged, woQ.data ? rule : { ...rule, status: 'unknown' }, simulated)
    : []
  const hasPending = faults.some((f) => f.state === 'pending')
  if (hasPending !== pendingPoll) setPendingPoll(hasPending)

  // Anota el primer avistamiento de cada falla pendiente y borra las que
  // dejaron de estarlo (solo con datos completos, para no perder la cuenta
  // mientras algo carga).
  const pendingSig = faults.filter((f) => f.state === 'pending').map((f) => f.key).join('\n')
  const settled = enabled && !!reeferQ.data && !!woQ.data && ruleStatus !== 'unknown'
  useEffect(() => {
    const now = Date.now()
    const live = new Set(pendingSig ? pendingSig.split('\n') : [])
    for (const k of live) if (!pendingSeen.has(k)) pendingSeen.set(k, now)
    if (!settled) return
    for (const k of [...pendingSeen.keys()]) if (!live.has(k)) pendingSeen.delete(k)
  }, [pendingSig, settled])

  const refetchAll = () => Promise.all([
    woQ.refetch(),
    plan.has('cold_chain') ? reeferQ.refetch() : null,
    plan.has('cold_chain') ? settingsQ.refetch() : null,
    ...fallbackQs.map((q) => q.refetch()),
  ])

  const createFromFault = async (f: FaultLink): Promise<{ status: 'existing' | 'created'; wo: WorkOrder }> => {
    if (!can('maint.edit')) throw new Error('You don’t have permission to create work orders.')
    if (!CREATABLE.has(f.state) || !f.code) throw new Error('This fault doesn’t open work orders.')
    const unit = f.unit.unit
    const marker = rfMarker(f.code)
    const invalidate = () => Promise.all([
      qc.invalidateQueries({ queryKey: ['workorders'] }),
      qc.invalidateQueries({ queryKey: ['unit-wos', unit] }),
    ])
    const current = await listWorkOrders('', unit)
    const existing = current.workorders.find((w) =>
      w.source === 'reefer' && DEDUP_STATUSES.has(w.status) && (w.complaint || '').includes(marker))
    if (existing) {
      void invalidate()
      return { status: 'existing', wo: existing }
    }
    const wo = await createWorkOrder(
      buildReeferWo(f.unit, f.alarm, sourceLabel(f.unit.source ?? reeferQ.data?.source)))
    void invalidate()
    return { status: 'created', wo }
  }

  return {
    enabled,
    source,
    reefer: {
      data: reeferQ.data,
      // Sin plan la query no corre: no está "cargando".
      isPending: enabled ? reeferQ.isPending : false,
      isError: reeferQ.isError,
      error: reeferQ.error,
      dataUpdatedAt: reeferQ.dataUpdatedAt,
      isFetching: reeferQ.isFetching,
    },
    rule,
    faults,
    woList: {
      data: woQ.data,
      isPending: woQ.isPending,
      isError: woQ.isError,
      error: woQ.error,
      dataUpdatedAt: woQ.dataUpdatedAt,
      isFetching: woQ.isFetching,
      truncated,
    },
    loop: loopStats(mainList ?? [], truncated),
    hasPending,
    pendingSince,
    refetchAll,
    createFromFault,
  }
}
