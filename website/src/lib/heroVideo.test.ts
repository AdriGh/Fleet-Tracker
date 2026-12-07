// Contrato del video de fondo del hero (spec §9.1.1). Corre con `npm run test` (node --test).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HERO_VIDEO_MIN_WIDTH, canPlayHeroVideo, heroVideoBlocker, type HeroVideoEnv } from './heroVideo.ts'

// Escritorio rápido, pestaña visible, sin pedidos de ahorro ni de movimiento reducido.
const OK: HeroVideoEnv = { reducedEffects: false, saveData: false, effectiveType: '4g', viewportWidth: 1440, hidden: false }

test('escritorio rápido y visible: se puede', () => {
  assert.equal(heroVideoBlocker(OK), null)
  assert.equal(canPlayHeroVideo(OK), true)
})

test('efectos reducidos (SO o toggle del footer): no', () => {
  assert.equal(heroVideoBlocker({ ...OK, reducedEffects: true }), 'reduced-effects')
  assert.equal(canPlayHeroVideo({ ...OK, reducedEffects: true }), false)
})

test('Save-Data: no', () => {
  assert.equal(heroVideoBlocker({ ...OK, saveData: true }), 'save-data')
})

test('conexión: solo 4g; desconocida (sin Network Information API) no bloquea', () => {
  for (const type of ['slow-2g', '2g', '3g']) {
    assert.equal(heroVideoBlocker({ ...OK, effectiveType: type }), 'slow-connection', type)
  }
  assert.equal(heroVideoBlocker({ ...OK, effectiveType: undefined }), null)
  assert.equal(heroVideoBlocker({ ...OK, effectiveType: '' }), null)
})

test(`ancho: desde ${HERO_VIDEO_MIN_WIDTH} px; menos (o NaN) no`, () => {
  assert.equal(HERO_VIDEO_MIN_WIDTH, 768)
  assert.equal(heroVideoBlocker({ ...OK, viewportWidth: 768 }), null)
  assert.equal(heroVideoBlocker({ ...OK, viewportWidth: 767 }), 'narrow')
  assert.equal(heroVideoBlocker({ ...OK, viewportWidth: 390 }), 'narrow')
  assert.equal(heroVideoBlocker({ ...OK, viewportWidth: Number.NaN }), 'narrow')
})

test('pestaña oculta: no (el componente espera a que vuelva a estar visible)', () => {
  assert.equal(heroVideoBlocker({ ...OK, hidden: true }), 'hidden')
})

test('clip ya pedido en esta vista: Save-Data y la conexión dejan de contar', () => {
  const requested = { requested: true }
  assert.equal(heroVideoBlocker({ ...OK, saveData: true }, requested), null)
  for (const type of ['slow-2g', '2g', '3g']) {
    assert.equal(heroVideoBlocker({ ...OK, effectiveType: type }, requested), null, type)
  }
  assert.equal(canPlayHeroVideo({ ...OK, saveData: true, effectiveType: '3g' }, requested), true)
  // Antes de pedirlo, sí cuentan (default y requested: false).
  assert.equal(heroVideoBlocker({ ...OK, effectiveType: '3g' }, { requested: false }), 'slow-connection')
})

test('clip ya pedido: efectos reducidos, ancho y pestaña siguen contando', () => {
  const requested = { requested: true }
  assert.equal(heroVideoBlocker({ ...OK, reducedEffects: true }, requested), 'reduced-effects')
  assert.equal(heroVideoBlocker({ ...OK, viewportWidth: 700 }, requested), 'narrow')
  assert.equal(heroVideoBlocker({ ...OK, hidden: true }, requested), 'hidden')
  const all: HeroVideoEnv = { reducedEffects: false, saveData: true, effectiveType: '2g', viewportWidth: 390, hidden: true }
  assert.equal(heroVideoBlocker(all, requested), 'narrow')
})

test('precedencia: se informa el primer motivo', () => {
  const all: HeroVideoEnv = { reducedEffects: true, saveData: true, effectiveType: '3g', viewportWidth: 390, hidden: true }
  assert.equal(heroVideoBlocker(all), 'reduced-effects')
  assert.equal(heroVideoBlocker({ ...all, reducedEffects: false }), 'save-data')
  assert.equal(heroVideoBlocker({ ...all, reducedEffects: false, saveData: false }), 'slow-connection')
  assert.equal(heroVideoBlocker({ ...all, reducedEffects: false, saveData: false, effectiveType: '4g' }), 'narrow')
  assert.equal(
    heroVideoBlocker({ ...all, reducedEffects: false, saveData: false, effectiveType: '4g', viewportWidth: 1024 }),
    'hidden',
  )
})
