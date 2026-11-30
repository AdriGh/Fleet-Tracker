// La Forja: contrato de la coreografía (§9.3) y de los datos de muestra.
// Corre con `npm run test` (node --test con type stripping; tsc excluye *.test.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTimeline, fmtSeconds, FORGE_MS, LINE_MS, BEAD_MS, ALL_FIELDS, FIELD_BIT } from './timeline.ts'
import type { Step } from './timeline.ts'
import { SAMPLE_EN, SAMPLE_ES, partsRunning, totalOf, woOf } from './model.ts'

const at = (steps: Step[], pred: (s: Step) => boolean) => steps.filter(pred).map((s) => s.at)

test('EN sample: invoice and work order add up (§9.3)', () => {
  assert.equal(SAMPLE_EN.vendor, 'Brazos Diesel Works')
  assert.equal(SAMPLE_EN.lines.length, 6)
  assert.deepEqual(partsRunning(SAMPLE_EN), [36800, 46440, 50260, 56450])
  assert.equal(totalOf(SAMPLE_EN), 128450)
  assert.deepEqual(woOf(SAMPLE_EN), {
    wo: 'WO-1201',
    vendor: 'Brazos Diesel Works',
    unit: '402',
    partsCount: 4,
    partsCents: 56450,
    laborHours: 6.5,
    laborCents: 61750,
    suppliesCents: 10250,
    totalCents: 128450,
  })
})

test('ES sample (behind FLAGS.esInvoiceSample) adds up too', () => {
  assert.equal(SAMPLE_ES.vendor, 'Taller Hermanos Ruiz')
  assert.deepEqual(partsRunning(SAMPLE_ES), [21400, 40390, 45070])
  const wo = woOf(SAMPLE_ES)
  assert.equal(wo.wo, 'WO-1202')
  assert.equal(wo.partsCents, 45070)
  assert.equal(wo.laborCents, 28500)
  assert.equal(wo.laborHours, 3)
  assert.equal(wo.suppliesCents, 3850)
  assert.equal(wo.totalCents, 77420)
})

test('choreography matches the §9.3 table to the millisecond', () => {
  const s = buildTimeline(SAMPLE_EN)
  // ordenada y dentro de 0..3100
  for (let i = 1; i < s.length; i++) assert.ok(s[i - 1].at <= s[i].at, 'sorted')
  assert.equal(s[0].kind, 'start')
  assert.equal(s[0].at, 0)
  assert.deepEqual(at(s, (x) => x.kind === 'sweep'), [0])
  const sweep = s.find((x) => x.kind === 'sweep')
  assert.ok(sweep && sweep.kind === 'sweep' && sweep.ms === 1500, 'sweep 0–1500 (6 × 250 ms)')
  // una lectura por línea, 250 ms c/u; bead de 200 ms y flamazo al llegar
  assert.deepEqual(at(s, (x) => x.kind === 'read'), [125, 375, 625, 875, 1125, 1375])
  assert.deepEqual(
    at(s, (x) => x.kind === 'flare'),
    [125, 375, 625, 875, 1125, 1375].map((t) => t + BEAD_MS),
  )
  assert.equal(LINE_MS, 250)
  // strikes
  const strike = (f: string) => at(s, (x) => x.kind === 'strike' && x.field === f)
  assert.deepEqual(strike('vendor'), [450])
  assert.deepEqual(strike('unit'), [700])
  assert.deepEqual(strike('labor'), [1500])
  assert.deepEqual(strike('supplies'), [1800])
  assert.deepEqual(strike('total'), [2000])
  // Parts rueda 368.00 → 464.40 → 502.60 → 564.50 a 900/1050/1200/1350
  const rolls = s.filter((x) => x.kind === 'roll')
  assert.deepEqual(
    rolls.map((x) => [x.at, x.kind === 'roll' ? x.cents : 0]),
    [
      [900, 36800],
      [1050, 46440],
      [1200, 50260],
      [1350, 56450],
    ],
  )
  // chips y cierre
  assert.deepEqual(at(s, (x) => x.kind === 'chip'), [2050, 2150, 2250])
  assert.deepEqual(at(s, (x) => x.kind === 'done'), [FORGE_MS])
  assert.equal(FORGE_MS, 3100)
  assert.equal(s[s.length - 1].kind, 'done')
})

test('heat only on Vendor and Total; exactly 8 sparks, only at the Total', () => {
  const s = buildTimeline(SAMPLE_EN)
  assert.deepEqual(at(s, (x) => x.kind === 'strike' && !!x.heat), [450, 2000])
  const sparks = s.filter((x) => x.kind === 'strike' && x.sparks)
  assert.equal(sparks.length, 1)
  const total = sparks[0]
  assert.ok(total.kind === 'strike' && total.field === 'total' && total.sparks === 8)
  // nada queda caliente > 1.2 s: el segundo golpe llega después de que el primero se enfrió (900 ms)
  assert.ok(2000 - 450 > 900)
})

test('every field lands before the stamp; bitmask covers all fields', () => {
  const s = buildTimeline(SAMPLE_EN)
  let mask = 0
  for (const x of s) {
    if (x.kind === 'strike') mask |= FIELD_BIT[x.field]
    if (x.kind === 'roll') mask |= FIELD_BIT.parts
    if (x.kind === 'done') break
  }
  assert.equal(mask, ALL_FIELDS)
})

test('ES sample keeps the same clock (5 lines, 3 parts)', () => {
  const s = buildTimeline(SAMPLE_ES)
  assert.equal(s.filter((x) => x.kind === 'read').length, 5)
  assert.deepEqual(at(s, (x) => x.kind === 'roll'), [900, 1050, 1200])
  assert.deepEqual(at(s, (x) => x.kind === 'done'), [3100])
})

test('chronometer truncates to tenths and lands on 3.1 s', () => {
  assert.equal(fmtSeconds(0), '0.0 s')
  assert.equal(fmtSeconds(99), '0.0 s')
  assert.equal(fmtSeconds(1550), '1.5 s')
  assert.equal(fmtSeconds(3099), '3.0 s')
  assert.equal(fmtSeconds(3100), '3.1 s')
  assert.equal(fmtSeconds(-5), '0.0 s')
})
