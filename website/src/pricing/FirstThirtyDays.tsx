// "Your first 30 days" (spec §12.1.4, §12.2): riel de acero (línea 1 px `control`) con 4
// hitos sellados (Hallmark tone ink, relleno blanco) + título + cuerpo.
// - lg+: riel horizontal que pasa por debajo de los sellos y remata con una marca de cota.
// - <lg: riel vertical a la izquierda con remaches; hitos uno debajo del otro.
// Cada hito se sella cuando ÉL entra en vista (35 %), una vez: el primero al instante; cada
// uno de los demás cuando termina de trazarse el tramo de riel que llega a él (200 ms). Los
// que entran juntos van en fila, 200 ms cada uno. En desktop los 4 entran juntos (misma
// fila): el riel se traza de una vez (0.8 s) y los sellos caen a 0/200/400/600 ms, cuando el
// trazo alcanza cada columna. En mobile cada hito se sella al aparecer, bajando o subiendo,
// sin esperar a los demás: nunca queda en pantalla un hito sin su sello esperando a que se
// vea el resto de la lista.
// Efectos reducidos (de entrada o con el toggle a mitad de visita): todo quieto y completo,
// y queda así (volver a "On" no repite nada).
// El sello visual es aria-hidden (aparece tarde); su texto va sr-only dentro del h3.
// Keys por posición (no por texto): cambiar de idioma no remonta los hitos ni re-sella.
import { useEffect, useRef, useState } from 'react'
import { m } from 'motion/react'
import Reveal from '../components/Reveal'
import { Hallmark } from '../components/Hallmark'
import { SectionHead } from '../components/SectionHead'
import { useReducedEffects } from '../components/effects'
import { useCopy } from '../components/i18n'
import { TRIAL_DAYS } from '../lib/pricing'
import { section, shell } from '../ui'

type Step = { when: string; title: string; body: string }

const EN = {
  eyebrow: `Your first ${TRIAL_DAYS} days`,
  title: 'Switching is the easy part.',
  steps: [
    {
      when: 'Day 1',
      title: 'Connect and see your fleet',
      body: 'Plug in the ELD you already run. Units, drivers and odometers sync on their own.',
    },
    {
      when: 'Week 1',
      title: 'DVIR and PM run themselves',
      body: 'Inspections file as drivers sign. PM alerts fire on real synced mileage.',
    },
    {
      when: 'Weeks 2–4',
      title: 'The shop loop closes',
      body: 'Scan invoices, work orders fill themselves, costs land in reports.',
    },
    {
      when: `Day ${TRIAL_DAYS}`,
      title: 'Turn the old suite off',
      body: 'Everything it did now lives in one dashboard your team actually likes.',
    },
  ] as Step[],
}

const ES: typeof EN = {
  eyebrow: `Tus primeros ${TRIAL_DAYS} días`,
  title: 'Cambiarse es lo fácil.',
  steps: [
    {
      when: 'Día 1',
      title: 'Conecta y ve tu flota',
      body: 'Conecta el ELD que ya usas. Unidades, choferes y odómetros se sincronizan solos.',
    },
    {
      when: 'Semana 1',
      title: 'DVIR y PM andan solos',
      body: 'Las inspecciones se archivan al firmar el chofer. Las alertas de PM salen con el millaje real.',
    },
    {
      when: 'Semanas 2–4',
      title: 'Se cierra el ciclo del taller',
      body: 'Escaneas facturas, las órdenes se llenan solas y los costos llegan a los reportes.',
    },
    {
      when: `Día ${TRIAL_DAYS}`,
      title: 'Apaga el sistema viejo',
      body: 'Todo lo que hacía ahora vive en un tablero que a tu equipo sí le gusta.',
    },
  ],
}

const TITLE_ID = 'pricing-first-30-title'
const AMOUNT = 0.35 // fracción visible de un hito para sellarlo
const RAIL_S = 0.8 // trazado completo del riel horizontal (s)
const STEP_MS = 200 // tramo de riel hasta un hito + su sello; en desktop = RAIL_S / 4

const RAIL_H = 'pointer-events-none absolute inset-x-0 top-4 hidden h-px origin-left bg-control lg:block'
const RAIL_END = 'pointer-events-none absolute right-0 top-[11.5px] hidden h-[9px] w-px bg-control lg:block'
const RAIL_V = 'pointer-events-none absolute -bottom-14 left-[4px] top-4 w-px origin-top bg-control lg:hidden'

// Trazo decorativo: 'off' sin trazar · 'run' se traza una vez (queda montado al terminar,
// así nada se repite) · 'on' quieto y completo (reducido).
type TraceState = 'off' | 'run' | 'on'
type TraceProp = 'scaleX' | 'scaleY' | 'opacity'
const FROM = { scaleX: { scaleX: 0 }, scaleY: { scaleY: 0 }, opacity: { opacity: 0 } } as const
const TO = { scaleX: { scaleX: 1 }, scaleY: { scaleY: 1 }, opacity: { opacity: 1 } } as const
const REST = {
  scaleX: { transform: 'scaleX(0)' },
  scaleY: { transform: 'scaleY(0)' },
  opacity: { opacity: 0 },
} as const

function Trace({
  state,
  prop,
  duration,
  delay = 0,
  className,
}: {
  state: TraceState
  prop: TraceProp
  duration: number
  delay?: number
  className: string
}) {
  if (state === 'run')
    return (
      <m.span
        aria-hidden="true"
        className={className}
        initial={FROM[prop]}
        animate={TO[prop]}
        transition={{ duration, delay, ease: 'linear' }}
      />
    )
  return <span aria-hidden="true" className={className} style={state === 'off' ? REST[prop] : undefined} />
}

export default function FirstThirtyDays() {
  const t = useCopy({ en: EN, es: ES })
  const reduced = useReducedEffects()
  const total = t.steps.length
  const items = useRef<Array<HTMLLIElement | null>>([])
  // Reducido => quieto y completo. Pegajoso: volver a "On" no repite el trazado.
  const [still, setStill] = useState(reduced)
  const [seen, setSeen] = useState(false) // algún hito ya entró en vista: corre el riel horizontal
  const [segs, setSegs] = useState(0) // bit i: el tramo vertical i (hito i -> i + 1) ya arrancó
  const [stamps, setStamps] = useState(0) // bit i: el hito i está sellado

  useEffect(() => {
    if (reduced) setStill(true)
  }, [reduced])

  useEffect(() => {
    if (still) return
    const els = items.current
    const timers: number[] = []
    const later = (ms: number, fn: () => void) => void timers.push(window.setTimeout(fn, ms))
    const io = new IntersectionObserver(
      (entries) => {
        const batch: number[] = []
        for (const e of entries) {
          const i = els.indexOf(e.target as HTMLLIElement)
          // Se mira intersectionRatio (no solo isIntersecting): mismo umbral en todo navegador.
          if (i < 0 || !e.isIntersecting || e.intersectionRatio < AMOUNT - 0.01) continue
          io.unobserve(e.target)
          batch.push(i)
        }
        if (!batch.length) return
        batch.sort((a, b) => a - b)
        setSeen(true)
        // En fila dentro del lote: el hito 0 se sella ya; cualquier otro, al terminar el tramo
        // que llega a él (STEP_MS). Lotes distintos (mobile, scroll) no se esperan entre sí.
        const lead = batch[0] > 0 ? 1 : 0
        batch.forEach((i, k) => {
          const at = (k + lead) * STEP_MS
          if (i > 0) later(at - STEP_MS, () => setSegs((s) => s | (1 << (i - 1))))
          later(at, () => setStamps((s) => s | (1 << i)))
        })
      },
      { threshold: AMOUNT },
    )
    for (const el of els) if (el) io.observe(el)
    return () => {
      io.disconnect()
      timers.forEach(clearTimeout)
    }
  }, [still])

  const stamped = (i: number) => still || (stamps & (1 << i)) !== 0
  const rail: TraceState = still ? 'on' : seen ? 'run' : 'off'
  // Tramo vertical i: del remache del hito i al del hito i + 1 (se traza al llegar a i + 1).
  const segment = (i: number): TraceState => (still ? 'on' : (segs & (1 << i)) !== 0 ? 'run' : 'off')

  return (
    <section id="first-30-days" aria-labelledby={TITLE_ID} className={section}>
      <div className={shell}>
        <Reveal>
          <SectionHead id={TITLE_ID} eyebrow={t.eyebrow} title={t.title} />
        </Reveal>

        <div className="relative mt-10 md:mt-12">
          {/* Riel horizontal (lg+): pasa por el centro de la fila de sellos (16 px) y remata
              con una cota. Va fuera de la lista: un <ol> solo admite <li>. */}
          <Trace state={rail} prop="scaleX" duration={RAIL_S} className={RAIL_H} />
          <Trace state={rail} prop="opacity" duration={0.15} delay={RAIL_S} className={RAIL_END} />

          <ol className="grid gap-10 lg:grid-cols-4 lg:gap-8">
            {t.steps.map((s, i) => (
              <li
                key={i}
                ref={(el) => {
                  items.current[i] = el
                }}
                className="relative pl-8 lg:pl-0"
              >
                {/* Riel vertical (<lg): tramo desde este remache hasta el siguiente. */}
                {i < total - 1 && (
                  <Trace state={segment(i)} prop="scaleY" duration={STEP_MS / 1000} className={RAIL_V} />
                )}
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[11.5px] size-[9px] rotate-45 border border-control bg-bg lg:hidden"
                />
                <div aria-hidden="true" className="flex h-8 items-center">
                  <Hallmark show={stamped(i)} tone="ink" className="bg-surface">
                    {s.when}
                  </Hallmark>
                </div>
                <h3 className="mt-4 font-display text-h3 text-ink">
                  <span className="sr-only">{s.when}: </span>
                  {s.title}
                </h3>
                <p className="mt-2 max-w-[40ch] text-body text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
