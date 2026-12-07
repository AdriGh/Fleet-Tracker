// Capa y botón del video de fondo del hero (spec §9.1.1). Chunk aparte: HeroBackdrop lo importa
// recién la primera vez que el video se puede montar (después de window load + idle y sin
// bloqueos), así el JS inicial de `/` no lo lleva y quien no lo ve (celular, efectos reducidos,
// 3g, Save-Data) no lo baja.
//
// Reproducción: preload="none" y sin póster hasta que se activa (hero en vista y pestaña visible).
// 3 vueltas y queda quieto en el último cuadro, que es igual al primero (WCAG 2.2.2, spec §6.3):
// sin atributo loop, cada vuelta se encadena en `ended`. Se pausa fuera de vista y con la pestaña
// oculta. Un botón chico de pausa/reproducción existe mientras exista el video.
// Entrada: fade de opacidad cuando el primer cuadro está listo (solo opacity, spec §6.3). El fade es
// parte del contrato del LCP: montado visible, el póster pasa a ser el LCP (spec §9.1.1).
// Estado que sobrevive a un remontaje (lo guarda HeroBackdrop en `playback`): la intención
// (reproducir / pausado / terminado), las vueltas hechas, si el clip ya se pidió y si falló.
// Al desmontarse corta la descarga (releaseVideo).
//
// Composición y contraste (medidos con los cuadros reales del clip, ver spec §9.1.1):
//   - el video vive en una caja anclada a la derecha que empieza donde termina la columna del lead
//     (nunca antes del final del eyebrow) y entra con un fundido de 160 px; abajo se desvanece en los
//     últimos 132 px, que terminan 60 px dentro de la fila del lead y los CTAs;
//   - encima, un velo de --color-bg (opacidad VEIL) en toda la zona;
//   - el clip va espejado (scaleX(−1)) para que el tráiler más cercano quede a la derecha, detrás del
//     aire libre del titular, y la fila se pierda hacia el texto.
//   Máscaras y velo fallan del lado seguro: sin soporte de mask-image el video queda recortado sin
//   fundido, y el velo (un color sólido con opacity) siempre está.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useCopy } from '../components/i18n'
import { PauseGlyph, PlayGlyph } from './glyphs'
import { HERO_VIDEO, releaseVideo } from './media'

const EN = { pause: 'Pause background video', play: 'Play background video' }
const ES: typeof EN = { pause: 'Pausar el video de fondo', play: 'Reproducir el video de fondo' }

// --- Geometría (CSS puro: sigue al layout sin medir nada en JS) -----------------------------------
// Shell del sitio: max 1200 px con px-6 (el video solo existe desde 768 px, siempre sm+).
const SHELL = 'min(100%, 1200px)'
const EDGE = `calc((100% - ${SHELL}) / 2 + 24px)` // borde izquierdo del contenido del shell
// Fin de la columna del lead (col 1–7 de 12, gap 24): EDGE + 7/12 del contenido − 10 px.
const LEAD_END = `calc(${EDGE} + (${SHELL} - 48px) * 7 / 12 - 10px)`
/** Largo del fundido de entrada de la caja (izquierda) y de salida (abajo). */
const FADE_X = 160
const FADE_Y = 132
/** Cuánto baja la zona del video por debajo del titular: mt-6 (24) + 60 px dentro de la fila del lead. */
const TAIL = 84
// La caja arranca 40 px antes del fin del lead (el fundido pasa detrás de su última palabra con peso
// casi nulo) y nunca antes de 440 px desde el borde del shell (fin del eyebrow más largo, ES).
const BOX_LEFT = `max(calc(${LEAD_END} - 40px), calc(${EDGE} + 440px))`
const MASK_X = `linear-gradient(to right, transparent, black ${FADE_X}px)`
const MASK_Y = `linear-gradient(to bottom, black calc(100% - ${FADE_Y}px), transparent)`
/** Opacidad del velo de --color-bg sobre el video. */
const VEIL = 0.5
/** Encuadre del clip dentro de la caja (object-position). */
const FRAME = '50% 100%'

function mask(image: string) {
  return { WebkitMaskImage: image, maskImage: image }
}

/** 'playing' = la intención (corre cuando está en vista y la pestaña visible); 'paused' = lo pausó
 *  el visitante (o el navegador no dejó reproducir); 'done' = 3 vueltas hechas. */
export type HeroStatus = 'playing' | 'paused' | 'done'

/** Estado del video en esta vista del Home: lo crea HeroBackdrop y sobrevive a un remontaje de
 *  HeroVideo (un bloqueo que va y vuelve: ventana angosta, toggle de efectos). Se muta en el lugar. */
export type HeroPlayback = {
  status: HeroStatus
  /** Vueltas completas desde el último "reproducir". */
  laps: number
  /** El clip ya se pidió (la capa se activó): desde ahí la conexión y Save-Data no desmontan. */
  requested: boolean
  /** Ninguna fuente sirvió: no se vuelve a intentar en esta vista. */
  failed: boolean
}

export type HeroVideoProps = {
  playback: HeroPlayback
  /** El visitante pausó (true) o volvió a reproducir (false) con el botón: HeroBackdrop lo recuerda. */
  onUserPause(paused: boolean): void
}

export default function HeroVideo({ playback, onUserPause }: HeroVideoProps) {
  const t = useCopy({ en: EN, es: ES })
  const layer = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const inView = useRef(false)
  const [status, setStatusState] = useState<HeroStatus>(playback.status)
  const [active, setActive] = useState(false) // preload="auto" + póster
  const [shown, setShown] = useState(false) // primer cuadro listo: entra con fade
  const [failed, setFailed] = useState(playback.failed)

  const setStatus = useCallback(
    (s: HeroStatus) => {
      playback.status = s
      setStatusState(s)
    },
    [playback],
  )

  const fail = useCallback(() => {
    playback.failed = true
    setFailed(true)
  }, [playback])

  const tryPlay = useCallback(() => {
    const v = video.current
    if (!v || playback.status !== 'playing' || !inView.current || document.visibilityState === 'hidden') return
    v.play().catch((err: unknown) => {
      // AbortError = un pause() (fuera de vista, pestaña oculta) cortó el play(): no es un fallo.
      // NotAllowedError = el navegador no deja: queda el cuadro quieto y el botón ofrece reproducir.
      if (err instanceof DOMException && err.name === 'NotAllowedError') setStatus('paused')
    })
  }, [playback, setStatus])

  useEffect(() => {
    const el = layer.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const activate = () => {
      playback.requested = true
      setActive(true)
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        inView.current = entry.isIntersecting
        if (!entry.isIntersecting) {
          video.current?.pause()
          return
        }
        if (document.visibilityState === 'hidden') return
        activate()
        tryPlay() // con preload="none", play() también dispara la carga
      },
      { threshold: 0 },
    )
    io.observe(el)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        video.current?.pause()
        return
      }
      if (inView.current) activate()
      tryPlay()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [playback, tryPlay])

  // Al desmontar (o al fallar) corta la descarga: React saca el <video> del DOM pero el navegador
  // seguiría bajando el clip hasta el GC.
  useEffect(() => {
    const v = video.current
    return () => {
      if (v) releaseVideo(v)
    }
  }, [failed])

  const onEnded = () => {
    const v = video.current
    if (!v) return
    playback.laps += 1
    if (playback.laps < HERO_VIDEO.plays) {
      v.currentTime = 0
      tryPlay()
    } else {
      setStatus('done') // queda quieto en el último cuadro (= el primero)
    }
  }

  const toggle = () => {
    const v = video.current
    if (!v) return
    if (playback.status === 'playing') {
      setStatus('paused')
      onUserPause(true)
      v.pause()
      return
    }
    if (playback.status === 'done') {
      playback.laps = 0
      v.currentTime = 0
    }
    setStatus('playing')
    onUserPause(false)
    tryPlay()
  }

  if (failed) return null
  const playing = status === 'playing'

  return (
    <>
      <div
        ref={layer}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden"
        style={{
          bottom: -TAIL,
          opacity: shown ? 1 : 0,
          transition: `opacity ${HERO_VIDEO.fadeMs}ms var(--ease-out-soft)`,
        }}
      >
        <div className="absolute inset-y-0 right-0" style={{ left: BOX_LEFT, ...mask(MASK_X) }}>
          <div className="absolute inset-0" style={mask(MASK_Y)}>
            <video
              ref={video}
              muted
              playsInline
              disablePictureInPicture
              disableRemotePlayback
              tabIndex={-1}
              preload={active ? 'auto' : 'none'}
              poster={active ? HERO_VIDEO.poster : undefined}
              onLoadedData={() => setShown(true)}
              onEnded={onEnded}
              // Solo los errores del propio <video> (decodificación, red después de elegir fuente):
              // React también trae acá el `error` de cada <source>, y el del WebM en un navegador
              // sin VP9 es justamente el paso al MP4, no un fallo.
              onError={(e) => {
                if (e.target === e.currentTarget) fail()
              }}
              className="h-full w-full object-cover"
              style={{ objectPosition: FRAME, transform: 'scaleX(-1)' }}
            >
              <source src={HERO_VIDEO.webm} type={HERO_VIDEO.webmType} />
              {/* Si ninguna fuente sirve, el error llega a la última <source>: sin video, sin botón. */}
              <source src={HERO_VIDEO.mp4} type="video/mp4" onError={fail} />
            </video>
          </div>
        </div>
        {/* Velo: --color-bg encima del video (fija el contraste de todo el texto que va arriba). */}
        <div className="absolute inset-0 bg-bg" style={{ opacity: VEIL }} />
      </div>

      {/* Pausa/reproducción: chico, a la derecha a la altura del eyebrow (primer foco del hero).
          Área de toque de 44 px (after:) sobre un círculo de 36. */}
      {shown && (
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? t.pause : t.play}
          className="absolute top-11 inline-flex size-9 items-center justify-center rounded-full border border-line-strong bg-surface/85 text-ink-2 shadow-plate backdrop-blur-sm transition-colors duration-150 after:absolute after:-inset-1 after:content-[''] hover:bg-surface hover:text-ink"
          style={{ right: `max(24px, calc((100% - 1200px) / 2 + 24px))` }}
        >
          {playing ? <PauseGlyph size={14} /> : <PlayGlyph size={14} />}
        </button>
      )}
    </>
  )
}
