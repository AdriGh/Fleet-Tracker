// Registro de CTAs primarios en página (spec §7.3, §14.1): un solo IntersectionObserver
// (rootMargin '-64px 0px 0px 0px' = descuenta el nav). El Nav pinta su CTA ink mientras
// algún CTA primario de la página está en vista y rojo cuando es el único primario visible.
// Uso:
//   const ref = usePrimaryCtaRef<HTMLAnchorElement>(); <a ref={ref} …>   // StartFree variant="brand" ya lo hace
//   const anyVisible = useInPagePrimaryVisible()                          // solo el Nav
// El ref es un callback estable; se desregistra solo al desmontar (StrictMode-safe).
import { createContext, useContext, useEffect, useRef, useState, useCallback, type ReactNode } from 'react'

type Registry = { observe(el: Element): void; unobserve(el: Element): void }
type Store = { io: IntersectionObserver | null; seen: Map<Element, boolean>; sync: () => void }

const RegistryContext = createContext<Registry | null>(null)
const VisibleContext = createContext(false)

function ensureIO(s: Store): IntersectionObserver | null {
  if (s.io || typeof IntersectionObserver === 'undefined') return s.io
  s.io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (s.seen.has(e.target)) s.seen.set(e.target, e.isIntersecting)
      s.sync()
    },
    { rootMargin: '-64px 0px 0px 0px', threshold: 0 },
  )
  return s.io
}

export function PrimaryCtaProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false)
  const [store] = useState<Store>(() => ({ io: null, seen: new Map(), sync: () => {} }))
  store.sync = () => {
    let any = false
    for (const v of store.seen.values()) if (v) any = true
    setVisible(any)
  }

  const [registry] = useState<Registry>(() => ({
    observe(el) {
      store.seen.set(el, false)
      ensureIO(store)?.observe(el)
    },
    unobserve(el) {
      store.io?.unobserve(el)
      if (store.seen.delete(el)) store.sync()
    },
  }))

  // (Re)conecta el observer; en StrictMode el desmontaje simulado lo desconecta y esto lo repone.
  useEffect(() => {
    const io = ensureIO(store)
    if (io) for (const el of store.seen.keys()) io.observe(el)
    return () => {
      store.io?.disconnect()
      store.io = null
    }
  }, [store])

  return (
    <RegistryContext.Provider value={registry}>
      <VisibleContext.Provider value={visible}>{children}</VisibleContext.Provider>
    </RegistryContext.Provider>
  )
}

export function usePrimaryCtaRef<T extends Element>(): (el: T | null) => void {
  const registry = useContext(RegistryContext)
  const current = useRef<T | null>(null)
  return useCallback(
    (el: T | null) => {
      if (current.current === el) return
      if (current.current) registry?.unobserve(current.current)
      current.current = el
      if (el) registry?.observe(el)
    },
    [registry],
  )
}

/** true si algún CTA primario registrado está en vista (debajo del nav). */
export function useInPagePrimaryVisible(): boolean {
  return useContext(VisibleContext)
}
