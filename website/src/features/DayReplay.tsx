// "A day on Rigsmith" (spec §11.2): un día de ejemplo (datos de demo, etiquetado) que se
// recorre con un <input type="range"> NATIVO (06:00–21:00, step 1 min).
// - Teclado: lo nativo del range (←→ ±1 min, Home/End) + PageUp/PageDown = evento
//   siguiente/anterior. aria-valuetext = hora + evento vigente.
// - Los botones de la lista de eventos mueven el range.
// - "Play the day": 15 s, pausable; se pausa solo fuera de vista, con la pestaña oculta o
//   ante cualquier input. Con efectos reducidos no existe: el range salta sin animar.
// - Rendimiento: durante Play el thumb se mueve por frame vía ref; React re-renderiza
//   ~9 veces por segundo (reloj Odometer en modo `fast`, tira y lista) y en cada evento.
// - Rojo escaso: solo la celda del reefer mientras está en alarma (2:32–4:55 p.m.).
//   El evento vigente se marca en ink. El naranja (heat) solo destella <1.2 s.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { m } from 'motion/react'
import { Pause, Play } from '@phosphor-icons/react'
import { Odometer } from '../components/Odometer'
import { useCopy, useLang } from '../components/i18n'
import { useReducedEffects } from '../components/effects'
import { useAnnouncer } from '../components/LiveRegion'
import { DUR, EASE, coolingEase } from '../lib/motion'
import { btnGhost, eyebrow, h2, plate } from '../ui'
import {
  CELLS,
  DAY_END,
  DAY_EVENTS,
  DAY_START,
  PLAY_MS,
  cellStateAt,
  clampMinute,
  clockAt,
  crossedEvents,
  dayProgress,
  eventIndexAt,
  eventTextAt,
  nextEventTime,
  prevEventTime,
  valueText,
  type Tone,
} from './dayEvents'

const EN = {
  label: 'Example day · demo data',
  title: 'A day on Rigsmith.',
  sub: 'Scrub through one real-shaped day at a 430-unit fleet.',
  range: 'Time of day',
  play: 'Play the day',
  pause: 'Pause',
}
const ES: typeof EN = {
  label: 'Día de ejemplo · datos de demo',
  title: 'Un día en Rigsmith.',
  sub: 'Recorre un día típico en una flota de 430 unidades.',
  range: 'Hora del día',
  play: 'Reproducir el día',
  pause: 'Pausar',
}

const LED: Record<Tone, string> = {
  steel: 'var(--color-control)',
  ok: 'var(--color-gauge-ok)',
  warn: 'var(--color-gauge-warn)',
  alarm: 'var(--color-brand-bright)',
}

// Escala de horas bajo el range (formato US en ambos idiomas).
const HOURS = [6, 9, 12, 15, 18, 21]
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'a.m.' : 'p.m.'}`

// Posición sobre el track alineada con el CENTRO del thumb (22 px): 11px + (100% − 22px)·p.
const onTrack = (p: number) => `calc(11px + (100% - 22px) * ${p})`

/** '2:32 p.m.' -> ['2:32', 'p.m.'] (el Odometer rueda solo los dígitos). */
function splitClock(t: number): [string, string] {
  const c = clockAt(t)
  const i = c.lastIndexOf(' ')
  return [c.slice(0, i), c.slice(i + 1)]
}
// Formato US (§8.1) igual que la lista, la escala y aria-valuetext: '6:42', nunca '06:42'.
// El reloj va alineado a la izquierda: a las 10:00 y a la 1:00 el sufijo a.m./p.m. corre un
// dígito, como cualquier reloj; reservar el ancho dejaría sangradas las horas de un dígito.
const digitsOf = (t: number) => splitClock(t)[0]

// Pila de textos en una sola celda de grid (el texto vigente encima de los demás, invisibles).
const STACK = 'col-start-1 row-start-1 block'

// IDs y códigos (WO-1201, PM-A, RF4187, 3.1 s, $1,284.50) nunca se parten en dos líneas.
const ATOM =
  /(WO-\d+(?:\.\d+)?|PM-[A-Z]|[A-Z]{2}\d{4}|\$[\d,]+\.\d{2}|\d+(?:\.\d+)? s\b|(?:unit|unidad) \d+|\d+ (?:lines|líneas)|sev \d)/
function Atoms({ text }: { text: string }) {
  const parts = text.split(ATOM)
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <span key={i} className="whitespace-nowrap">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  )
}

export function DayReplay({ id = 'day', titleId = 'day-title' }: { id?: string; titleId?: string }) {
  const c = useCopy({ en: EN, es: ES })
  const lang = useLang()
  const reduced = useReducedEffects()
  const { announce, region } = useAnnouncer()

  const [t, setT] = useState(DAY_START)
  const [playing, setPlaying] = useState(false)
  const live = useRef(DAY_START) // minuto "real" (adelanta a `t` entre commits durante Play)
  const raf = useRef(0)
  const root = useRef<HTMLElement>(null)
  const range = useRef<HTMLInputElement>(null)
  const mounted = useRef(false)
  // El loop de Play anuncia en el idioma VIGENTE (EN↔ES reusa esta instancia).
  const langRef = useRef(lang)
  langRef.current = lang

  useEffect(() => {
    mounted.current = true
  }, [])

  const setTime = useCallback((v: number) => {
    const x = clampMinute(v)
    live.current = x
    setT(x)
  }, [])

  const stop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current)
    raf.current = 0
    setPlaying(false)
  }, [])

  /** Pausa conservando el minuto alcanzado. */
  const pause = useCallback(() => {
    if (!raf.current) return
    stop()
    setT(clampMinute(live.current))
  }, [stop])

  const play = useCallback(() => {
    if (reduced) return
    stop()
    const from = live.current >= DAY_END ? DAY_START : live.current
    const dur = (PLAY_MS * (DAY_END - from)) / (DAY_END - DAY_START)
    const t0 = performance.now()
    let lastCommit = t0
    let lastIdx = eventIndexAt(from)
    live.current = from
    setT(clampMinute(from))
    setPlaying(true)
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur)
      const tt = from + (DAY_END - from) * p
      live.current = tt
      // Por frame, sin React: el thumb y el relleno del track.
      const el = range.current
      if (el) {
        el.value = String(Math.round(tt))
        el.style.setProperty('--fill', onTrack(dayProgress(tt)))
      }
      const idx = eventIndexAt(tt)
      if (idx !== lastIdx) {
        // Anunciar CADA evento cruzado, no solo el último: a ~1 min por frame, 6:42/6:44 y
        // 2:32/2:33 pueden caer en el mismo frame (o en uno perdido). useAnnouncer los junta.
        for (const k of crossedEvents(lastIdx, idx)) {
          const e = DAY_EVENTS[k]
          announce(`${clockAt(e.at)} · ${e.text[langRef.current]}`)
        }
        lastIdx = idx
        setT(clampMinute(tt))
        lastCommit = now
      } else if (now - lastCommit > 110) {
        setT(clampMinute(tt))
        lastCommit = now
      }
      if (p < 1) {
        raf.current = requestAnimationFrame(step)
      } else {
        raf.current = 0
        live.current = DAY_END
        setT(DAY_END)
        setPlaying(false)
      }
    }
    raf.current = requestAnimationFrame(step)
  }, [announce, reduced, stop])

  // Pausar fuera de vista, con la pestaña oculta, al pasar a efectos reducidos y al desmontar.
  useEffect(() => {
    if (!playing) return
    const onVis = () => document.hidden && pause()
    document.addEventListener('visibilitychange', onVis)
    let io: IntersectionObserver | null = null
    if (root.current && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(([e]) => !e.isIntersecting && pause(), { threshold: 0 })
      io.observe(root.current)
    }
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      io?.disconnect()
    }
  }, [playing, pause])
  useEffect(() => {
    if (reduced) pause()
  }, [reduced, pause])
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const onRangeKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'PageUp' && e.key !== 'PageDown') return
    e.preventDefault()
    if (raf.current) stop()
    const cur = clampMinute(live.current)
    setTime(e.key === 'PageUp' ? nextEventTime(cur) : prevEventTime(cur))
  }

  const jump = (at: number) => {
    if (raf.current) stop()
    setTime(at)
  }

  const current = eventIndexAt(t)
  const touched = current >= 0 ? DAY_EVENTS[current].touches : []
  // "Antes del primer evento" + los 8 eventos: el alto reservado del texto de la placa.
  const eventTexts = [eventTextAt(DAY_START, lang), ...DAY_EVENTS.map((e) => e.text[lang])]
  const [, mer] = splitClock(t)
  const animate = mounted.current && !reduced

  return (
    <section
      ref={root}
      id={id}
      aria-labelledby={titleId}
      className="py-12 md:py-16"
      style={{ scrollMarginTop: 'var(--fx-anchor, 88px)' }}
    >
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-12">
        {/* Cabecera (col izq. en desktop). */}
        <div className="xl:col-span-5 xl:row-start-1">
          <p className={eyebrow}>{c.label}</p>
          <h2 id={titleId} tabIndex={-1} className={`${h2} mt-4 max-w-[16ch]`}>
            {c.title}
          </h2>
          <p className="mt-5 max-w-[46ch] text-lead text-muted">{c.sub}</p>
        </div>

        {/* Instrumento: reloj + tira de estado + range (col der., sticky en desktop). */}
        <div className="min-w-0 xl:col-span-7 xl:col-start-6 xl:row-span-2 xl:row-start-1">
          <div className="xl:sticky xl:top-28">
            <div className={`${plate} p-5 shadow-plate md:p-6`}>
              <p className="sr-only">{clockAt(t)}</p>
              <p aria-hidden="true" className="flex items-baseline gap-2.5 font-display font-bold leading-none tracking-[-0.03em] text-ink">
                <span className="text-[clamp(2.75rem,2rem+2.2vw,3.75rem)]">
                  <Odometer value={t} format={digitsOf} fast={playing} />
                </span>
                <span className="font-mono text-[15px] font-medium tracking-normal text-muted">{mer}</span>
              </p>
              {/* Alto fijo de la placa (sin saltos del scrubber ni del botón al reproducir, §16.1
                  CLS): todos los textos posibles van apilados e invisibles en la misma celda de
                  grid, así reserva el más alto en cualquier ancho e idioma. */}
              <p className="mt-3 grid max-w-[52ch] text-body text-ink-2">
                {eventTexts.map((x, i) => (
                  <span key={i} aria-hidden="true" className={`invisible ${STACK}`}>
                    <Atoms text={x} />
                  </span>
                ))}
                <span className={STACK}>
                  <Atoms text={eventTextAt(t, lang)} />
                </span>
              </p>

              <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-3">
                {CELLS.map((cell) => {
                  const s = cellStateAt(cell, t)
                  const alarm = s.tone === 'alarm'
                  const hit = touched.includes(cell.id)
                  return (
                    <div key={cell.id} className="relative isolate min-w-0 bg-surface px-3.5 py-3">
                      {alarm && <span aria-hidden="true" className="absolute inset-0 -z-10 bg-brand-soft" />}
                      {s.flash && animate && (
                        <m.span
                          key={`${cell.id}-${s.from}`}
                          aria-hidden="true"
                          initial={{ opacity: 1 }}
                          animate={{ opacity: 0 }}
                          transition={{ duration: DUR.cool, ease: coolingEase }}
                          className="pointer-events-none absolute inset-0 -z-10"
                          style={{
                            background: 'var(--color-heat-core)',
                            boxShadow: 'inset 0 0 0 1.5px var(--color-heat)',
                          }}
                        />
                      )}
                      {hit && <span aria-hidden="true" className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-ink" />}
                      <dt className="flex items-center justify-between gap-2 font-mono text-label uppercase text-faint">
                        {cell.label[lang]}
                        <span aria-hidden="true" className="h-[7px] w-[7px] flex-none rounded-full" style={{ background: LED[s.tone] }} />
                      </dt>
                      <dd className="mt-1.5 grid text-[13.5px] font-medium leading-snug">
                        {cell.states.map((x) => (
                          <span key={`h${x.from}`} aria-hidden="true" className={`invisible ${STACK}`}>
                            <Atoms text={x.text[lang]} />
                          </span>
                        ))}
                        <m.span
                          key={`v${s.from}`}
                          initial={animate ? { opacity: 0, y: -6 } : false}
                          animate={{ opacity: 1, y: 0 }}
                          transition={animate ? { duration: DUR.strike, ease: EASE.strike } : { duration: 0 }}
                          className={`${STACK} ${alarm ? 'text-brand-deep' : 'text-ink'}`}
                        >
                          <Atoms text={s.text[lang]} />
                        </m.span>
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </div>

            {/* Scrubber nativo + muescas de eventos + escala de horas. */}
            <div className="mt-5">
              <div className="relative">
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[30px] h-[7px]">
                  {DAY_EVENTS.map((e, i) => (
                    <span
                      key={e.at}
                      className={`absolute top-0 h-full w-[2px] -translate-x-1/2 rounded-full ${
                        i === current ? 'bg-ink' : i < current ? 'bg-ink-2' : 'bg-control'
                      }`}
                      style={{ left: onTrack(dayProgress(e.at)) }}
                    />
                  ))}
                </div>
                <input
                  ref={range}
                  type="range"
                  min={DAY_START}
                  max={DAY_END}
                  step={1}
                  value={t}
                  aria-label={c.range}
                  aria-valuetext={valueText(t, lang)}
                  onChange={(e) => {
                    if (raf.current) stop()
                    setTime(Number(e.target.value))
                  }}
                  onKeyDown={onRangeKey}
                  className="rs-range relative block"
                  style={{ '--fill': onTrack(dayProgress(t)) } as CSSProperties}
                />
              </div>
              <div aria-hidden="true" className="relative mt-1 h-4 font-mono text-[10.5px] text-faint tnum">
                {HOURS.map((h, i) => (
                  <span
                    key={h}
                    className={`absolute top-0 whitespace-nowrap ${
                      i === 0 ? '' : i === HOURS.length - 1 ? '-translate-x-full' : '-translate-x-1/2'
                    }`}
                    style={{ left: i === 0 ? 0 : i === HOURS.length - 1 ? '100%' : onTrack((h * 60 - DAY_START) / (DAY_END - DAY_START)) }}
                  >
                    {hourLabel(h)}
                  </span>
                ))}
              </div>
              {!reduced && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={playing ? pause : play}
                    className={`${btnGhost} w-full sm:w-auto`}
                  >
                    {playing ? (
                      <Pause aria-hidden="true" size={16} weight="fill" />
                    ) : (
                      <Play aria-hidden="true" size={16} weight="fill" />
                    )}
                    {playing ? c.pause : c.play}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lista ordenada de eventos (botones que mueven el range). */}
        <ol aria-labelledby={titleId} className="border-t border-line-strong xl:col-span-5 xl:row-start-2">
          {DAY_EVENTS.map((e, i) => {
            const now = i === current
            return (
              <li key={e.at} className="border-b border-line">
                <button
                  type="button"
                  aria-current={now ? 'step' : undefined}
                  onClick={() => jump(e.at)}
                  className={`relative grid min-h-11 w-full grid-cols-[78px_minmax(0,1fr)] gap-3 py-3 pl-4 pr-2 text-left transition-colors hover:bg-surface ${
                    now ? 'bg-surface' : ''
                  }`}
                >
                  {now && <span aria-hidden="true" className="absolute bottom-3 left-0 top-3 w-[2px] rounded-full bg-ink" />}
                  <span className={`pt-px font-mono text-[12px] tnum ${now ? 'text-ink' : i < current ? 'text-ink-2' : 'text-faint'}`}>
                    {clockAt(e.at)}
                  </span>
                  {/* Mismo peso vigente o no (barra ink + placa + color lo marcan): un label más
                      ancho re-partía la lista a 390 px y movía todo lo de abajo durante Play. */}
                  <span className={`text-small ${now ? 'text-ink' : i < current ? 'text-ink-2' : 'text-muted'}`}>
                    <Atoms text={e.text[lang]} />
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      {region}
    </section>
  )
}

export default DayReplay
