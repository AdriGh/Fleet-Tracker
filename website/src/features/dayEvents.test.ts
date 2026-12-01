// Contrato del scrubber "A day on Rigsmith" (spec §11.2). Corre con `npm run test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CELLS,
  DAY_END,
  DAY_EVENTS,
  DAY_START,
  PLAY_MS,
  cellStateAt,
  clampMinute,
  clockAt,
  crossedEvents,
  dayProgress,
  eventIndexAt,
  eventTextAt,
  nextEventTime,
  prevEventTime,
  valueText,
} from './dayEvents.ts'
import type { Cell } from './dayEvents.ts'

test('rango nativo 06:00–21:00 en minutos, Play de 15 s', () => {
  assert.equal(DAY_START, 360)
  assert.equal(DAY_END, 1260)
  assert.equal(PLAY_MS, 15000)
  assert.equal(clockAt(DAY_START), '6:00 a.m.')
  assert.equal(clockAt(DAY_END), '9:00 p.m.')
})

test('los 8 eventos del spec, en orden y con sus horas', () => {
  assert.deepEqual(
    DAY_EVENTS.map((e) => clockAt(e.at)),
    ['6:42 a.m.', '6:44 a.m.', '11:20 a.m.', '2:15 p.m.', '2:32 p.m.', '2:33 p.m.', '4:55 p.m.', '9:00 p.m.'],
  )
  for (let i = 1; i < DAY_EVENTS.length; i++) assert.ok(DAY_EVENTS[i].at > DAY_EVENTS[i - 1].at)
  for (const e of DAY_EVENTS) {
    assert.ok(e.at >= DAY_START && e.at <= DAY_END)
    assert.ok(e.text.en.length > 10 && e.text.es.length > 10)
  }
})

test('evento vigente: el último con at ≤ t', () => {
  assert.equal(eventIndexAt(DAY_START), -1)
  assert.equal(eventIndexAt(401), -1)
  assert.equal(eventIndexAt(402), 0)
  assert.equal(eventIndexAt(403), 0)
  assert.equal(eventIndexAt(404), 1)
  assert.equal(eventIndexAt(872), 4)
  assert.equal(eventIndexAt(873), 5)
  assert.equal(eventIndexAt(1259), 6)
  assert.equal(eventIndexAt(DAY_END), 7)
})

test('PageUp / PageDown saltan al evento siguiente / anterior (bordes = límites del día)', () => {
  assert.equal(nextEventTime(DAY_START), 402)
  assert.equal(nextEventTime(402), 404)
  assert.equal(nextEventTime(500), 680)
  assert.equal(nextEventTime(872), 873)
  assert.equal(nextEventTime(1015), 1260)
  assert.equal(nextEventTime(DAY_END), DAY_END)
  assert.equal(prevEventTime(DAY_END), 1015)
  assert.equal(prevEventTime(873), 872)
  assert.equal(prevEventTime(700), 680)
  assert.equal(prevEventTime(402), DAY_START)
  assert.equal(prevEventTime(DAY_START), DAY_START)
})

test('aria-valuetext = hora + evento vigente (EN y ES)', () => {
  assert.equal(valueText(380, 'en'), '6:20 a.m. · The day is just starting.')
  assert.equal(valueText(380, 'es'), '6:20 a.m. · El día apenas empieza.')
  assert.equal(valueText(872, 'en'), '2:32 p.m. · Reefer RF4187 alarm: temp deviation, sev 3.')
  assert.equal(valueText(900, 'es'), '3:00 p.m. · La WO-2063 se abre sola desde la falla del reefer.')
  assert.equal(eventTextAt(DAY_END, 'en'), 'The day’s cost lands on each unit; reports and CSV ready.')
})

test('tira de estado: la alarma del reefer vive de 2:32 a 4:55 p.m.', () => {
  const reefer = CELLS.find((c) => c.id === 'reefer') as Cell
  assert.equal(cellStateAt(reefer, 871).tone, 'ok')
  assert.equal(cellStateAt(reefer, 872).tone, 'alarm')
  assert.equal(cellStateAt(reefer, 1014).tone, 'alarm')
  assert.equal(cellStateAt(reefer, 1015).tone, 'ok')
  // Rojo escaso: la única celda que puede estar en alarma es la del reefer.
  for (const c of CELLS) for (const s of c.states) if (s.tone === 'alarm') assert.equal(c.id, 'reefer')
  // Cada celda arranca al inicio del día y sus estados van en orden.
  for (const c of CELLS) {
    assert.equal(c.states[0].from, DAY_START)
    for (let i = 1; i < c.states.length; i++) assert.ok(c.states[i].from > c.states[i - 1].from)
  }
  assert.equal(CELLS.length, 6)
})

test('clamp y progreso', () => {
  assert.equal(clampMinute(12), DAY_START)
  assert.equal(clampMinute(99999), DAY_END)
  assert.equal(clampMinute(Number.NaN), DAY_START)
  assert.equal(clampMinute(872.4), 872)
  assert.equal(dayProgress(DAY_START), 0)
  assert.equal(dayProgress(DAY_END), 1)
  assert.equal(dayProgress(810), 0.5)
})

test('Play anuncia cada evento cruzado aunque varios caigan en el mismo frame', () => {
  // 2:31 p.m. → 2:33 p.m. en un frame: la alarma (2:32) y la WO (2:33), en orden.
  assert.deepEqual(crossedEvents(eventIndexAt(871), eventIndexAt(873)), [4, 5])
  // 6:41 → 6:45: el DVIR y el clic que lo vuelve WO-1201.
  assert.deepEqual(crossedEvents(eventIndexAt(401), eventIndexAt(405)), [0, 1])
  assert.deepEqual(crossedEvents(-1, 0), [0])
  assert.deepEqual(crossedEvents(-1, DAY_EVENTS.length - 1), DAY_EVENTS.map((_, i) => i))
  // Sin cambio o hacia atrás: nada.
  assert.deepEqual(crossedEvents(3, 3), [])
  assert.deepEqual(crossedEvents(5, 2), [])
})
