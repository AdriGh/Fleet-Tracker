// Tokens de movimiento en JS (espejo de --dur-* y --ease-* de styles.css; spec §6.1).
// Uso:
//   import { DUR, EASE, coolingEase } from '../lib/motion'
//   <m.div transition={{ duration: DUR.reveal, ease: EASE.reveal }} />
//   animate(heat, 0, { duration: DUR.cool, ease: coolingEase })   // enfriamiento de Newton
//   setTimeout(fn, ms(DUR.strike))                                // segundos -> ms
// Duraciones en SEGUNDOS (como motion). forge = 3.1 s = el claim real (~3 s) en tiempo real.
// Sin imports y TS "borrable": importable desde node:test con extensión .ts.

export const DUR = {
  strike: 0.12,
  fast: 0.15,
  mid: 0.22,
  slow: 0.34,
  quench: 0.36,
  reveal: 0.6,
  cool: 0.9,
  forge: 3.1,
} as const

export const EASE = {
  strike: [0.2, 0, 0, 1],
  reveal: [0.16, 1, 0.3, 1],
  outSoft: [0.2, 0.7, 0.2, 1],
  spring: [0.34, 1.56, 0.64, 1],
} as const

const K = 1 - Math.exp(-3)

/** Enfriamiento de Newton normalizado: heat(t) = e^(−t/τ) con τ = duración/3
 *  (cool 900 ms → τ .30 s; quench 360 ms → τ .12 s). Progreso 0..1 → 0..1. */
export function coolingEase(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t
  return (1 - Math.exp(-3 * x)) / K
}

/** Segundos → milisegundos (para setTimeout / CSS). */
export function ms(seconds: number): number {
  return Math.round(seconds * 1000)
}

/** 'cubic-bezier(a, b, c, d)' para estilos inline o WAAPI. */
export function cssEase(e: readonly [number, number, number, number]): string {
  return `cubic-bezier(${e.join(', ')})`
}
