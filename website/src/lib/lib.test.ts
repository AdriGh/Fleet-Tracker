// Contrato de src/lib (spec §7.1). Corre con `npm run test` (node --test, TS nativo);
// tsc lo excluye. Imports con extensión .ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fmtUSD, fmtInt, fmtTemp, fmtDelta, fmtClock, MINUS } from './format.ts'
import {
  PER_ASSET,
  FLEET_MIN,
  ENTERPRISE_FROM,
  MARKET_PER_ASSET,
  TRIAL_DAYS,
  MARKET_RANGE,
  MIN_ASSETS_FOR_PER_ASSET,
  fleetPrice,
  marketPrice,
  savings,
  PLANS,
  PLAN_ORDER,
  planPrice,
  planSavings,
  minAssetsFor,
} from './pricing.ts'
import { DUR, EASE, coolingEase, ms } from './motion.ts'
import { canUseServiceWorker, isElectron, isStandalone, finePointer } from './platform.ts'
import { readPref, writePref } from './storage.ts'

test('fmtUSD: centavos solo si hacen falta, o forzados', () => {
  assert.equal(fmtUSD(1284.5), '$1,284.50')
  assert.equal(fmtUSD(300), '$300')
  assert.equal(fmtUSD(300, { cents: true }), '$300.00')
  assert.equal(fmtUSD(1284.5, { cents: false }), '$1,285')
  assert.equal(fmtUSD(4185.55), '$4,185.55')
  assert.equal(fmtUSD(-12), `${MINUS}$12`)
  assert.equal(fmtUSD(-0.001), '$0')
})

test('fmtInt / fmtTemp / fmtDelta: formato US y signo menos U+2212', () => {
  assert.equal(fmtInt(305800), '305,800')
  assert.equal(fmtTemp(48.6), '48.6°F')
  assert.equal(fmtTemp(34), '34.0°F')
  assert.equal(fmtTemp(-9.4), '−9.4°F')
  assert.equal(fmtTemp(-0.04), '0.0°F')
  assert.equal(fmtDelta(14.6), '+14.6°')
  assert.equal(fmtDelta(-2), '−2.0°')
  assert.equal(fmtDelta(0), '+0.0°')
})

test('fmtClock: reloj de 12 h estilo AP', () => {
  assert.equal(fmtClock(8047), '2:14 a.m.')
  assert.equal(fmtClock(8047, { seconds: true }), '2:14:07 a.m.')
  assert.equal(fmtClock(8092, { seconds: true }), '2:14:52 a.m.')
  assert.equal(fmtClock(12600), '3:30 a.m.')
  assert.equal(fmtClock(0), '12:00 a.m.')
  assert.equal(fmtClock(43200), '12:00 p.m.')
  assert.equal(fmtClock(14 * 3600 + 15 * 60), '2:15 p.m.')
  assert.equal(fmtClock(21 * 3600), '9:00 p.m.')
  assert.equal(fmtClock(86400 + 60), '12:01 a.m.')
})

test('pricing: constantes y casos 10/16/17/100/300/500', () => {
  assert.deepEqual([PER_ASSET, FLEET_MIN, ENTERPRISE_FROM, MARKET_PER_ASSET, TRIAL_DAYS], [3, 49, 300, 5, 30])
  assert.deepEqual([...MARKET_RANGE], [4, 6])
  assert.equal(MIN_ASSETS_FOR_PER_ASSET, Math.ceil(FLEET_MIN / PER_ASSET))
  const cases: Array<[number, number, number, number]> = [
    [10, 49, 50, 1],
    [16, 49, 80, 31],
    [17, 51, 85, 34],
    [100, 300, 500, 200],
    [300, 900, 1500, 600],
    [500, 1500, 2500, 1000],
  ]
  for (const [n, fleet, market, keep] of cases) {
    assert.equal(fleetPrice(n), fleet, `fleet ${n}`)
    assert.equal(marketPrice(n), market, `market ${n}`)
    assert.equal(savings(n), keep, `savings ${n}`)
  }
  assert.equal(savings(1), 0)
})

test('pricing: tres planes (Basic $2/$29, Fleet $3/$49, Premium $5/$99)', () => {
  assert.deepEqual([...PLAN_ORDER], ['basic', 'fleet', 'premium'])
  assert.deepEqual(PLANS.basic, { perAsset: 2, min: 29 })
  assert.deepEqual(PLANS.fleet, { perAsset: PER_ASSET, min: FLEET_MIN })
  assert.deepEqual(PLANS.premium, { perAsset: 5, min: 99 })
  // Desde cuántas unidades rige el precio por unidad (antes, el mínimo).
  assert.equal(minAssetsFor('basic'), 15)
  assert.equal(minAssetsFor('fleet'), MIN_ASSETS_FOR_PER_ASSET)
  assert.equal(minAssetsFor('premium'), 20)
  const cases: Array<[number, number, number, number]> = [
    // assets, basic, fleet, premium
    [10, 29, 49, 99],
    [15, 30, 49, 99],
    [20, 40, 60, 100],
    [100, 200, 300, 500],
    [500, 1000, 1500, 2500],
  ]
  for (const [n, basic, fleet, premium] of cases) {
    assert.equal(planPrice('basic', n), basic, `basic ${n}`)
    assert.equal(planPrice('fleet', n), fleet, `fleet ${n}`)
    assert.equal(fleetPrice(n), fleet, `fleetPrice ${n}`)
    assert.equal(planPrice('premium', n), premium, `premium ${n}`)
  }
  // Basic y Fleet siempre quedan bajo el promedio del mercado; Premium nunca (es el caro).
  for (let n = 10; n <= 500; n += 5) {
    assert.ok(planSavings('basic', n) > 0, `basic ahorra a ${n}`)
    assert.ok(planSavings('fleet', n) > 0, `fleet ahorra a ${n}`)
    assert.equal(planSavings('premium', n), 0, `premium a ${n}`)
  }
  assert.equal(planSavings('fleet', 100), savings(100))
})

test('motion: tokens y enfriamiento de Newton', () => {
  assert.equal(DUR.cool, 0.9)
  assert.equal(DUR.forge, 3.1)
  assert.deepEqual([...EASE.strike], [0.2, 0, 0, 1])
  assert.equal(coolingEase(0), 0)
  assert.equal(coolingEase(1), 1)
  assert.ok(coolingEase(1 / 3) > 0.6 && coolingEase(1 / 3) < 0.7) // 1 tau ~ 63 %
  assert.equal(ms(DUR.quench), 360)
})

test('platform y storage: seguros fuera del navegador', () => {
  assert.equal(canUseServiceWorker(), false)
  assert.equal(isElectron(), false)
  assert.equal(isStandalone(), false)
  assert.equal(finePointer(), false)
  assert.equal(readPref('rs-lang'), null)
  assert.doesNotThrow(() => writePref('rs-lang', 'es'))
})
