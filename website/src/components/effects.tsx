// Efectos reducidos (spec §6.5): prefers-reduced-motion del SO **o** el toggle del
// footer (persistido en 'rs-effects'). Pone html[data-effects="reduced"|"full"] (el CSS
// mata transiciones/animaciones) y envuelve todo en <MotionConfig reducedMotion>.
// Uso:
//   const reduced = useReducedEffects()          // true => renderizar el estado final, sin autoplay/chispas/roll
//   const { mode, system, setMode } = useEffectsSetting()   // footer
// Regla: NUNCA usar useReducedMotion de motion fuera de este archivo.
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { MotionConfig } from 'motion/react'
import { readPref, writePref } from '../lib/storage'

type Mode = 'full' | 'reduced'
type EffectsValue = { reduced: boolean; mode: Mode; system: boolean; setMode(m: Mode): void }

const QUERY = '(prefers-reduced-motion: reduce)'
const KEY = 'rs-effects'

function subscribeSystem(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
function getSystem(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(QUERY).matches
    : false
}
function readMode(): Mode {
  return readPref(KEY) === 'reduced' ? 'reduced' : 'full'
}

const EffectsContext = createContext<EffectsValue>({
  reduced: false,
  mode: 'full',
  system: false,
  setMode: () => {},
})

export function EffectsProvider({ children }: { children: ReactNode }) {
  const system = useSyncExternalStore(subscribeSystem, getSystem, () => false)
  const [mode, setModeState] = useState<Mode>(readMode)
  const reduced = system || mode === 'reduced'

  // En una transición (QA PF-04, INP ≤ 150 ms): re-renderizar todo el sitio y el restyle de
  // html[data-effects] no bloquean el próximo paint del click; el footer muestra la opción
  // elegida al instante con su valor local.
  const setMode = useCallback((m: Mode) => {
    writePref(KEY, m)
    startTransition(() => setModeState(m))
  }, [])

  // Otra pestaña cambió el toggle: seguirla.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null) setModeState(readMode())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.dataset.effects = reduced ? 'reduced' : 'full'
  }, [reduced])

  const value = useMemo(() => ({ reduced, mode, system, setMode }), [reduced, mode, system, setMode])
  return (
    <EffectsContext.Provider value={value}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
    </EffectsContext.Provider>
  )
}

/** SO || toggle. */
export function useReducedEffects(): boolean {
  return useContext(EffectsContext).reduced
}

/** mode = lo elegido en el toggle; system = el SO pide movimiento reducido. */
export function useEffectsSetting(): { mode: Mode; system: boolean; setMode(m: Mode): void } {
  const { mode, system, setMode } = useContext(EffectsContext)
  return { mode, system, setMode }
}
