// Carga asíncrona mínima (sin librería de cache: la app v0 pide poco).
import { useCallback, useEffect, useRef, useState } from 'react'

export function useAsync<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [tick, setTick] = useState(0)
  // Para refresh(): la función de este render, cuántas cargas arrancaron y
  // cuándo arrancó el refresco en vuelo (0 = ninguno).
  const latest = useRef(fn)
  const loads = useRef(0)
  const refreshing = useRef(0)
  useEffect(() => { latest.current = fn })

  useEffect(() => {
    loads.current += 1
    if (!fn) {
      setData(null)
      return
    }
    let alive = true
    setLoading(true)
    setError('')
    fn()
      .then((d) => { if (alive) setData(d) })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  /** Vuelve a pedir en silencio (para un refresco periódico): no toca
   *  `loading` y, si falla o si mientras tanto arrancó otra carga, queda
   *  todo como estaba. Si sale bien, cambia los datos (y limpia el error
   *  de una carga anterior). Nada parpadea en pantalla. De a uno: con un
   *  refresco todavía en vuelo no arranca otro, así la respuesta lenta de
   *  un refresco no pisa a la de uno más nuevo. Un refresco que no termina
   *  (en Android el pedido no tiene timeout) se abandona al minuto. */
  const refresh = useCallback(() => {
    const run = latest.current
    const now = Date.now()
    const age = now - refreshing.current
    if (!run || (refreshing.current && age >= 0 && age < 60_000)) return
    refreshing.current = now
    const mine = loads.current
    run()
      .then((d) => {
        // Otra carga, o un refresco más nuevo que reemplazó a este.
        if (loads.current !== mine || refreshing.current !== now) return
        setData(d)
        setError('')
      })
      .catch(() => { /* se vuelve a intentar en el próximo refresco */ })
      .finally(() => { if (refreshing.current === now) refreshing.current = 0 })
  }, [])
  return { data, error, loading, reload, refresh }
}
