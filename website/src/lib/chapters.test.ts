// Capítulos del demo del Home (spec §9.2b). Corre con `npm run test` (node --test).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chapterAt, fmtTimestamp, isoDuration, parseTranscript, type Chapter } from './chapters.ts'

// Tiempos del guion (storyboard §6): A1 0 · P1 4.5 · A2 20 · P2 24.5 · A3 44 · END 48.5 (fin 56.5).
const CHAPTERS: Chapter[] = [0, 4.5, 20, 24.5, 44, 48.5].map((start, i) => ({ start, title: `C${i}`, text: '' }))

test('parseTranscript: valida, recorta y ordena; nunca tira', () => {
  const parsed = parseTranscript([
    { start: 4.5, title: ' The work order opens itself ', text: ' In Rigsmith… ' },
    { start: 0, title: '2:14 a.m. — a reefer faults', text: 'Night at the yard.' },
    { start: -1, title: 'negativo', text: '' },
    { start: '20', title: 'start como texto', text: '' },
    { start: 20, title: '   ', text: 'sin título' },
    { start: 24.5, title: 'Sin texto' },
    null,
    'basura',
  ])
  assert.deepEqual(parsed, [
    { start: 0, title: '2:14 a.m. — a reefer faults', text: 'Night at the yard.' },
    { start: 4.5, title: 'The work order opens itself', text: 'In Rigsmith…' },
    { start: 24.5, title: 'Sin texto', text: '' },
  ])
  assert.deepEqual(parseTranscript(null), [])
  assert.deepEqual(parseTranscript({ start: 0, title: 'x' }), [])
  assert.deepEqual(parseTranscript([{ start: Number.NaN, title: 'x' }]), [])
})

test('chapterAt: el último capítulo con start ≤ t', () => {
  assert.equal(chapterAt(CHAPTERS, 0), 0)
  assert.equal(chapterAt(CHAPTERS, 4.4), 0)
  assert.equal(chapterAt(CHAPTERS, 4.5), 1)
  assert.equal(chapterAt(CHAPTERS, 19.9), 1)
  assert.equal(chapterAt(CHAPTERS, 20), 2)
  assert.equal(chapterAt(CHAPTERS, 56.5), 5)
  assert.equal(chapterAt(CHAPTERS, 999), 5)
})

test('chapterAt: tolera el redondeo del currentTime al saltar (50 ms)', () => {
  assert.equal(chapterAt(CHAPTERS, 24.47), 3)
  assert.equal(chapterAt(CHAPTERS, 24.4), 2)
})

test('chapterAt: sin capítulos, antes del primero o t inválido → -1', () => {
  assert.equal(chapterAt([], 10), -1)
  assert.equal(chapterAt([{ start: 2, title: 'x', text: '' }], 1), -1)
  assert.equal(chapterAt(CHAPTERS, Number.NaN), -1)
})

test('fmtTimestamp: m:ss truncado', () => {
  assert.equal(fmtTimestamp(0), '0:00')
  assert.equal(fmtTimestamp(4.5), '0:04')
  assert.equal(fmtTimestamp(48.5), '0:48')
  assert.equal(fmtTimestamp(56.5), '0:56')
  assert.equal(fmtTimestamp(62), '1:02')
  assert.equal(fmtTimestamp(-3), '0:00')
  assert.equal(fmtTimestamp(Number.NaN), '0:00')
})

test('isoDuration: para <time dateTime>', () => {
  assert.equal(isoDuration(4.5), 'PT4.5S')
  assert.equal(isoDuration(0), 'PT0S')
  assert.equal(isoDuration(48.5), 'PT48.5S')
})
