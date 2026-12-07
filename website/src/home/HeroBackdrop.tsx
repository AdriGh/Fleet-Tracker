// Fondo en video del hero (spec §9.1.1). Decorativo: un clip corto y mudo (tráilers refrigerados en un
// andén) detrás del titular, que se ve sobre todo a la derecha y se desvanece antes del instrumento
// (El Puente queda sobre su grilla limpia). El H1 sigue siendo el LCP y nunca hace fade.
//
// Este archivo es solo la puerta (va en el JS inicial, pesa poco); la capa, el <video> y el botón
// están en HeroVideo.tsx, un chunk que se pide recién la primera vez que el video se puede montar.
// Cuándo existe el <video> (la decisión es pura: lib/heroVideo.ts):
//   - recién después de window load + idle (useLoadIdle);
//   - nunca con efectos reducidos (SO o toggle del footer), Save-Data, conexión que no es 4g ni en
//     viewports de menos de 768 px; con la pestaña oculta espera a que vuelva a estar visible.
//   Si después aparece un motivo (p. ej. el visitante activa "Reducidos" o angosta la ventana), se
//   desmonta. Una vez pedido el clip, la conexión y Save-Data ya no lo desmontan.
// Lo que eligió el visitante sobrevive: la pausa queda en sessionStorage ('rs-hero-video' =
// 'paused': navegar por el sitio y volver, o recargar, no lo hace arrancar solo) y, dentro de esta
// vista, el estado vive en `playback` (un remontaje no reinicia las 3 vueltas ni despausa).
import { useEffect, useState, type ComponentType } from 'react'
import { useReducedEffects } from '../components/effects'
import { HERO_VIDEO_MIN_WIDTH, heroVideoBlocker, type HeroVideoEnv } from '../lib/heroVideo'
import { readSession, writeSession, type SessionKey } from '../lib/storage'
import type { HeroPlayback, HeroVideoProps } from './HeroVideo'
import { useLoadIdle } from './loadIdle'

/** sessionStorage: 'paused' mientras el visitante tenga el fondo pausado (solo esta pestaña). */
const PAUSE_KEY: SessionKey = 'rs-hero-video'

function rememberPause(paused: boolean) {
  writeSession(PAUSE_KEY, paused ? 'paused' : null)
}

// --- Entorno ---------------------------------------------------------------------------------------
type Connection = EventTarget & { saveData?: boolean; effectiveType?: string }

function connection(): Connection | undefined {
  return (navigator as Navigator & { connection?: Connection }).connection
}

function query(q: string): MediaQueryList | null {
  try {
    return typeof window.matchMedia === 'function' ? window.matchMedia(q) : null
  } catch {
    return null
  }
}

function readEnv(reducedEffects: boolean): HeroVideoEnv {
  const c = connection()
  return {
    reducedEffects,
    saveData: c?.saveData === true || query('(prefers-reduced-data: reduce)')?.matches === true,
    effectiveType: c?.effectiveType,
    viewportWidth: window.innerWidth,
    hidden: document.visibilityState === 'hidden',
  }
}

/** Cambia cada vez que cambia algo del entorno que decide (pestaña, ancho, conexión, ahorro de datos). */
function useEnvVersion(): number {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    const lists = [query(`(min-width: ${HERO_VIDEO_MIN_WIDTH}px)`), query('(prefers-reduced-data: reduce)')]
    const c = connection()
    document.addEventListener('visibilitychange', bump)
    for (const l of lists) l?.addEventListener?.('change', bump)
    c?.addEventListener?.('change', bump)
    return () => {
      document.removeEventListener('visibilitychange', bump)
      for (const l of lists) l?.removeEventListener?.('change', bump)
      c?.removeEventListener?.('change', bump)
    }
  }, [])
  return version
}

export default function HeroBackdrop() {
  const reduced = useReducedEffects()
  const loaded = useLoadIdle()
  const envVersion = useEnvVersion()
  const [mounted, setMounted] = useState(false)
  const [Video, setVideo] = useState<ComponentType<HeroVideoProps> | null>(null)
  const [playback] = useState<HeroPlayback>(() => ({
    status: readSession(PAUSE_KEY) === 'paused' ? 'paused' : 'playing',
    laps: 0,
    requested: false,
    failed: false,
  }))

  useEffect(() => {
    if (!loaded) return
    const blocker = heroVideoBlocker(readEnv(reduced), { requested: playback.requested })
    if (blocker === null) setMounted(true)
    // Pestaña oculta: si el video ya existe, HeroVideo lo pausa; si no, se espera a que vuelva.
    else if (blocker !== 'hidden') setMounted(false)
  }, [loaded, reduced, envVersion, playback])

  // El chunk del video se pide la primera vez que se puede montar. Si no llega (offline, un deploy
  // nuevo), no hay fondo: es decorativo (main.tsx igual puede recargar por el chunk viejo).
  useEffect(() => {
    if (!mounted || Video) return
    import('./HeroVideo').then(
      (mod) => setVideo(() => mod.default),
      () => {},
    )
  }, [mounted, Video])

  return mounted && Video ? <Video playback={playback} onUserPause={rememberPause} /> : null
}
