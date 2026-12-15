import { useCallback, useState, useSyncExternalStore } from 'react'

/**
 * ¿El elemento mide menos de `px` de ancho? Con ResizeObserver, para paneles
 * cuyo ancho no sigue al viewport: con el sidebar abierto, entre 761 y ~1000 px
 * el Shop floor mide menos que sus columnas fijas. Devuelve el callback ref del
 * elemento y el resultado (false hasta que el elemento existe).
 */
export function useNarrowerThan(px: number): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const subscribe = useCallback((onChange: () => void) => {
    if (!el || typeof ResizeObserver === 'undefined') return () => {}
    const ro = new ResizeObserver(onChange)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  const narrow = useSyncExternalStore(
    subscribe,
    () => (el ? el.getBoundingClientRect().width < px : false),
    () => false,
  )
  return [setEl, narrow]
}
