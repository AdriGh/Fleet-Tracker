// Scroll en navegación SPA (spec §14.5, §7.3; QA PV-01, PV-02). Montar una vez dentro del router.
// - Atrás/Adelante (POP) y recarga: vuelve, al instante, a la posición guardada de ESA entrada
//   del historial. history.scrollRestoration = 'manual': el navegador ya no restaura por su
//   cuenta (con html { scroll-behavior: smooth } animaba desde arriba y este componente después
//   lo mandaba a 0). Posiciones por entrada en memoria y en sessionStorage ('rs-scroll', para
//   la recarga). En una ruta lazy en frío reintenta cada frame hasta que la página tiene ese alto.
// - Con hash: busca el ancla cada frame hasta que exista (en frío el chunk lazy puede tardar
//   segundos en una red lenta) y scrollea (scroll-margin-top global de 88 px deja el título
//   bajo el nav). Mismo path: suave; path nuevo o carga: instantáneo.
// - Cambio de ruta sin hash: arriba, instantáneo (misma ruta, p. ej. el logo en el Home: arriba suave).
// - Cambio SOLO de idioma (stripLang igual, p. ej. /pricing -> /es/pricing): no mueve el scroll.
// - Los reintentos paran a los 10 s, en la navegación siguiente o con cualquier input del
//   visitante (rueda, toque, puntero, tecla): ya tomó el control.
// Corre en layout effect: el scroll se aplica antes del primer paint de la ruta nueva.
// Uso: <ScrollManager />
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { stripLang } from './i18n'
import { useReducedEffects } from './effects'
import { readSession, writeSession } from '../lib/storage'

type Decision = {
  id: string
  pathname: string
  firstLoad: boolean
  samePath: boolean
  langOnly: boolean
  /** y guardada de esta entrada (Atrás/Adelante o recarga), si hay. */
  restore: number | null
}

const BUDGET_MS = 10_000
const STORE = 'rs-scroll'
const MAX_ENTRIES = 50
const INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

/** Entrada del historial. La de llegada (URL tipeada, primera visita, link externo) no tiene
 *  key en react-router ('default'): se distingue por su URL. */
function entryId(key: string, pathname: string, search: string): string {
  return key === 'default' ? `default ${pathname}${search}` : key
}

/** El documento se cargó recargando o con Atrás/Adelante (no con una navegación nueva). */
function landedByHistory(): boolean {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    return nav?.type === 'reload' || nav?.type === 'back_forward'
  } catch {
    return false
  }
}

function loadPositions(): Map<string, number> {
  try {
    const raw: unknown = JSON.parse(readSession(STORE) ?? '[]')
    if (Array.isArray(raw)) {
      return new Map(
        raw.filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1])),
      )
    }
  } catch {
    /* JSON roto: empezar de cero */
  }
  return new Map()
}

/** Corre `attempt` ya y después en cada frame hasta que devuelva true, pasen 10 s, el visitante
 *  haga algo o se llame al stop que devuelve. `onStop` corre una sola vez, al terminar. */
function retry(attempt: () => boolean, onStop?: () => void): () => void {
  const deadline = performance.now() + BUDGET_MS
  let raf = 0
  let live = true
  const stop = () => {
    if (!live) return
    live = false
    cancelAnimationFrame(raf)
    for (const t of INPUT) window.removeEventListener(t, stop, true)
    onStop?.()
  }
  if (attempt()) {
    stop()
    return stop
  }
  for (const t of INPUT) window.addEventListener(t, stop, { capture: true, passive: true })
  const tick = () => {
    if (!live) return
    if (attempt() || performance.now() > deadline) stop()
    else raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return stop
}

export function ScrollManager() {
  const { pathname, search, hash, key } = useLocation()
  const navType = useNavigationType()
  const reduced = useReducedEffects()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const last = useRef<Decision | null>(null)
  const saved = useRef<Map<string, number> | null>(null)
  const current = useRef<string | null>(null)
  const restoring = useRef(false)

  const id = entryId(key, pathname, search)
  const positions = () => {
    if (!saved.current) saved.current = loadPositions()
    return saved.current
  }

  // Una vez: el navegador deja de restaurar solo y cada scroll queda anotado en la entrada
  // actual (en memoria; a sessionStorage cuando la página se oculta o se va).
  useEffect(() => {
    try {
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    } catch {
      /* navegador viejo: queda el comportamiento nativo */
    }
    const onScroll = () => {
      const at = current.current
      if (at === null || restoring.current) return
      const map = positions()
      map.delete(at) // re-insertar = la más reciente al final
      map.set(at, Math.round(window.scrollY))
      if (map.size > MAX_ENTRIES) map.delete(map.keys().next().value as string)
    }
    const persist = () => writeSession(STORE, JSON.stringify([...positions()]))
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') persist()
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', persist)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', persist)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, []) // positions() solo lee refs

  useLayoutEffect(() => {
    // Antes que nada: el scroll que provoca este commit (clamp, salto) ya es de la entrada nueva.
    current.current = id
    // Una decisión por navegación (entrada): el doble efecto de StrictMode la reutiliza.
    let d = last.current
    if (!d || d.id !== id) {
      const before = d?.pathname ?? null
      const firstLoad = before === null
      const back = firstLoad ? landedByHistory() : navType === 'POP'
      // Entrada nueva (link, URL tipeada otra vez): una posición vieja con el mismo id no vale.
      if (!back) positions().delete(id)
      d = {
        id,
        pathname,
        firstLoad,
        samePath: before === pathname,
        langOnly: before !== null && before !== pathname && stripLang(before) === stripLang(pathname),
        restore: back ? (positions().get(id) ?? null) : null,
      }
      last.current = d
    }

    if (d.restore !== null) {
      // Atrás/Adelante o recarga: a la posición de esta entrada (también si tiene hash).
      const y = d.restore
      restoring.current = true
      return retry(
        () => {
          window.scrollTo({ top: y, left: 0, behavior: 'instant' })
          return document.documentElement.scrollHeight - window.innerHeight >= y - 1
        },
        () => {
          restoring.current = false
        },
      )
    }

    if (hash.length > 1) {
      if (d.langOnly) return // solo cambió el idioma: conservar la posición
      let target = hash.slice(1)
      try {
        target = decodeURIComponent(target)
      } catch {
        /* hash mal formado: usar crudo */
      }
      const smooth = d.samePath && !d.firstLoad && !reducedRef.current
      return retry(() => {
        const el = document.getElementById(target)
        if (!el) return false
        el.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', block: 'start' })
        return true
      })
    }

    if (d.firstLoad || d.langOnly) return
    // Ruta nueva: arriba al instante. Misma ruta (p. ej. click en el logo estando en el
    // Home): arriba también, suave salvo efectos reducidos.
    const smoothTop = d.samePath && !reducedRef.current
    window.scrollTo({ top: 0, left: 0, behavior: smoothTop ? 'smooth' : 'instant' })
  }, [id, pathname, hash, navType]) // una corrida por entrada del historial

  return null
}

export default ScrollManager
