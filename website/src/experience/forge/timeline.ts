// Coreografía de La Forja (spec §9.3), declarativa: una lista de pasos { at, kind, … }
// en ms REALES desde que arranca. useForge la reproduce con timeouts limpiables y un
// cronómetro rAF por ref. Puro (sin React ni DOM): lo testea timeline.test.ts.
//
//    0      aria-busy=true · cronómetro arranca · el haz de Sweep entra arriba de la factura
//    0–1500 el haz baja línea por línea (250 ms c/u); por línea: bead al firebox (200 ms) + flamazo
//  450      Strike Vendor (+ strike() de calor en la card)
//  700      Strike Unit
//  900–1350 Parts rueda con Odometer (900/1050/1200/1350)
// 1500      Strike Labor
// 1800      Strike Shop supplies
// 2000      Strike Total + 8 chispas; chips a 2050/2150/2250; 2000–2900 la card se enfría
// 3100      Hallmark + READY + cronómetro se detiene + aria-busy=false + anuncio
import type { Sample } from './model.ts'
import { partsRunning } from './model.ts'

export const FORGE_MS = 3100 // = DUR.forge: el claim real (~3 s) en tiempo real
export const LINE_MS = 250
export const BEAD_MS = 200
export const FLARE_MS = 160
export const SPARKS_AT_TOTAL = 8 // presupuesto de chispas §6.4: Total de La Forja = 8

export type Field = 'vendor' | 'unit' | 'parts' | 'labor' | 'supplies' | 'total'

/** Bits de campos aterrizados (estado de la WO en un entero). */
export const FIELD_BIT: Record<Field, number> = {
  vendor: 1,
  unit: 2,
  parts: 4,
  labor: 8,
  supplies: 16,
  total: 32,
}
export const ALL_FIELDS = 63

/** Chips de extracción (EXTRACT_CHIPS del Hero viejo, tiempos de §9.3). */
export const CHIP_AT = [2050, 2150, 2250] as const

export type Step =
  | { at: number; kind: 'start' }
  | { at: number; kind: 'sweep'; ms: number }
  | { at: number; kind: 'read'; line: number }
  | { at: number; kind: 'flare'; line: number }
  | { at: number; kind: 'strike'; field: Exclude<Field, 'parts'>; heat?: boolean; sparks?: number }
  | { at: number; kind: 'roll'; index: number; cents: number }
  | { at: number; kind: 'chip'; count: number }
  | { at: number; kind: 'done' }

export function buildTimeline(sample: Sample): Step[] {
  const n = sample.lines.length
  const steps: Step[] = [
    { at: 0, kind: 'start' },
    { at: 0, kind: 'sweep', ms: n * LINE_MS },
  ]
  // El bead sale cuando el haz pasa por la mitad de la línea y aterriza 200 ms después
  // en el núcleo, que flamea en ese instante.
  for (let i = 0; i < n; i++) {
    const read = i * LINE_MS + LINE_MS / 2
    steps.push({ at: read, kind: 'read', line: i })
    steps.push({ at: read + BEAD_MS, kind: 'flare', line: i })
  }
  steps.push({ at: 450, kind: 'strike', field: 'vendor', heat: true })
  steps.push({ at: 700, kind: 'strike', field: 'unit' })
  partsRunning(sample).forEach((cents, index) => {
    steps.push({ at: 900 + index * 150, kind: 'roll', index, cents })
  })
  steps.push({ at: 1500, kind: 'strike', field: 'labor' })
  steps.push({ at: 1800, kind: 'strike', field: 'supplies' })
  steps.push({ at: 2000, kind: 'strike', field: 'total', heat: true, sparks: SPARKS_AT_TOTAL })
  CHIP_AT.forEach((at, i) => steps.push({ at, kind: 'chip', count: i + 1 }))
  steps.push({ at: FORGE_MS, kind: 'done' })
  // sort estable: a igual `at`, conserva el orden de arriba.
  return steps.sort((a, b) => a.at - b.at)
}

/** Cronómetro: décimas truncadas ("3.0 s" hasta que el paso `done` escribe "3.1 s"). */
export function fmtSeconds(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100))
  return `${(tenths / 10).toFixed(1)} s`
}
