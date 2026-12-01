// El Puente (spec §10.4): bridgeReducer + initialState + selectores. PURO (sin React ni DOM).
// El reducer no mueve el retorno: los drivers (useBridge) lo hacen y lo confirman con SET_RETURN.
import {
  ALARM_AT,
  ALARM_SEV,
  CLEAR_AT,
  CYCLE_SEC,
  FUEL_LOW,
  FUEL_START,
  JOB_SEC,
  OPEN_STATUSES,
  RANGE,
  RET_FINAL,
  RET_START,
  SCHEDULED_FOR,
  SCHEDULE_ADD,
  SETPOINT,
  T0,
} from './model.ts'
import type { Alarm, AlarmKind, BridgeAction, BridgeState, LogEntry, WorkOrder } from './model.ts'

const LOG_MAX = 6
const FIRST_WO = 2041

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const round1 = (v: number) => Math.round(v * 10) / 10

function pushLog(s: BridgeState, e: Omit<LogEntry, 'id'>): BridgeState {
  const id = s.seq + 1
  return { ...s, seq: id, log: [{ id, ...e }, ...s.log].slice(0, LOG_MAX) }
}

function activeAlarm(s: BridgeState, kind: AlarmKind): Alarm | undefined {
  return s.alarms.find((a) => a.kind === kind && a.active)
}

function raise(s: BridgeState, kind: AlarmKind): BridgeState {
  const alarm: Alarm = { kind, severity: ALARM_SEV[kind], raisedAt: s.clock, active: true }
  const next: BridgeState = {
    ...s,
    alarms: [...s.alarms.filter((a) => a.kind !== kind), alarm],
    pending: s.pending.includes(kind) ? s.pending : [...s.pending, kind],
  }
  return pushLog(next, { at: s.clock, kind: 'alarm', alarm: kind, sev: alarm.severity })
}

function deactivate(s: BridgeState, kind: AlarmKind): BridgeState {
  if (!activeAlarm(s, kind)) return s
  return { ...s, alarms: s.alarms.map((a) => (a.kind === kind ? { ...a, active: false } : a)) }
}

function base(seq: number): BridgeState {
  return {
    clock: T0,
    ret: RET_START,
    door: 'closed',
    fuel: FUEL_START,
    ruleOn: true,
    minSev: 2,
    alarms: [],
    pending: [],
    wos: [],
    activeWo: null,
    nextWoNum: FIRST_WO,
    log: [],
    toast: null,
    phase: 'idle',
    loopClosedAt: null,
    sessionStart: null,
    seq,
  }
}

/** 'initial' = 02:05 a.m., en banda, tablero vacío. 'final' = cuadro de efectos reducidos (§10.4). */
export function initialState(mode: 'initial' | 'final' = 'initial', seq = 0): BridgeState {
  const s = base(seq)
  if (mode === 'initial') return s
  const raisedAt = 8047 // 2:14:07 a.m.
  const clock = raisedAt + CYCLE_SEC // 2:14:52 a.m.
  const wo: WorkOrder = {
    id: `WO-${FIRST_WO}`,
    kind: 'temp_deviation',
    severity: 3,
    priority: 'high',
    status: 'open',
    openedAt: clock,
    snapshot: { setpoint: SETPOINT, ret: RET_FINAL, mode: 'Continuous' },
  }
  return {
    ...s,
    clock,
    ret: RET_FINAL,
    alarms: [{ kind: 'temp_deviation', severity: 3, raisedAt, active: true }],
    wos: [wo],
    activeWo: wo.id,
    nextWoNum: FIRST_WO + 1,
    log: [
      { id: seq + 2, at: clock, kind: 'match', alarm: 'temp_deviation', sev: 3, min: 2, wo: wo.id },
      { id: seq + 1, at: raisedAt, kind: 'alarm', alarm: 'temp_deviation', sev: 3 },
    ],
    phase: 'free',
    seq: seq + 2,
  }
}

function cycle(s: BridgeState): BridgeState {
  let n: BridgeState = { ...s, clock: s.clock + CYCLE_SEC }
  for (const kind of s.pending) {
    const alarm = n.alarms.find((a) => a.kind === kind)
    // Despejada antes del ciclo: reefer_wo.sync lee el snapshot vivo y nunca la ve.
    if (!alarm || !alarm.active) continue
    const sev = alarm.severity
    const at = n.clock
    if (!n.ruleOn) {
      n = pushLog(n, { at, kind: 'rule-off', alarm: kind, sev })
      n = { ...n, toast: { kind: 'rule-off', alarm: kind, sev, id: n.seq } }
      continue
    }
    if (sev < n.minSev) {
      n = pushLog(n, { at, kind: 'below', alarm: kind, sev, min: n.minSev })
      n = { ...n, toast: { kind: 'below', alarm: kind, sev, min: n.minSev, id: n.seq } }
      continue
    }
    const dup = n.wos.find((w) => w.kind === kind && OPEN_STATUSES.includes(w.status))
    if (dup) {
      n = pushLog(n, { at, kind: 'duplicate', alarm: kind, sev, wo: dup.id })
      n = { ...n, toast: { kind: 'duplicate', alarm: kind, wo: dup.id, id: n.seq } }
      continue
    }
    const wo: WorkOrder = {
      id: `WO-${n.nextWoNum}`,
      kind,
      severity: sev,
      priority: sev >= 3 ? 'high' : 'normal',
      status: 'open',
      openedAt: at,
      snapshot: { setpoint: SETPOINT, ret: n.ret, mode: 'Continuous' },
    }
    n = { ...n, wos: [...n.wos, wo], activeWo: wo.id, nextWoNum: n.nextWoNum + 1 }
    n = pushLog(n, { at, kind: 'match', alarm: kind, sev, min: n.minSev, wo: wo.id })
  }
  return { ...n, pending: [] }
}

function advanceWo(s: BridgeState, id: string, now: number): BridgeState {
  const wo = s.wos.find((w) => w.id === id)
  if (!wo) return s
  const put = (n: BridgeState, w: WorkOrder): BridgeState => ({
    ...n,
    wos: n.wos.map((x) => (x.id === w.id ? w : x)),
  })
  if (wo.status === 'open') {
    const clock = s.clock + SCHEDULE_ADD
    // 3:30 a.m. para la primera; una WO abierta más tarde se agenda al siguiente cuarto de hora (≥ 15 min).
    const scheduledFor = Math.max(SCHEDULED_FOR, Math.ceil((clock + 900) / 900) * 900)
    const n = put({ ...s, clock }, { ...wo, status: 'assigned', assignedTo: 'L. Cordero', bay: 'Bay 3', scheduledFor })
    return pushLog(n, { at: clock, kind: 'assigned', wo: id })
  }
  if (wo.status === 'assigned') {
    const clock = Math.max(s.clock, wo.scheduledFor ?? SCHEDULED_FOR)
    const n = put({ ...s, clock }, { ...wo, status: 'in_progress', startedAt: clock })
    return pushLog(n, { at: clock, kind: 'started', wo: id })
  }
  if (wo.status === 'in_progress') {
    // 4:52 a.m. (COMPLETED_AT) para la primera: 3:30 + 82 min de trabajo.
    const clock = Math.max(s.clock, (wo.startedAt ?? SCHEDULED_FOR) + JOB_SEC)
    const n = put({ ...s, clock, loopClosedAt: s.loopClosedAt ?? now }, { ...wo, status: 'completed', completedAt: clock })
    return pushLog(n, { at: clock, kind: 'completed', wo: id })
  }
  return s
}

export function bridgeReducer(s: BridgeState, a: BridgeAction): BridgeState {
  switch (a.type) {
    case 'SET_RETURN': {
      const ret = clamp(round1(a.value), RANGE[0], RANGE[1])
      let n: BridgeState = ret === s.ret ? s : { ...s, ret }
      const temp = activeAlarm(n, 'temp_deviation')
      if (ret >= ALARM_AT && !temp) {
        n = raise(n, 'temp_deviation')
      } else if (ret <= CLEAR_AT && temp) {
        n = deactivate(n, 'temp_deviation')
        n = pushLog(n, { at: n.clock, kind: 'cleared', alarm: 'temp_deviation' })
        const open = n.wos.find((w) => w.kind === 'temp_deviation' && w.status !== 'completed')
        if (open) n = { ...n, toast: { kind: 'cleared-open', wo: open.id, at: n.clock, id: n.seq } }
      }
      return n
    }
    case 'ADVANCE_CLOCK':
      return a.seconds > 0 ? { ...s, clock: s.clock + a.seconds } : s
    case 'RAISE':
      return activeAlarm(s, a.kind) ? s : raise(s, a.kind)
    case 'ALERT_CYCLE':
      return cycle(s)
    case 'SET_DOOR': {
      if (a.door === s.door) return s
      const n: BridgeState = { ...s, door: a.door }
      return a.door === 'closed' ? deactivate(n, 'door_open') : n
    }
    case 'SET_FUEL': {
      const fuel = clamp(Math.round(a.value), 0, 100)
      if (fuel === s.fuel) return s
      const n: BridgeState = { ...s, fuel }
      return fuel >= FUEL_LOW ? deactivate(n, 'fuel_low') : n
    }
    case 'SET_RULE':
      return a.on === s.ruleOn ? s : { ...s, ruleOn: a.on }
    case 'SET_MIN_SEV':
      return a.value === s.minSev ? s : { ...s, minSev: a.value }
    case 'ADVANCE_WO':
      return advanceWo(s, a.id, a.now)
    case 'SELECT_WO':
      return s.activeWo === a.id || !s.wos.some((w) => w.id === a.id) ? s : { ...s, activeWo: a.id }
    case 'DISMISS_TOAST':
      return s.toast ? { ...s, toast: null } : s
    case 'PHASE': {
      const sessionStart = a.phase === 'free' && s.sessionStart === null && a.now != null ? a.now : s.sessionStart
      return a.phase === s.phase && sessionStart === s.sessionStart ? s : { ...s, phase: a.phase, sessionStart }
    }
    case 'RESET':
      return initialState(a.mode, s.seq)
    default:
      return s
  }
}

// ---------- Selectores ----------
export function tempAlarm(s: BridgeState): Alarm | undefined {
  return s.alarms.find((a) => a.kind === 'temp_deviation')
}
/** LED del H1: alarma de temperatura activa. */
export function ledOn(s: BridgeState): boolean {
  return !!activeAlarm(s, 'temp_deviation')
}
export function activeWorkOrder(s: BridgeState): WorkOrder | null {
  return s.wos.find((w) => w.id === s.activeWo) ?? null
}
/** Las entradas de log que agregaría el próximo ALERT_CYCLE (para el destello de la regla). */
export function previewCycle(s: BridgeState): LogEntry[] {
  const n = cycle(s)
  return n.log.filter((e) => e.id > s.seq).reverse()
}
