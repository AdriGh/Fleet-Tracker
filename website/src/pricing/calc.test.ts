// node --test: lógica de la calculadora de /pricing (spec §12.1.3, §17.6).
// Los precios salen de lib/pricing; acá se fijan los casos de aceptación.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RANGE, clampAssets, fraction, pageStep, quote, thumbAt, tier } from './calc.ts'
import { ENTERPRISE_FROM, FLEET_MIN, MIN_ASSETS_FOR_PER_ASSET, PER_ASSET } from '../lib/pricing.ts'

test('quote: totals at 10/16/17/100/300/500 assets come from lib/pricing', () => {
  const cases: Array<[number, number, number, number]> = [
    // assets, fleet, market, savings
    [10, 49, 50, 1],
    [16, 49, 80, 31],
    [17, 51, 85, 34],
    [100, 300, 500, 200],
    [300, 900, 1500, 600],
    [500, 1500, 2500, 1000],
  ]
  for (const [n, fleet, market, savings] of cases) {
    assert.deepEqual(quote(n), { fleet, market, savings }, `at ${n} assets`)
  }
})

test('tier: $49 minimum below 17, per asset from 17, volume from 300', () => {
  assert.equal(MIN_ASSETS_FOR_PER_ASSET, Math.ceil(FLEET_MIN / PER_ASSET))
  assert.equal(tier(10), 'minimum')
  assert.equal(tier(15), 'minimum')
  assert.equal(tier(16), 'minimum')
  assert.equal(tier(17), 'standard')
  assert.equal(tier(20), 'standard')
  assert.equal(tier(100), 'standard')
  assert.equal(tier(ENTERPRISE_FROM - 5), 'standard')
  assert.equal(tier(ENTERPRISE_FROM), 'volume')
  assert.equal(tier(500), 'volume')
})

test('clampAssets: snaps to the step and stays within 10..500', () => {
  assert.equal(clampAssets(100), 100)
  assert.equal(clampAssets(12), 10)
  assert.equal(clampAssets(13), 15)
  assert.equal(clampAssets(0), RANGE.min)
  assert.equal(clampAssets(-40), RANGE.min)
  assert.equal(clampAssets(9999), RANGE.max)
  assert.equal(clampAssets(Number.NaN), RANGE.initial)
})

test('pageStep: PageUp/PageDown move ±50 and stop at the ends', () => {
  assert.equal(pageStep(100, 1), 150)
  assert.equal(pageStep(100, -1), 50)
  assert.equal(pageStep(480, 1), 500)
  assert.equal(pageStep(500, 1), 500)
  assert.equal(pageStep(30, -1), 10)
  assert.equal(pageStep(10, -1), 10)
})

test('fraction and thumbAt: thumb-centred fill from 0 to 1', () => {
  assert.equal(fraction(RANGE.min), 0)
  assert.equal(fraction(RANGE.max), 1)
  assert.equal(fraction(255), 0.5)
  assert.equal(thumbAt(0), 'calc(11px + (100% - 22px) * 0)')
  assert.equal(thumbAt(1), 'calc(11px + (100% - 22px) * 1)')
  assert.equal(thumbAt(2), 'calc(11px + (100% - 22px) * 1)')
})
