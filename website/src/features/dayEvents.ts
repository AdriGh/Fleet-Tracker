// "A day on Rigsmith" (spec §11.2): datos de ejemplo (datos de demo, no un replay de la
// flota real) + lógica pura del scrubber. Tiempo = minutos desde medianoche:
// 06:00 = 360 … 21:00 = 1260 (min/max del range nativo, step 1).
// Sin React ni DOM: se prueba con node:test (dayEvents.test.ts). Imports con extensión .ts.
import { fmtClock } from '../lib/format.ts'

export const DAY_START = 360
export const DAY_END = 1260
/** "Play the day": el día completo en 15 s (pausable). */
export const PLAY_MS = 15000

export type Text = { en: string; es: string }
export type Lang = keyof Text
export type CellId = 'dvir' | 'wo' | 'invoice' | 'reefer' | 'shop' | 'cost'
export type Tone = 'steel' | 'ok' | 'warn' | 'alarm'

export interface DayEvent {
  at: number
  text: Text
  /** Celdas de la tira que este evento cambia (se marcan mientras es el evento vigente). */
  touches: CellId[]
}

// Copy exacto de §11.2.
export const DAY_EVENTS: DayEvent[] = [
  {
    at: 402,
    touches: ['dvir'],
    text: {
      en: 'DVIR from the ELD: unit 402, brake chamber air leak.',
      es: 'DVIR desde el ELD: unidad 402, fuga de aire en la cámara de freno.',
    },
  },
  {
    at: 404,
    touches: ['dvir', 'wo'],
    text: {
      en: 'One click: the defect becomes WO-1201, prefilled.',
      es: 'Un clic: el defecto se vuelve la WO-1201, prellenada.',
    },
  },
  {
    at: 680,
    touches: ['shop'],
    text: {
      en: 'PM-A comes due on unit 508. Synced mileage, no meter typed.',
      es: 'Vence el PM-A de la unidad 508. Millaje sincronizado, sin capturar odómetro.',
    },
  },
  {
    at: 855,
    touches: ['invoice', 'wo', 'cost'],
    text: {
      en: 'Brazos Diesel Works’ invoice scanned into WO-1201: 6 lines, $1,284.50, 3.1 s.',
      es: 'Se escanea la factura de Brazos Diesel Works en la WO-1201: 6 líneas, $1,284.50, 3.1 s.',
    },
  },
  {
    at: 872,
    touches: ['reefer'],
    text: {
      en: 'Reefer RF4187 alarm: temp deviation, sev 3.',
      es: 'Alarma del reefer RF4187: desvío de temperatura, sev 3.',
    },
  },
  {
    at: 873,
    touches: ['wo'],
    text: {
      en: 'WO-2063 opens itself from the reefer fault.',
      es: 'La WO-2063 se abre sola desde la falla del reefer.',
    },
  },
  {
    at: 1015,
    touches: ['wo', 'reefer'],
    text: {
      en: 'WO-2063 completed. Return air back in range.',
      es: 'WO-2063 completada. El aire de retorno vuelve a rango.',
    },
  },
  {
    at: 1260,
    touches: ['cost'],
    text: {
      en: 'The day’s cost lands on each unit; reports and CSV ready.',
      es: 'El costo del día queda en cada unidad; reportes y CSV listos.',
    },
  },
]

export interface CellState {
  from: number
  tone: Tone
  text: Text
  /** Recién forjado: la celda brilla y se enfría (<1.2 s, solo con efectos completos). */
  flash?: boolean
}
export interface Cell {
  id: CellId
  label: Text
  states: CellState[]
}

// Tira de estado (6 celdas): lo vigente al minuto t. Cada estado sale de un evento de arriba.
export const CELLS: Cell[] = [
  {
    id: 'dvir',
    label: { en: 'DVIR', es: 'DVIR' },
    states: [
      { from: DAY_START, tone: 'steel', text: { en: 'No defects yet', es: 'Sin defectos aún' } },
      { from: 402, tone: 'warn', text: { en: 'Unit 402 · brake air leak', es: 'Unidad 402 · fuga de aire' } },
      { from: 404, tone: 'steel', text: { en: 'Defect → WO-1201', es: 'Defecto → WO-1201' } },
    ],
  },
  {
    id: 'wo',
    label: { en: 'Work orders', es: 'Órdenes' },
    states: [
      { from: DAY_START, tone: 'steel', text: { en: 'None open', es: 'Ninguna abierta' } },
      { from: 404, tone: 'steel', text: { en: 'WO-1201 · prefilled', es: 'WO-1201 · prellenada' } },
      { from: 855, tone: 'steel', text: { en: 'WO-1201 · 6 lines filled', es: 'WO-1201 · 6 líneas llenas' } },
      { from: 873, tone: 'steel', flash: true, text: { en: 'WO-2063 · opened itself', es: 'WO-2063 · se abrió sola' } },
      { from: 1015, tone: 'ok', text: { en: 'WO-2063 · completed', es: 'WO-2063 · completada' } },
    ],
  },
  {
    id: 'invoice',
    label: { en: 'Invoice', es: 'Factura' },
    states: [
      { from: DAY_START, tone: 'steel', text: { en: 'None scanned', es: 'Ninguna escaneada' } },
      { from: 855, tone: 'ok', text: { en: '6 lines · 3.1 s', es: '6 líneas · 3.1 s' } },
    ],
  },
  {
    id: 'reefer',
    label: { en: 'Reefer', es: 'Reefer' },
    states: [
      { from: DAY_START, tone: 'ok', text: { en: 'RF4187 · in range', es: 'RF4187 · en rango' } },
      { from: 872, tone: 'alarm', flash: true, text: { en: 'RF4187 · alarm · sev 3', es: 'RF4187 · alarma · sev 3' } },
      { from: 1015, tone: 'ok', text: { en: 'RF4187 · back in range', es: 'RF4187 · de vuelta en rango' } },
    ],
  },
  {
    id: 'shop',
    label: { en: 'Shop', es: 'Taller' },
    states: [
      { from: DAY_START, tone: 'steel', text: { en: 'No PM due', es: 'Sin PM pendiente' } },
      { from: 680, tone: 'warn', text: { en: 'PM-A due · unit 508', es: 'PM-A pendiente · unidad 508' } },
    ],
  },
  {
    id: 'cost',
    label: { en: 'Cost', es: 'Costo' },
    states: [
      { from: DAY_START, tone: 'steel', text: { en: '$0.00 today', es: '$0.00 hoy' } },
      { from: 855, tone: 'steel', text: { en: '$1,284.50 on WO-1201', es: '$1,284.50 en la WO-1201' } },
      { from: 1260, tone: 'ok', text: { en: 'On each unit · CSV ready', es: 'En cada unidad · CSV listo' } },
    ],
  },
]

/** Minuto entero dentro del día. */
export function clampMinute(t: number): number {
  if (!Number.isFinite(t)) return DAY_START
  return Math.min(DAY_END, Math.max(DAY_START, Math.round(t)))
}

/** Índice del evento vigente al minuto t (el último con at ≤ t), o −1 antes del primero. */
export function eventIndexAt(t: number): number {
  let idx = -1
  for (let i = 0; i < DAY_EVENTS.length; i++) if (DAY_EVENTS[i].at <= t) idx = i
  return idx
}

/**
 * Eventos cruzados al pasar del evento vigente `from` al `to` (índices de eventIndexAt).
 * "Play the day" avanza ~1 min por frame: 6:42/6:44 o 2:32/2:33 pueden caer en el mismo
 * frame, y cada uno se anuncia igual. Hacia atrás (o sin cambio) no hay nada que anunciar.
 */
export function crossedEvents(from: number, to: number): number[] {
  const out: number[] = []
  for (let k = Math.max(from + 1, 0); k <= Math.min(to, DAY_EVENTS.length - 1); k++) out.push(k)
  return out
}

/** PageUp: el próximo evento estrictamente después de t (o el fin del día). */
export function nextEventTime(t: number): number {
  for (const e of DAY_EVENTS) if (e.at > t) return e.at
  return DAY_END
}

/** PageDown: el evento anterior estrictamente antes de t (o el inicio del día). */
export function prevEventTime(t: number): number {
  let p = DAY_START
  for (const e of DAY_EVENTS) if (e.at < t) p = e.at
  return p
}

/** Estado vigente de una celda al minuto t. */
export function cellStateAt(cell: Cell, t: number): CellState {
  let s = cell.states[0]
  for (const x of cell.states) if (x.from <= t) s = x
  return s
}

/** Progreso 0..1 del día. */
export function dayProgress(t: number): number {
  return (clampMinute(t) - DAY_START) / (DAY_END - DAY_START)
}

/** Hora del reloj: 402 -> '6:42 a.m.' (formato US en ambos idiomas, §8.1). */
export function clockAt(t: number): string {
  return fmtClock(clampMinute(t) * 60)
}

const BEFORE: Text = { en: 'The day is just starting.', es: 'El día apenas empieza.' }

/** Texto del evento vigente (o el de "antes del primero"). */
export function eventTextAt(t: number, lang: Lang): string {
  const i = eventIndexAt(t)
  return i < 0 ? BEFORE[lang] : DAY_EVENTS[i].text[lang]
}

/** aria-valuetext del range: hora + evento vigente. */
export function valueText(t: number, lang: Lang): string {
  return `${clockAt(t)} · ${eventTextAt(t, lang)}`
}
