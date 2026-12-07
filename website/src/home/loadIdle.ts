// "Después de la carga": true recién después de window load + un idle (requestIdleCallback, con
// tope). Para lo que no tiene que competir con la carga ni con el LCP (spec §9.1.1, §9.2b, §16.1):
// el video de fondo del hero y lo que pide el demo antes del click (póster y transcripción).
// Uso:
//   const ready = useLoadIdle()
//   if (ready) …   // montar / pedir

import { useEffect, useState } from 'react'

/** Tope del idle que sigue a window load: si el hilo nunca queda libre, a los 2 s sigue igual. */
export const LOAD_IDLE_TIMEOUT_MS = 2000
/** Sin requestIdleCallback (Safari): un respiro corto después de load. */
const NO_IDLE_FALLBACK_MS = 200

export function useLoadIdle(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    let idle: number | undefined
    let timer: number | undefined
    const done = () => {
      if (!cancelled) setReady(true)
    }
    const afterLoad = () => {
      if (cancelled) return
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(done, { timeout: LOAD_IDLE_TIMEOUT_MS })
      } else {
        timer = window.setTimeout(done, NO_IDLE_FALLBACK_MS)
      }
    }
    if (document.readyState === 'complete') afterLoad()
    else window.addEventListener('load', afterLoad, { once: true })
    return () => {
      cancelled = true
      window.removeEventListener('load', afterLoad)
      if (idle !== undefined) window.cancelIdleCallback?.(idle)
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [])
  return ready
}
