// Demo del Home (spec §9.2b): el recorrido del producto en ~1 minuto, un video por idioma, justo
// después de la prueba (InstrumentBand). Rutas y formatos en home/media.ts; capítulos en lib/chapters.ts.
//
// - Antes del click no se pide ningún video ni VTT; antes de window load + idle, nada del demo. Después
//   se ve el póster del idioma (img lazy, WebP con respaldo JPEG) con un botón "Play the tour (1 min)",
//   el rojo de la sección (en el celular, un círculo con ▶ y el texto solo para lectores de pantalla).
//   El click monta <video controls playsInline muted preload="metadata"> con WebM y MP4 y lo reproduce
//   en el mismo gesto (flushSync), así el navegador lo deja arrancar; el foco pasa al reproductor.
// - El reproductor reserva su alto (aspect-video): pasar del póster al video no mueve nada (CLS). Se
//   registra como CTA primario (póster y video): mientras se ve, el Nav pasa a ink (presupuesto de rojo).
// - Capítulos (del JSON de transcripción del idioma, pedido después de load + idle y cuando la sección
//   se acerca): botones con el tiempo en mono que saltan y reproducen (se anuncia en una región polite),
//   marcan el capítulo actual y son, con la transcripción del <details>, la alternativa en texto del
//   video (no tiene audio). Si el JSON no está, el <details> muestra un resumen fijo del recorrido.
//   <track kind="chapters"> lleva el VTT del idioma.
// - Cambiar de idioma cambia todo (póster, fuentes, VTT, capítulos y texto). Si el video ya estaba
//   montado, el del otro idioma sigue en el mismo segundo y, si corría, sigue corriendo. El video que
//   sale del DOM corta su descarga (releaseVideo).
// - Efectos reducidos: nada arranca solo (tampoco al cambiar de idioma: queda en pausa en ese
//   segundo); un click del visitante reproduce igual.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { useAnnouncer } from '../components/LiveRegion'
import { useReducedEffects } from '../components/effects'
import { useCopy, useLang } from '../components/i18n'
import { usePrimaryCtaRef } from '../components/primaryCta'
import { chapterAt, fmtTimestamp, isoDuration, parseTranscript, type Chapter } from '../lib/chapters'
import { eyebrow, section, shell } from '../ui'
import { PlayGlyph, PlusGlyph } from './glyphs'
import { useLoadIdle } from './loadIdle'
import { DEMO_VIDEO, WEBM_TYPE, demoMedia, releaseVideo } from './media'

const EN = {
  eyebrow: 'Product tour · 1 minute',
  // Título en dos tramos alrededor de la hora (que nunca se parte).
  titleBefore: 'From a ',
  titleAfter: ' fault to a closed work order.',
  lead: 'The reefer alarms, the work order opens itself, your shop closes it. One minute, start to finish.',
  play: 'Play the tour (1 min)',
  chapters: 'Chapters',
  /** Prefijo solo para lectores de pantalla: el nombre del botón dice la acción. */
  jumpTo: 'Jump to',
  /** Anuncio (región polite) cuando un capítulo empieza a reproducirse. */
  playingFrom: (time: string, title: string) => `Playing from ${time}: ${title}`,
  transcript: 'Read what happens',
  /** Alternativa en texto si falta la transcripción (WCAG 1.2.1). Lo que muestra el video final
   *  (storyboard §5), con las reglas de verdad de §3: si el guion final cambia, esto cambia con él.
   *  El número de la orden sale en el grep de hex de spec §18: falso positivo (no es un color). */
  summary:
    'At 2:14 a.m., the reefer on Trailer 4127 crosses its alarm line (+8 °F off setpoint). Within one alert cycle (≤ 60 s), work order #1042 opens itself on the shop board. At dawn, the shop takes it: a technician is assigned, the invoice is read in about 3 seconds and the work order is completed. The trailer is back on the road, on the record.',
  caption: 'Demo data · time compressed · no sound',
}
const ES: typeof EN = {
  eyebrow: 'Recorrido del producto · 1 minuto',
  // "las 2:14" y "a la orden" van con espacios duros (U+00A0): la línea nunca termina en "las",
  // "a" ni "la" (con balance, a 1440 px cortaba "…2:14 a.m. a / la orden cerrada."); el corte
  // queda en "…2:14 a.m. / a la orden cerrada." de 390 a 1920 px.
  titleBefore: 'De la falla de las ',
  titleAfter: ' a la orden cerrada.',
  lead: 'El reefer da la alarma, la orden de trabajo se abre sola y tu taller la cierra. Un minuto, de principio a fin.',
  play: 'Ver el recorrido (1 min)',
  chapters: 'Capítulos',
  jumpTo: 'Ir a',
  playingFrom: (time: string, title: string) => `Reproduciendo desde ${time}: ${title}`,
  transcript: 'Leer lo que pasa',
  summary:
    'A las 2:14 a.m., el reefer del tráiler 4127 pasa su línea de alarma (+8 °F sobre el setpoint). Dentro de un ciclo de alertas (≤ 60 s), la orden de trabajo #1042 se abre sola en el tablero del taller. Al amanecer, el taller la toma: se asigna a un técnico, la factura se lee en unos 3 segundos y la orden queda completada. El tráiler vuelve a la ruta, con todo registrado.',
  caption: 'Datos de demo · tiempo comprimido · sin sonido',
}

const TITLE_ID = 'demo-title'
const CHAPTERS_ID = 'demo-chapters-title'
const CAPTION_ID = 'demo-caption'

/** Fila de capítulo: la misma caja para el botón y para las filas fantasma que reservan el alto. */
const ROW = 'relative flex w-full items-baseline gap-3 rounded-card border px-4 py-3 text-left'

// --- Transcripción (capítulos) ---------------------------------------------------------------------
/** Una promesa por URL (cambiar de idioma y volver no repite el pedido). Un fallo no queda guardado. */
const transcripts = new Map<string, Promise<Chapter[]>>()

function loadTranscript(url: string): Promise<Chapter[]> {
  let p = transcripts.get(url)
  if (!p) {
    p = fetch(url)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(parseTranscript)
    p.catch(() => transcripts.delete(url))
    transcripts.set(url, p)
  }
  return p
}

/** true desde que el elemento queda a menos de 600 px del viewport (una vez). */
function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (near || !el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), {
      rootMargin: '600px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, near])
  return near
}

/** Capítulos del idioma: null mientras cargan; [] si el JSON falta o no sirve. */
function useChapters(url: string, enabled: boolean): Chapter[] | null {
  const [loaded, setLoaded] = useState<{ url: string; chapters: Chapter[] } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    loadTranscript(url).then(
      (chapters) => live && setLoaded({ url, chapters }),
      () => live && setLoaded({ url, chapters: [] }),
    )
    return () => {
      live = false
    }
  }, [url, enabled])
  return loaded && loaded.url === url ? loaded.chapters : null
}

// --- Piezas ------------------------------------------------------------------------------------------
/** Texto con separadores " · " que solo corta después de un "·" (como el eyebrow del hero). */
function Segments({ text }: { text: string }) {
  const parts = text.split(' · ')
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <span className="whitespace-nowrap">{i < parts.length - 1 ? `${part} ·` : part}</span>
        </span>
      ))}
    </>
  )
}

// --- Sección -----------------------------------------------------------------------------------------
export default function DemoReel() {
  const t = useCopy({ en: EN, es: ES })
  const lang = useLang()
  const reduced = useReducedEffects()
  const media = demoMedia(lang)
  const { announce, region } = useAnnouncer()

  const sectionRef = useRef<HTMLElement>(null)
  const near = useNear(sectionRef)
  const afterLoad = useLoadIdle()
  const chapters = useChapters(media.transcript, near && afterLoad)
  const list = chapters ?? []

  const video = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(false)
  const [active, setActive] = useState(-1)
  /** Dónde va el video: el del otro idioma sigue desde ahí. */
  const resume = useRef({ time: 0, playing: false })
  const registerCta = usePrimaryCtaRef<HTMLDivElement>()

  // El <video> que sale del DOM (cambio de idioma, otra página) corta su descarga.
  useEffect(() => {
    const v = video.current
    if (!v) return
    return () => releaseVideo(v)
  }, [started, media.webm])

  // La lista puede llegar después del video (cambio de idioma en pausa, red lenta): sin timeupdate
  // que lo haga, el capítulo marcado se recalcula acá con la posición actual.
  useEffect(() => {
    if (!started || !chapters) return
    const v = video.current
    const at = v && v.readyState >= 1 ? v.currentTime : resume.current.time
    setActive(chapterAt(chapters, at))
  }, [chapters, started])

  /** Monta el video si hace falta (en el mismo gesto) y lo reproduce, opcionalmente desde `at`. */
  const start = (at?: number): Promise<void> | undefined => {
    if (!started) flushSync(() => setStarted(true))
    const v = video.current
    if (!v) return
    // Antes de los metadatos, currentTime fija la posición inicial (la aplica el navegador al cargar).
    if (at !== undefined) v.currentTime = at
    return v.play()
  }

  const onPoster = () => {
    start()?.catch(() => {}) // bloqueado (raro después de un click): quedan los controles nativos
    video.current?.focus({ preventScroll: true }) // el botón desaparece: el foco pasa al reproductor
  }

  const onChapter = (c: Chapter, i: number) => {
    resume.current.time = c.start
    setActive(i)
    start(c.start)?.then(
      () => announce(t.playingFrom(fmtTimestamp(c.start), c.title)),
      () => {},
    )
  }

  const mark = (v: HTMLVideoElement) => {
    if (!v.isConnected || v.readyState < 1) return
    resume.current.time = v.currentTime
    setActive(chapterAt(list, v.currentTime))
  }

  const onLoadedMetadata = (v: HTMLVideoElement) => {
    // Video nuevo por cambio de idioma: mismo segundo y, si corría, sigue (salvo efectos reducidos).
    const { time, playing } = resume.current
    if (time > 0 && Math.abs(v.currentTime - time) > 0.25) {
      v.currentTime = Math.min(time, Math.max(0, v.duration - 0.25) || time)
    }
    if (playing && !reduced && v.paused) v.play().catch(() => {})
  }

  return (
    <section ref={sectionRef} id="demo" aria-labelledby={TITLE_ID} className={section}>
      <div className={shell}>
        <Reveal>
          <SectionHead
            id={TITLE_ID}
            eyebrow={t.eyebrow}
            title={
              <>
                {t.titleBefore}
                {/* La hora no se parte gracias al U+00A0, no a un span nowrap: con nowrap, el balance de
                    Chrome cortaba el ES en "De la falla de / las 2:14 a.m. a la orden cerrada." de 640 a
                    1280 px (el mismo caso que Title en PlatformDiagram.tsx). */}
                <time dateTime="02:14">{'2:14\u00a0a.m.'}</time>
                {t.titleAfter}
              </>
            }
            sub={t.lead}
            className="max-w-[720px]"
          />
        </Reveal>

        <Reveal delay={0.06} className="mt-10 grid gap-x-8 gap-y-8 md:mt-12 lg:grid-cols-12 lg:items-start">
          <figure className="lg:col-span-8">
            {/* 16:9 con el alto reservado: póster y video ocupan exactamente lo mismo. Póster y video
                van con rounded-[inherit] y el anillo de foco hacia adentro (−4 px): el overflow-hidden
                del marco recortaría el anillo global de afuera. */}
            <div
              ref={registerCta}
              className="relative aspect-video overflow-hidden rounded-stage border border-line-strong bg-surface shadow-stage"
            >
              {started ? (
                <video
                  key={media.webm}
                  ref={video}
                  controls
                  playsInline
                  muted
                  preload="metadata"
                  poster={media.posterWebp}
                  aria-label={t.eyebrow}
                  aria-describedby={CAPTION_ID}
                  className="absolute inset-0 size-full rounded-[inherit] bg-surface object-contain focus-visible:outline-offset-[-4px]!"
                  onLoadedMetadata={(e) => onLoadedMetadata(e.currentTarget)}
                  onTimeUpdate={(e) => mark(e.currentTarget)}
                  onSeeked={(e) => mark(e.currentTarget)}
                  onPlay={() => {
                    resume.current.playing = true
                  }}
                  onPause={(e) => {
                    // Al desmontar (cambio de idioma) el navegador pausa el viejo: eso no cuenta.
                    if (e.currentTarget.isConnected) resume.current.playing = false
                  }}
                >
                  <source src={media.webm} type={WEBM_TYPE} />
                  <source src={media.mp4} type="video/mp4" />
                  <track kind="chapters" src={media.chapters} srcLang={lang} label={t.chapters} default />
                </video>
              ) : (
                <button
                  type="button"
                  onClick={onPoster}
                  aria-describedby={CAPTION_ID}
                  className="group absolute inset-0 block size-full cursor-pointer rounded-[inherit] text-left focus-visible:outline-offset-[-4px]!"
                >
                  {afterLoad && (
                    <picture>
                      <source type="image/webp" srcSet={media.posterWebp} />
                      <img
                        src={media.posterJpg}
                        width={DEMO_VIDEO.posterWidth}
                        height={DEMO_VIDEO.posterHeight}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 size-full object-cover"
                      />
                    </picture>
                  )}
                  {/* Abajo a la izquierda: el póster final deja libre esa esquina (spec §9.2b). En el
                      celular, un círculo con ▶ (el texto queda para lectores de pantalla): la píldora
                      tapaba dos tercios del póster. */}
                  <span className="absolute bottom-3 left-3 inline-flex size-12 items-center justify-center rounded-full bg-btn font-semibold text-white shadow-cta transition-[transform,background-color,box-shadow] duration-150 ease-spring group-hover:-translate-y-px group-hover:bg-btn-hover group-hover:shadow-cta-hover group-active:translate-y-px group-active:bg-brand-deep sm:bottom-6 sm:left-6 sm:size-auto sm:min-h-12 sm:gap-2 sm:rounded-btn sm:px-6 sm:text-[16px]">
                    <PlayGlyph size={20} className="flex-none translate-x-px sm:size-[18px] sm:translate-x-0" />
                    <span className="sr-only sm:not-sr-only">{t.play}</span>
                  </span>
                </button>
              )}
            </div>
            <figcaption id={CAPTION_ID} className="mt-3 font-mono text-label uppercase text-faint">
              <Segments text={t.caption} />
            </figcaption>
          </figure>

          {/* Capítulos: saltan y reproducen; el actual queda marcado (aria-current). Mientras llega el
              JSON, filas fantasma (invisibles, aria-hidden) reservan el alto de los capítulos del
              armado; si el JSON falta, no hay lista (el <details> muestra el resumen). */}
          {chapters?.length !== 0 && (
            <div className="lg:col-span-4 lg:row-span-2">
              <h3 id={CHAPTERS_ID} className={eyebrow}>
                {t.chapters}
              </h3>
              <ol aria-labelledby={CHAPTERS_ID} className="mt-3 grid content-start gap-1">
                {chapters === null &&
                  Array.from({ length: DEMO_VIDEO.chapters }, (_, i) => (
                    <li key={i} aria-hidden="true" className="invisible">
                      <span className={`${ROW} border-transparent`}>
                        <span className="flex-none font-mono text-[12px] tnum">0:00</span>
                        <span className="text-small font-medium">{' '}</span>
                      </span>
                    </li>
                  ))}
                {list.map((c, i) => {
                  const on = started && i === active
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => onChapter(c, i)}
                        aria-current={on ? 'true' : undefined}
                        className={`${ROW} transition-colors duration-150 ${
                          on
                            ? 'border-line-strong bg-surface shadow-plate'
                            : 'border-transparent hover:border-line hover:bg-surface'
                        }`}
                      >
                        {on && (
                          <span aria-hidden="true" className="absolute inset-y-3 left-1.5 w-0.5 rounded-full bg-brand" />
                        )}
                        <span className="sr-only">{t.jumpTo} </span>
                        <time
                          dateTime={isoDuration(c.start)}
                          className={`flex-none font-mono text-[12px] tnum ${on ? 'text-ink' : 'text-faint'}`}
                        >
                          {fmtTimestamp(c.start)}
                        </time>
                        <span className="sr-only">, </span>
                        <span className="text-small font-medium text-ink">{c.title}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}

          {/* Transcripción: lo que pasa en cada capítulo, en texto (búsqueda en la página incluida). Sin
              el JSON (cargando o falta), un resumen fijo: el video nunca queda sin alternativa. */}
          <details className="group/tr rounded-card border border-line-strong bg-surface shadow-plate lg:col-span-8">
            <summary className="group/q flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-[15px] px-5 py-4 focus-visible:outline-offset-[-3px]! md:px-6 [&::-webkit-details-marker]:hidden">
              <span className="font-display text-[1.0625rem] font-semibold leading-snug tracking-[-0.01em] text-ink">
                {t.transcript}
              </span>
              <span className="grid size-8 flex-none place-items-center rounded-full text-ink transition-colors duration-150 group-hover/q:bg-surface-2">
                <PlusGlyph className="size-4 transition-transform duration-200 ease-out-soft group-open/tr:rotate-45" />
              </span>
            </summary>
            {list.length > 0 ? (
              <ol className="grid gap-5 border-t border-line px-5 py-5 md:px-6 md:py-6">
                {list.map((c, i) => (
                  <li key={i} className="grid gap-1 sm:grid-cols-[3.5rem_1fr] sm:gap-x-4">
                    <time dateTime={isoDuration(c.start)} className="font-mono text-[12px] leading-6 tnum text-faint">
                      {fmtTimestamp(c.start)}
                    </time>
                    <div>
                      <p className="text-body font-semibold text-ink">{c.title}</p>
                      {c.text && <p className="mt-1 max-w-[64ch] text-body text-ink-2">{c.text}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="border-t border-line px-5 py-5 md:px-6 md:py-6">
                <p className="max-w-[64ch] text-body text-ink-2">{t.summary}</p>
              </div>
            )}
          </details>
        </Reveal>
      </div>
      {region}
    </section>
  )
}
