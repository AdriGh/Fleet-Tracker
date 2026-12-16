// Carga asíncrona mínima (sin librería de cache: la app v0 pide poco).
import { useCallback, useEffect, useState } from 'react'

export function useAsync<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!fn) {
      setData(null)
      setLoading(false)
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

  // `loading` se prende en el mismo render que pide la recarga, no un cuadro
  // después con el efecto: "tirar para actualizar" lo necesita ya.
  const reload = useCallback(() => {
    setLoading(true)
    setTick((t) => t + 1)
  }, [])
  return { data, error, loading, reload }
}
