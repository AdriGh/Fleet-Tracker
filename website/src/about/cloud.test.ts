import { test } from 'node:test'
import assert from 'node:assert/strict'
import { revisionCloud } from './cloud.ts'

test('revision cloud: closed path, one arc per scallop, outward sweep', () => {
  const c = revisionCloud(331, 71, 365, 137, { across: 4, down: 8 })
  assert.match(c.d, /^M331 71 /)
  assert.match(c.d, / Z$/)
  const arcs = c.d.match(/ A[^A Z]+ [^A Z]+ 0 0 1 [^A Z]+ [^A Z]+/g) ?? []
  assert.equal(arcs.length, 2 * 4 + 2 * 8)
  // El último arco vuelve exactamente al punto de partida.
  assert.ok(arcs[arcs.length - 1].endsWith(' 331 71'))
  // Semicírculos: el festón sobresale medio festón.
  assert.equal(c.bulge.y, 34 / 4 / 2)
  assert.equal(c.bulge.x, 66 / 8 / 2)
})

test('revision cloud: cusps sit on the rectangle, evenly spaced', () => {
  const c = revisionCloud(331, 71, 365, 137, { across: 4, down: 8 })
  assert.deepEqual(c.cusps.top[2], { x: 348, y: 71 }) // centro del lado superior
  assert.deepEqual(c.cusps.right[4], { x: 365, y: 104 }) // centro del lado derecho
  assert.equal(c.cusps.top.length, 5)
  assert.equal(c.cusps.left.length, 9)
  for (const p of c.cusps.bottom) assert.equal(p.y, 137)
})

test('revision cloud: flatter scallops bulge less than a semicircle', () => {
  const round = revisionCloud(0, 0, 40, 40, { across: 4, down: 4 })
  const flat = revisionCloud(0, 0, 40, 40, { across: 4, down: 4, k: 1.4 })
  assert.ok(flat.bulge.x < round.bulge.x)
  assert.ok(flat.bulge.x > 0)
})
