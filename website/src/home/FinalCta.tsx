// CTA final (spec §9.9): "Your fleet, forged right." Placa blanca centrada.
// Al 50 % en vista (una vez): una línea brand de 2 px baja (scaleY 0→1, 600 ms) y
// aterriza en la cabeza de la llave → la llave ratchetea 3 ciclos (`auto`, CSS) → en cada
// snap-back (26 % y 66 % de cada ciclo de 1.6 s: 416, 1056, 2016, 2656, 3616, 4256 ms) un
// burst de 6 chispas desde el anillo hex (MARK_HEX_RING) y la costura inferior brilla y
// se enfría. Click/Enter en la marca: 1 ciclo + 6 chispas (en su primer snap-back).
// Nada se repite solo.
// Sincronía: las chispas siguen el RELOJ de la animación CSS que de verdad mueve la llave
// (Web Animations API: `currentTime` de la CSSAnimation rsRatchet), no un cronómetro propio.
// La corrida auto arranca sobre una llave recién montada (key), así un hover previo (regla
// global .rs-logo:hover, misma animación) no puede adelantarla ni dejarla quieta. Un
// snap-back que ya pasó hace más de LATE_MS (hilo principal trabado) se saltea: nunca hay
// chispas con la llave en reposo. La corrida termina con `finished` de esa animación.
// Reducido: estático (línea dibujada, marca sin botón: no hay acción que ofrecer).
// "Talk to us" solo con email. La promesa "— English or Spanish" solo con FLAGS.spanishSupport
// (§3, §19.4; igual que about/Contact y Bilingual): email y flag son decisiones independientes.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { m, useInView, useTransform } from 'motion/react'
import { MARK_HEX_RING, RigsmithMark } from '../components/Logo'
import { StartFree } from '../components/StartFree'
import { useSparks } from '../components/sparks'
import { useHeat } from '../components/forge'
import { useReducedEffects } from '../components/effects'
import { LangLink, useCopy } from '../components/i18n'
import { FLAGS, contactHref } from '../config'
import { fmtUSD } from '../lib/format'
import { DUR, EASE } from '../lib/motion'
import { PER_ASSET } from '../lib/pricing'
import { btnGhost, btnLg, btnQuiet, lead, section, shell } from '../ui'

const CYCLE_MS = 1600 // rsRatchet (styles.css): 1.6 s por ciclo
const SNAPS_MS = [416, 1056] // snap-backs: 26 % y 66 % del ciclo
const AUTO_CYCLES = 3
// Tiempos en el reloj de la animación (0 → 4800 ms en la corrida auto).
const AUTO_SNAPS = Array.from({ length: AUTO_CYCLES }, (_, c) => SNAPS_MS.map((s) => c * CYCLE_MS + s)).flat()
const CLICK_SNAPS = SNAPS_MS.slice(0, 1) // click: 1 ciclo + 6 chispas (un burst)
const LATE_MS = 120
const SPARKS_PER_BURST = 6
// Punto donde la línea aterriza: el borde superior de la cabeza de la llave, como fracción
// del cuadro de la marca (paths de Logo: cabeza rotada −45° + skewX −7°, ≈ x 71/200, y 26/200).
const HEAD_X = 0.355
const MARK_BOX = 'relative mx-auto -mt-[11px] block md:-mt-[15px]'
const MARK_SIZE = 'h-[88px] w-[88px] md:h-28 md:w-28'

const EN = {
  before: 'Your fleet, ',
  hot: 'forged right.',
  sub: `Thirty days free. No card, no contract — then ${fmtUSD(PER_ASSET)} per asset a month. Connect the ELD you already have, scan your first invoice the same day, and let your reefers open their own work orders.`,
  pricing: 'See pricing',
  /** Con FLAGS.spanishSupport (soporte en español confirmado por el dueño). */
  talk: 'Talk to us — English or Spanish',
  /** Sin el flag: la misma frase sin la promesa de idioma. */
  talkNoEs: 'Talk to us',
  mark: 'Ratchet the wrench',
}
const ES: typeof EN = {
  before: 'Tu flota, ',
  hot: 'forjada como se debe.',
  sub: `Treinta días gratis. Sin tarjeta y sin contrato; después, ${fmtUSD(PER_ASSET)} por unidad al mes. Conecta el ELD que ya tienes, escanea tu primera factura el mismo día y deja que tus reefers abran sus propias órdenes.`,
  pricing: 'Ver precios',
  talk: 'Hablemos — en inglés o en español',
  talkNoEs: 'Hablemos',
  mark: 'Girar la llave',
}

type Phase = 'idle' | 'line' | 'auto' | 'done'
type Run = 'auto' | 'click'
type Track = { timer: number }

export default function FinalCta() {
  const t = useCopy({ en: EN, es: ES })
  const reduced = useReducedEffects()
  const sparks = useSparks()
  const { heat, strike } = useHeat()
  const glowHot = useTransform(heat, (v) => v * v) // el naranja se apaga antes que el rojo
  const contact = contactHref()

  const plateRef = useRef<HTMLDivElement>(null)
  const markRef = useRef<HTMLButtonElement>(null)
  const inView = useInView(plateRef, { once: true, amount: 0.5 })
  const [phase, setPhase] = useState<Phase>('idle')
  const [playKey, setPlayKey] = useState(0)

  // Corrida en curso (identidad + timer del próximo snap-back). Reemplazarla o cortarla
  // invalida los callbacks de la anterior.
  const track = useRef<Track | null>(null)
  const stopTracking = useCallback(() => {
    if (track.current) window.clearTimeout(track.current.timer)
    track.current = null
  }, [])
  useEffect(() => stopTracking, [stopTracking])

  // Un snap-back: 6 chispas desde el anillo hex + la costura brilla y se enfría.
  const burst = useCallback(() => {
    const svg = markRef.current?.querySelector('svg')
    if (!svg) return
    const r = svg.getBoundingClientRect()
    sparks(
      { x: r.left + MARK_HEX_RING.x * r.width, y: r.top + MARK_HEX_RING.y * r.height },
      { count: SPARKS_PER_BURST },
    )
    strike()
  }, [sparks, strike])

  // Engancha la CSSAnimation rsRatchet de la llave montada AHORA (llamar después del commit
  // que la monta) y dispara cada burst cuando su reloj pasa por un snap-back.
  const startRun = useCallback(
    (run: Run) => {
      stopTracking()
      const tr: Track = { timer: 0 }
      track.current = tr
      const end = () => {
        if (track.current !== tr) return
        stopTracking()
        if (run === 'auto') setPhase('done') // sin la clase auto, el hover vuelve a dar 1 ciclo (sin chispas)
      }
      const wrench = markRef.current?.querySelector('.rs-wrench')
      const list = wrench && typeof wrench.getAnimations === 'function' ? wrench.getAnimations() : []
      const anim = list.find((a): a is CSSAnimation => (a as CSSAnimation).animationName === 'rsRatchet')
      if (!anim) {
        // Sin Web Animations API (navegadores viejos): la llave gira igual, sin chispas;
        // la clase auto se retira al final de la corrida.
        tr.timer = window.setTimeout(end, (run === 'auto' ? AUTO_CYCLES : 1) * CYCLE_MS + 100)
        return
      }
      const snaps = run === 'auto' ? AUTO_SNAPS : CLICK_SNAPS
      // Reloj de la animación "ahora": currentTime queda fijo entre frames, así que se
      // extrapola desde el frame en curso (document.timeline) para no llegar un frame tarde.
      const clock = () => {
        const t = anim.currentTime
        if (typeof t !== 'number') return null
        const frame = document.timeline?.currentTime
        return anim.playState === 'running' && typeof frame === 'number' ? t + Math.max(0, performance.now() - frame) : t
      }
      let next = 0
      const step = () => {
        if (track.current !== tr) return
        const now = clock()
        if (now === null) return
        while (next < snaps.length && snaps[next] <= now + 2) {
          if (now - snaps[next] <= LATE_MS) burst()
          next++
        }
        // Se re-lee el reloj en cada paso: un timer atrasado nunca adelanta ni duplica un burst.
        if (next < snaps.length) tr.timer = window.setTimeout(step, Math.max(4, snaps[next] - now))
      }
      anim.ready.then(step, end) // ready = la animación arrancó de verdad (primer frame)
      anim.finished.then(end, end) // terminó o se canceló
    },
    [burst, stopTracking],
  )

  // 50 % en vista, una vez: la línea baja (o, reducido, queda dibujada y quieta).
  useEffect(() => {
    if (!inView || phase !== 'idle') return
    setPhase(reduced ? 'done' : 'line')
  }, [inView, phase, reduced])

  // Pasar a reducido en medio de la secuencia: cortar todo y dejar el estado final.
  useEffect(() => {
    if (!reduced) return
    stopTracking()
    setPhase((p) => (p === 'idle' ? p : 'done'))
  }, [reduced, stopTracking])

  // La línea aterrizó: la llave recién montada con la clase auto arranca sus 3 ciclos.
  // Layout effect: el enganche ocurre en el mismo commit, antes del frame que la arranca.
  useLayoutEffect(() => {
    if (phase === 'auto') startRun('auto')
  }, [phase, startRun])

  // Click/Enter: la marca se remonta con 1 ciclo (playKey) y se engancha esa animación.
  useLayoutEffect(() => {
    if (playKey > 0) startRun('click')
  }, [playKey, startRun])

  const onLineDone = () => {
    if (phase === 'line') setPhase('auto')
  }

  const replay = () => {
    if (reduced || phase === 'line') return // la línea todavía está bajando: la llave arranca sola
    setPhase('done')
    setPlayKey((k) => k + 1)
  }

  const lineDrawn = phase !== 'idle'

  return (
    <section id="start" aria-labelledby="start-title" className={`${shell} ${section}`}>
      <div
        ref={plateRef}
        className="relative rounded-plate border border-line-strong bg-surface px-5 pb-14 text-center sm:px-6 sm:pb-20 md:pb-24"
      >
        {/* La línea ES el padding superior (56 / 80 / 96 px) y aterriza en la cabeza de la llave. */}
        <div aria-hidden="true" className="relative mx-auto h-14 w-[88px] sm:h-20 md:h-24 md:w-28">
          {reduced ? (
            <span className="absolute top-0 h-full w-[2px] bg-brand" style={{ left: `calc(${HEAD_X * 100}% - 1px)` }} />
          ) : (
            <m.span
              className="absolute top-0 h-full w-[2px] origin-top bg-brand"
              style={{ left: `calc(${HEAD_X * 100}% - 1px)` }}
              initial={lineDrawn ? false : { scaleY: 0 }}
              animate={{ scaleY: lineDrawn ? 1 : 0 }}
              transition={{ duration: DUR.reveal, ease: EASE.reveal }}
              onAnimationComplete={onLineDone}
            />
          )}
        </div>

        {reduced ? (
          // Sin efectos la marca no hace nada: se muestra quieta, no como un botón inútil.
          <span aria-hidden="true" className={`${MARK_BOX} w-fit`}>
            <RigsmithMark className={MARK_SIZE} />
          </span>
        ) : (
          <button
            ref={markRef}
            type="button"
            aria-label={t.mark}
            onClick={replay}
            className={`${MARK_BOX} cursor-pointer rounded-full`}
          >
            <RigsmithMark
              // La corrida auto monta una llave nueva: su animación arranca de cero aunque el
              // puntero ya estuviera encima (el hover usa la misma animación rsRatchet).
              key={phase === 'auto' || phase === 'done' ? 'run' : 'rest'}
              className={MARK_SIZE}
              auto={phase === 'auto'}
              playKey={playKey > 0 ? playKey : undefined}
            />
          </button>
        )}

        <h2
          id="start-title"
          className="mx-auto mt-8 max-w-[22ch] font-display text-[clamp(2.25rem,1.6rem+2.4vw,3.5rem)] font-bold leading-[1.05] tracking-[-0.03em] text-ink"
        >
          {t.before}
          {/* Bloque atómico desde sm: si no entra, pasa entero a la 2.ª línea (nunca se achica). */}
          <span className="text-brand sm:inline-block">{t.hot}</span>
        </h2>
        <p className={`${lead} mx-auto mt-5 max-w-[60ch]`}>{t.sub}</p>

        <div className="mt-9 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
          <StartFree size="lg" fullWidth className="sm:w-auto" />
          <LangLink to="/pricing" className={`${btnLg(btnGhost)} w-full sm:w-auto`}>
            {t.pricing}
          </LangLink>
        </div>
        {contact && (
          <a href={contact} className={`${btnQuiet} mt-4 justify-center`}>
            {FLAGS.spanishSupport ? t.talk : t.talkNoEs}
          </a>
        )}

        {/* Costura: segmento central de 160 px sobre el borde inferior; brilla (heat→brand)
            solo mientras la llave trabaja. Solo opacity. */}
        {!reduced && (
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-px left-1/2 h-[2px] w-40 -translate-x-1/2">
            <m.span
              className="absolute inset-0 rounded-full"
              style={{
                opacity: heat,
                background: 'linear-gradient(90deg, transparent, var(--color-brand) 22%, var(--color-brand) 78%, transparent)',
              }}
            />
            <m.span
              className="absolute inset-0 rounded-full"
              style={{
                opacity: glowHot,
                background: 'linear-gradient(90deg, transparent, var(--color-heat) 30%, var(--color-heat) 70%, transparent)',
                boxShadow: '0 0 10px 1px color-mix(in oklab, var(--color-heat) 55%, transparent)',
              }}
            />
          </span>
        )}
      </div>
    </section>
  )
}
