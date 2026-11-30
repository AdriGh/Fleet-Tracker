// El Puente: casos de §10.4 (+ guardas). Corre con `npm run test` (node --test, TS nativo).
// tsc lo excluye. Imports con extensión .ts e `import type` para tipos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bridgeReducer, initialState, ledOn, previewCycle, activeWorkOrder } from './reducer.ts'
import { AP, AP_CLOCK, autoplayFrame, buildHistory, retState, stepClock, T0, logTime, fmtElapsed } from './model.ts'
import type { BridgeAction, BridgeState, ClockStop, LogEntry } from './model.ts'

const run = (s: BridgeState, ...actions: BridgeAction[]) => actions.reduce(bridgeReducer, s)
const free = () => run(initialState('initial'), { type: 'PHASE', phase: 'free', now: 1000 })
const tripped = () => run(free(), { type: 'SET_RETURN', value: 42 })
const withWo = () => run(tripped(), { type: 'ALERT_CYCLE' })

test('cruce de 42.0 → alarma temp sev 3 activa + pending + log', () => {
  const s0 = free()
  const below = run(s0, { type: 'SET_RETURN', value: 41.9 })
  assert.equal(below.alarms.length, 0)
  const s = run(s0, { type: 'SET_RETURN', value: 42 })
  assert.deepEqual(s.alarms, [{ kind: 'temp_deviation', severity: 3, raisedAt: T0, active: true }])
  assert.deepEqual(s.pending, ['temp_deviation'])
  assert.equal(s.log[0].kind, 'alarm')
  assert.equal(s.log[0].sev, 3)
  assert.equal(ledOn(s), true)
  // seguir subiendo no crea otra alarma ni otro pending
  const s2 = run(s, { type: 'SET_RETURN', value: 48.6 })
  assert.equal(s2.alarms.length, 1)
  assert.deepEqual(s2.pending, ['temp_deviation'])
  assert.equal(s2.log.length, 1)
})

test('ALERT_CYCLE → WO-2041 prioridad high con snapshot set/return/mode, reloj +45 s', () => {
  const s = run(tripped(), { type: 'SET_RETURN', value: 46.1 }, { type: 'ALERT_CYCLE' })
  assert.equal(s.clock, T0 + 45)
  assert.equal(s.wos.length, 1)
  const wo = s.wos[0]
  assert.equal(wo.id, 'WO-2041')
  assert.equal(wo.priority, 'high')
  assert.equal(wo.status, 'open')
  assert.equal(wo.openedAt, T0 + 45)
  assert.deepEqual(wo.snapshot, { setpoint: 34, ret: 46.1, mode: 'Continuous' })
  assert.equal(s.activeWo, 'WO-2041')
  assert.equal(s.nextWoNum, 2042)
  assert.deepEqual(s.pending, [])
  assert.equal(s.log[0].kind, 'match')
  assert.equal(s.log[0].wo, 'WO-2041')
  assert.equal(s.log[0].min, 2)
  assert.equal(activeWorkOrder(s)?.id, 'WO-2041')
})

test('segundo cruce con la WO abierta → duplicate (sin WO nueva) + toast', () => {
  const s = run(
    withWo(),
    { type: 'SET_RETURN', value: 40 }, // despeja (≤ 41.0)
    { type: 'SET_RETURN', value: 44 }, // re-dispara
    { type: 'ALERT_CYCLE' },
  )
  assert.equal(s.wos.length, 1)
  assert.equal(s.log[0].kind, 'duplicate')
  assert.equal(s.log[0].wo, 'WO-2041')
  assert.equal(s.toast?.kind, 'duplicate')
  assert.equal(s.toast?.wo, 'WO-2041')
})

test('cruce con la WO completed → duplicate (dedup incluye completed)', () => {
  let s = withWo()
  s = run(
    s,
    { type: 'ADVANCE_WO', id: 'WO-2041', now: 2000 },
    { type: 'ADVANCE_WO', id: 'WO-2041', now: 3000 },
    { type: 'ADVANCE_WO', id: 'WO-2041', now: 4000 },
  )
  assert.equal(s.wos[0].status, 'completed')
  s = run(s, { type: 'SET_RETURN', value: 34.4 }, { type: 'SET_RETURN', value: 48.6 }, { type: 'ALERT_CYCLE' })
  assert.equal(s.wos.length, 1)
  assert.equal(s.toast?.kind, 'duplicate')
  assert.equal(s.toast?.wo, 'WO-2041')
})

test('histéresis: 41.5 no despeja, 41.0 sí; con WO abierta → toast cleared-open', () => {
  const s0 = run(withWo(), { type: 'SET_RETURN', value: 48.6 })
  const s1 = run(s0, { type: 'SET_RETURN', value: 41.5 })
  assert.equal(ledOn(s1), true)
  assert.equal(s1.toast, null)
  assert.equal(retState(41.5, ledOn(s1)), 'alarm')
  const s2 = run(s1, { type: 'SET_RETURN', value: 41 })
  assert.equal(ledOn(s2), false)
  assert.equal(s2.alarms[0].active, false)
  assert.equal(s2.log[0].kind, 'cleared')
  assert.equal(s2.toast?.kind, 'cleared-open')
  assert.equal(s2.toast?.wo, 'WO-2041')
  assert.equal(s2.toast?.at, s2.clock)
  assert.equal(s2.wos[0].status, 'open') // la alarma despejada NO cierra la WO
  assert.equal(retState(41.5, false), 'warming')
  assert.equal(retState(38, false), 'in-range')
})

test('puerta sev 2 con mínimo 2 → WO normal', () => {
  const s = run(free(), { type: 'SET_DOOR', door: 'open' }, { type: 'RAISE', kind: 'door_open' }, { type: 'ALERT_CYCLE' })
  assert.equal(s.wos.length, 1)
  assert.equal(s.wos[0].kind, 'door_open')
  assert.equal(s.wos[0].priority, 'normal')
  assert.equal(s.wos[0].severity, 2)
  assert.equal(s.log[0].kind, 'match')
})

test('puerta sev 2 con mínimo 3 → below "2 < 3", sin WO', () => {
  const s = run(
    free(),
    { type: 'SET_MIN_SEV', value: 3 },
    { type: 'SET_DOOR', door: 'open' },
    { type: 'RAISE', kind: 'door_open' },
    { type: 'ALERT_CYCLE' },
  )
  assert.equal(s.wos.length, 0)
  assert.equal(s.log[0].kind, 'below')
  assert.equal(s.log[0].sev, 2)
  assert.equal(s.log[0].min, 3)
  assert.deepEqual(s.toast && { kind: s.toast.kind, sev: s.toast.sev, min: s.toast.min }, { kind: 'below', sev: 2, min: 3 })
  // cerrar la puerta desactiva su alarma
  const c = run(s, { type: 'SET_DOOR', door: 'closed' })
  assert.equal(c.alarms.find((a) => a.kind === 'door_open')?.active, false)
})

test('combustible sev 1 con mínimo 2 → below "1 < 2", sin WO; cargar ≥ 20 % desactiva', () => {
  const s = run(free(), { type: 'SET_FUEL', value: 19 }, { type: 'RAISE', kind: 'fuel_low' }, { type: 'ALERT_CYCLE' })
  assert.equal(s.wos.length, 0)
  assert.equal(s.log[0].kind, 'below')
  assert.equal(s.log[0].sev, 1)
  assert.equal(s.log[0].min, 2)
  assert.equal(s.toast?.kind, 'below')
  assert.equal(s.toast?.alarm, 'fuel_low')
  const r = run(s, { type: 'SET_FUEL', value: 96 })
  assert.equal(r.alarms.find((a) => a.kind === 'fuel_low')?.active, false)
})

test('regla apagada → rule-off: se registra, sin WO', () => {
  const s = run(free(), { type: 'SET_RULE', on: false }, { type: 'SET_RETURN', value: 48.6 }, { type: 'ALERT_CYCLE' })
  assert.equal(s.wos.length, 0)
  assert.equal(s.log[0].kind, 'rule-off')
  assert.equal(s.toast?.kind, 'rule-off')
  assert.deepEqual(s.pending, [])
})

test('ADVANCE_WO completo: open → assigned → in_progress → completed', () => {
  let s = withWo()
  const c0 = s.clock
  s = run(s, { type: 'ADVANCE_WO', id: 'WO-2041', now: 5000 })
  let wo = s.wos[0]
  assert.equal(wo.status, 'assigned')
  assert.equal(wo.assignedTo, 'L. Cordero')
  assert.equal(wo.bay, 'Bay 3')
  assert.equal(wo.scheduledFor, 12600)
  assert.equal(s.clock, c0 + 360)
  assert.equal(s.log[0].kind, 'assigned')
  s = run(s, { type: 'ADVANCE_WO', id: 'WO-2041', now: 6000 })
  wo = s.wos[0]
  assert.equal(wo.status, 'in_progress')
  assert.equal(s.clock, 12600)
  assert.equal(wo.startedAt, 12600)
  assert.equal(s.log[0].kind, 'started')
  s = run(s, { type: 'ADVANCE_WO', id: 'WO-2041', now: 7000 })
  wo = s.wos[0]
  assert.equal(wo.status, 'completed')
  assert.equal(s.clock, 17520)
  assert.equal(wo.completedAt, 17520)
  assert.equal(s.loopClosedAt, 7000)
  assert.equal(s.log[0].kind, 'completed')
  // el reducer no mueve el retorno: la alarma sigue hasta que el driver lo baje
  assert.equal(ledOn(s), true)
  // una más: no hace nada; loopClosedAt se queda con el primero
  const again = run(s, { type: 'ADVANCE_WO', id: 'WO-2041', now: 9000 })
  assert.equal(again, s)
})

test("RESET('final') = cuadro especificado", () => {
  const dirty = run(withWo(), { type: 'SET_RULE', on: false }, { type: 'SET_MIN_SEV', value: 3 })
  const s = run(dirty, { type: 'RESET', mode: 'final' })
  assert.equal(s.clock, 8092)
  assert.equal(s.ret, 48.6)
  assert.equal(s.door, 'closed')
  assert.equal(s.fuel, 62)
  assert.equal(s.ruleOn, true)
  assert.equal(s.minSev, 2)
  assert.deepEqual(s.alarms, [{ kind: 'temp_deviation', severity: 3, raisedAt: 8047, active: true }])
  assert.deepEqual(s.pending, [])
  assert.equal(s.wos.length, 1)
  assert.deepEqual(
    { id: s.wos[0].id, status: s.wos[0].status, priority: s.wos[0].priority, snapshot: s.wos[0].snapshot },
    { id: 'WO-2041', status: 'open', priority: 'high', snapshot: { setpoint: 34, ret: 48.6, mode: 'Continuous' } },
  )
  assert.deepEqual(
    s.log.map((e) => e.kind),
    ['match', 'alarm'],
  )
  assert.equal(s.activeWo, 'WO-2041')
  assert.equal(s.nextWoNum, 2042)
  assert.equal(s.phase, 'free')
  assert.equal(s.toast, null)
  assert.equal(s.loopClosedAt, null)
  assert.ok(s.log.every((e) => e.id > dirty.seq), 'los ids siguen siendo únicos después de RESET')
})

test("RESET('initial') = 02:05:00, 34.4 °F, regla on, mínimo 2, vacío, WO-2041 siguiente, idle", () => {
  const s = run(withWo(), { type: 'RESET', mode: 'initial' })
  assert.equal(s.clock, 7500)
  assert.equal(s.ret, 34.4)
  assert.equal(s.door, 'closed')
  assert.equal(s.fuel, 62)
  assert.equal(s.ruleOn, true)
  assert.equal(s.minSev, 2)
  assert.deepEqual([s.alarms, s.pending, s.wos, s.log], [[], [], [], []])
  assert.equal(s.nextWoNum, 2041)
  assert.equal(s.phase, 'idle')
})

test('alarma despejada antes del ciclo → sin WO (el loop lee el snapshot vivo)', () => {
  const s = run(tripped(), { type: 'SET_RETURN', value: 36 }, { type: 'ALERT_CYCLE' })
  assert.equal(s.wos.length, 0)
  assert.deepEqual(
    s.log.map((e) => e.kind),
    ['cleared', 'alarm'],
  )
  assert.equal(s.toast, null)
})

test('varias WOs: puerta abre WO-2042 y queda activa; SELECT_WO cambia la activa', () => {
  const s = run(withWo(), { type: 'SET_DOOR', door: 'open' }, { type: 'RAISE', kind: 'door_open' }, { type: 'ALERT_CYCLE' })
  assert.deepEqual(
    s.wos.map((w) => w.id),
    ['WO-2041', 'WO-2042'],
  )
  assert.equal(s.activeWo, 'WO-2042')
  const t = run(s, { type: 'SELECT_WO', id: 'WO-2041' })
  assert.equal(t.activeWo, 'WO-2041')
  assert.equal(run(t, { type: 'SELECT_WO', id: 'WO-9999' }), t)
})

test('log: máximo 6, el más nuevo primero, ids únicos', () => {
  let s = free()
  for (let i = 0; i < 5; i++) s = run(s, { type: 'SET_RETURN', value: 44 }, { type: 'SET_RETURN', value: 36 })
  assert.equal(s.log.length, 6)
  assert.equal(new Set(s.log.map((e) => e.id)).size, 6)
  assert.ok(s.log[0].id > s.log[5].id)
})

test('PHASE free fija sessionStart una sola vez; previewCycle anticipa el resultado sin mutar', () => {
  const s = run(initialState('initial'), { type: 'PHASE', phase: 'autoplay' })
  assert.equal(s.sessionStart, null)
  const f = run(s, { type: 'PHASE', phase: 'free', now: 4300 }, { type: 'PHASE', phase: 'free', now: 9999 })
  assert.equal(f.sessionStart, 4300)
  const t = run(f, { type: 'SET_RETURN', value: 42 })
  const p = previewCycle(t)
  assert.deepEqual(
    p.map((e) => [e.kind, e.wo, e.sev, e.min]),
    [['match', 'WO-2041', 3, 2]],
  )
  assert.equal(t.wos.length, 0)
})

test('guion del autoplay: cruza 42.0 a los 1800 ms (02:14:07), WO a los 2500 (02:14:52), 48.6 a 02:18', () => {
  const at = autoplayFrame(AP.cross)
  assert.equal(at.clock, AP_CLOCK.cross)
  assert.ok(Math.abs(at.ret - 42) < 1e-9)
  assert.ok(autoplayFrame(AP.cross - 20).ret < 42)
  assert.equal(autoplayFrame(0).clock, 7500)
  assert.ok(Math.abs(autoplayFrame(0).ret - 34.4) < 1e-9)
  assert.equal(autoplayFrame(AP.cycle - 1).clock, 8047)
  assert.equal(autoplayFrame(AP.cycle).clock, 8092)
  const end = autoplayFrame(AP.end)
  assert.equal(end.clock, 8280)
  assert.ok(Math.abs(end.ret - 48.6) < 1e-9)
  assert.ok(autoplayFrame(1000).ret > 34.4 && autoplayFrame(1000).ret < 38) // ease-in
  assert.equal(logTime(8047), '02:14:07')
  assert.equal(fmtElapsed(48_400), '0:48')
  const h = buildHistory('final')
  assert.ok(h[h.length - 1].t <= 8092 && h[h.length - 1].t > 8000)
  assert.ok(h[h.length - 1].v > 41 && h[h.length - 1].v < 42.1)
  const i = buildHistory('initial')
  assert.ok(i[i.length - 1].t <= T0 && i[0].t <= T0 - 6 * 3600)
})

// ---- Verdad §3: la WO (o el LOGGED / duplicado / regla apagada) queda ≤ 60 s después de su alarma ----
/** Cada entrada de ciclo del log, con la alarma (más reciente, anterior) que la provocó. */
function cycleGaps(s: BridgeState): Array<{ kind: LogEntry['kind']; gap: number }> {
  const chrono = [...s.log].reverse()
  const out: Array<{ kind: LogEntry['kind']; gap: number }> = []
  chrono.forEach((e, i) => {
    if (!['match', 'below', 'duplicate', 'rule-off'].includes(e.kind)) return
    const alarm = chrono
      .slice(0, i)
      .reverse()
      .find((x) => x.kind === 'alarm' && x.alarm === e.alarm)
    assert.ok(alarm, `${e.kind} sin alarma previa`)
    out.push({ kind: e.kind, gap: e.at - alarm.at })
  })
  return out
}

test('≤ 60 s: con el reloj quieto entre la alarma y el ciclo (lo que garantiza el driver), cada resultado queda a 45 s', () => {
  const door = run(free(), { type: 'ADVANCE_CLOCK', seconds: 780 }, { type: 'SET_DOOR', door: 'open' }, { type: 'RAISE', kind: 'door_open' })
  const doorMatch = run(door, { type: 'ALERT_CYCLE' })
  const doorBelow = run(free(), { type: 'SET_MIN_SEV', value: 3 }, { type: 'SET_DOOR', door: 'open' }, { type: 'RAISE', kind: 'door_open' }, { type: 'ALERT_CYCLE' })
  const fuel = run(free(), { type: 'SET_FUEL', value: 19 }, { type: 'RAISE', kind: 'fuel_low' }, { type: 'ALERT_CYCLE' })
  const off = run(free(), { type: 'SET_RULE', on: false }, { type: 'SET_RETURN', value: 48.6 }, { type: 'ALERT_CYCLE' })
  // compresor otra vez con la WO completada: despeje, nuevo cruce, ciclo → duplicado
  let dup = withWo()
  for (let i = 0; i < 3; i++) dup = run(dup, { type: 'ADVANCE_WO', id: 'WO-2041', now: i })
  dup = run(dup, { type: 'SET_RETURN', value: 34.4 }, { type: 'ADVANCE_CLOCK', seconds: 369 }, { type: 'SET_RETURN', value: 42.3 }, { type: 'ALERT_CYCLE' })
  const all = [doorMatch, doorBelow, fuel, off, dup].map(cycleGaps)
  assert.deepEqual(
    all.map((g) => g.map((x) => x.kind)),
    [['match'], ['below'], ['below'], ['rule-off'], ['duplicate']], // (el log guarda 6: el match viejo ya salió)
  )
  for (const g of all.flat()) assert.equal(g.gap, 45)
})

test('stepClock: avanza lineal hasta cada parada, espera sin perder la parada y nunca retrocede', () => {
  const stops: ClockStop[] = [[2400, 1000 + 720]]
  // lineal: 100 ms de 2400 → 30 s de 720
  assert.equal(stepClock(1000, stops, 0, 100), 1030)
  // tras una espera (ciclo armado de 1230 a 1830 ms con el reloj quieto en 1369 y +45 del ciclo),
  // recupera de 1414 hasta la parada sin saltos y llega exacto a los 2400 ms
  let c = 1414
  let t = 1830
  const seen: number[] = []
  for (const to of [1846, 2000, 2200, 2400]) {
    const n = stepClock(c, stops, t, to)
    assert.ok(n >= c, 'nunca retrocede')
    seen.push(n - c)
    c = n
    t = to
  }
  assert.equal(c, 1720)
  assert.ok(seen[0] < 15, 'el primer paso después del ciclo es chico (sin salto)')
  // dos paradas (puerta): +6 min a los 1500 ms, +12 min a los 3000 ms
  const door: ClockStop[] = [
    [1500, 360],
    [3000, 720],
  ]
  assert.equal(stepClock(0, door, 0, 1500), 360)
  assert.equal(stepClock(360, door, 1500, 2250), 540)
  assert.equal(stepClock(360, door, 1500, 9999), 720)
  // un reloj ya más adelantado que la parada (p. ej. tras el ciclo) no retrocede
  assert.equal(stepClock(800, door, 1500, 2000), 800)
})

test('model.ts y reducer.ts no importan React ni DOM', () => {
  for (const f of ['./model.ts', './reducer.ts']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8')
    const imports = [...src.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1])
    for (const spec of imports) assert.ok(spec.startsWith('./'), `${f} importa ${spec}`)
    assert.ok(!/\b(window|document|requestAnimationFrame|HTMLElement)\b/.test(src.replace(/\/\/.*$/gm, '')), `${f} toca el DOM`)
  }
})
