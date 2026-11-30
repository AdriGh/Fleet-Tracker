// Capacidades del puntero, reactivas (un mouse que se conecta a una tablet cambia el valor).
// fine      = puntero primario preciso (lib/platform.finePointer): habilita el arrastre.
// anyCoarse = además hay pantalla táctil: entonces NO se pone touch-action:none en la
//             factura, para que un dedo nunca quede atrapado (nada captura el scroll).
import { useSyncExternalStore } from 'react'
import { finePointer } from '../../lib/platform'

const QUERIES = ['(pointer: fine)', '(any-pointer: coarse)']

function subscribe(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mqs = QUERIES.map((q) => window.matchMedia(q))
  mqs.forEach((mq) => mq.addEventListener('change', cb))
  return () => mqs.forEach((mq) => mq.removeEventListener('change', cb))
}

function snapshot(): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 0
  let coarse = false
  try {
    coarse = window.matchMedia(QUERIES[1]).matches
  } catch {
    coarse = false
  }
  return (finePointer() ? 1 : 0) | (coarse ? 2 : 0)
}

export function usePointerCaps(): { fine: boolean; anyCoarse: boolean } {
  const v = useSyncExternalStore(subscribe, snapshot, () => 0)
  return { fine: (v & 1) !== 0, anyCoarse: (v & 2) !== 0 }
}
