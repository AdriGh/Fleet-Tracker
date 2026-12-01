// Lógica pura de la calculadora de /pricing (spec §12.1.3). El PRECIO sale solo de
// lib/pricing; acá viven el rango del control y los umbrales de la nota.
// Sin React ni DOM: importable desde node:test (por eso el import lleva `.ts`).
// Uso:
//   const n = clampAssets(raw)          // 10..500 en pasos de 5
//   pageStep(100, 1)                     // 150 (PageUp; ←→ = ±5 los hace el range nativo)
//   quote(100)                           // { fleet: 300, market: 500, savings: 200 }
//   tier(15) / tier(20) / tier(300)      // 'minimum' | 'standard' | 'volume'
//   thumbAt(f)                           // 'calc(11px + (100% - 22px) * f)' — centro del thumb
import { ENTERPRISE_FROM, MIN_ASSETS_FOR_PER_ASSET, fleetPrice, marketPrice, savings } from '../lib/pricing.ts'

/** Rango del control, en unidades. ←→ nativo = ±step; PageUp/PageDown (propio) = ±page. */
export const RANGE = { min: 10, max: 500, step: 5, page: 50, initial: 100 } as const

/** Thumb de `.rs-range` (styles.css): 22 px => su centro recorre de 11 px a (100% − 11 px). */
export const THUMB_PX = 22

export type Tier = 'minimum' | 'standard' | 'volume'
export type Quote = { fleet: number; market: number; savings: number }

/** Cualquier número -> valor válido del control (10..500, múltiplo de 5 desde 10). */
export function clampAssets(n: number): number {
  if (!Number.isFinite(n)) return RANGE.initial
  const snapped = RANGE.min + Math.round((n - RANGE.min) / RANGE.step) * RANGE.step
  return Math.min(RANGE.max, Math.max(RANGE.min, snapped))
}

/** PageUp (+1) / PageDown (−1): ±50 unidades, con tope en los extremos. */
export function pageStep(n: number, dir: 1 | -1): number {
  return clampAssets(n + dir * RANGE.page)
}

/** Fracción 0..1 del recorrido (para el relleno del track y la regla). */
export function fraction(n: number): number {
  return (clampAssets(n) - RANGE.min) / (RANGE.max - RANGE.min)
}

/** Posición CSS del centro del thumb para una fracción 0..1 (relleno y marcas de la regla). */
export function thumbAt(f: number): string {
  const x = Math.min(1, Math.max(0, f))
  return `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${Number(x.toFixed(5))})`
}

/** Qué nota va bajo el total: mínimo de $49, precio por unidad, o volumen (300+). */
export function tier(n: number): Tier {
  if (n < MIN_ASSETS_FOR_PER_ASSET) return 'minimum'
  if (n >= ENTERPRISE_FROM) return 'volume'
  return 'standard'
}

/** Totales mensuales, siempre desde lib/pricing. */
export function quote(n: number): Quote {
  return { fleet: fleetPrice(n), market: marketPrice(n), savings: savings(n) }
}
