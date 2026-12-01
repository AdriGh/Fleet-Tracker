// Prueba (spec §9.2): "The demo above is simulated. These numbers aren't."
// Banda blanca con los números de trabajo de la flota real, con fecha (PROOF es la
// única fuente). Placa de instrumentos clara: 4 gauges con count-up + riel de ticks.
//
// Gauge local (§0.2): mismo look y misma lógica que `Gauge` de home/instrument.tsx
// (TONES y useCountUp se importan de ahí), con dos cambios que pide el mobile 2×2 y la
// accesibilidad:
//   - la label puede ir en 2 líneas (la de Foundation trunca "UNITS IN PRODUC…" a
//     390 px) y reserva esas 2 líneas en angosto para que los valores queden alineados;
//   - semántica <dl> (label = dt, valor y sub = dd) y el lector de pantalla lee el valor
//     final, nunca un número a mitad del count-up.
import { useRef, type ReactNode } from 'react'
import { useInView } from 'motion/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { useReducedEffects } from '../components/effects'
import { useCopy } from '../components/i18n'
import { PROOF } from '../config'
import { band, shell } from '../ui'
import { Sentences } from './Bilingual'
import { TONES, useCountUp, type Tone } from './instrument'

const TICKS = 22

/** Segmento que no se parte ("140 trucks ·", "+1.8 pts"): a 390 px la sub de un gauge en
 *  2×2 envuelve solo entre segmentos, nunca entre un número y su unidad. */
function Keep({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap">{children}</span>
}

type GaugeData = {
  label: string
  /** Número que cuenta desde 0 (si falta, se muestra `value` tal cual). */
  countTo?: number
  decimals?: number
  suffix?: string
  value?: string
  /** Sub en mono: número y unidad nunca se separan (Keep); envuelve balanceado. */
  sub: ReactNode
  tone: Tone
  progress: number
}

type Copy = {
  eyebrow: string
  title: string
  sub: (units: number, asOf: string) => string
  asOf: string
  gauges: GaugeData[]
}

const EN: Copy = {
  eyebrow: 'FROM PRODUCTION',
  title: 'The demo above is simulated. These numbers aren’t.',
  sub: (units: number, asOf: string) =>
    `Working numbers of the ${units}-unit fleet Rigsmith was built in. Snapshot: ${asOf}.`,
  asOf: PROOF.asOf.en,
  gauges: [
    {
      label: 'Units in production',
      countTo: PROOF.units,
      sub: (
        <>
          <Keep>{PROOF.trucks} trucks ·</Keep> <Keep>{PROOF.trailers} trailers</Keep>
        </>
      ),
      tone: 'info',
      progress: 0.78,
    },
    {
      label: 'Terminals',
      countTo: PROOF.terminals,
      sub: 'one live dashboard',
      tone: 'neutral',
      progress: 0.36,
    },
    {
      label: 'Invoice scan',
      value: `~${PROOF.scanSeconds} s`,
      sub: 'vendor, parts, labor filled in',
      tone: 'accent',
      progress: 0.14,
    },
    {
      label: 'Fleet safe',
      countTo: PROOF.fleetSafePct,
      decimals: 1,
      suffix: '%',
      sub: (
        <>
          <Keep>+{PROOF.fleetSafeDeltaPts} pts</Keep> vs last month
        </>
      ),
      tone: 'ok',
      progress: 0.94,
    },
  ],
}

const ES: Copy = {
  eyebrow: 'DESDE PRODUCCIÓN',
  title: 'La demo de arriba es simulada. Estos números no.',
  sub: (units: number, asOf: string) =>
    `Números de trabajo de la flota de ${units} unidades donde nació Rigsmith. Corte: ${asOf}.`,
  asOf: PROOF.asOf.es,
  gauges: [
    {
      label: 'Unidades en producción',
      countTo: PROOF.units,
      sub: (
        <>
          <Keep>{PROOF.trucks} tractores ·</Keep> <Keep>{PROOF.trailers} tráilers</Keep>
        </>
      ),
      tone: 'info',
      progress: 0.78,
    },
    {
      label: 'Terminales',
      countTo: PROOF.terminals,
      sub: 'un solo tablero en vivo',
      tone: 'neutral',
      progress: 0.36,
    },
    {
      label: 'Escaneo de factura',
      value: `~${PROOF.scanSeconds} s`,
      sub: 'proveedor, partes y mano de obra',
      tone: 'accent',
      progress: 0.14,
    },
    {
      label: 'Flota segura',
      countTo: PROOF.fleetSafePct,
      decimals: 1,
      suffix: '%',
      sub: (
        <>
          <Keep>+{PROOF.fleetSafeDeltaPts} pts</Keep> vs. el mes pasado
        </>
      ),
      tone: 'ok',
      progress: 0.94,
    },
  ],
}

// Formato US en ambos idiomas (§8.1): 430 · 94.2. Un formateador por cantidad de decimales,
// creado una vez: el count-up formatea en cada frame y construir un Intl.NumberFormat es caro.
const NF = new Map<number, Intl.NumberFormat>()
function fmtNum(n: number, decimals: number): string {
  let f = NF.get(decimals)
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    NF.set(decimals, f)
  }
  return f.format(n)
}

function ProofGauge({ g }: { g: GaugeData }) {
  const tone = TONES[g.tone]
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.5 })
  const reduced = useReducedEffects()
  const active = inView || reduced
  const decimals = g.decimals ?? 0
  const suffix = g.suffix ?? ''
  // Piso en 0: el primer frame del count-up puede llegar con un timestamp de rAF anterior a su
  // arranque (hilo principal ocupado) y dar un valor negativo ("-0", "-27"). Nunca se muestra.
  const n = Math.max(0, useCountUp(g.countTo ?? 0, active && !reduced))
  const final = g.countTo != null ? fmtNum(g.countTo, decimals) + suffix : (g.value ?? '')
  const shown = g.countTo != null ? fmtNum(reduced ? g.countTo : n, decimals) + suffix : final
  const lit = Math.round(Math.min(1, Math.max(0, g.progress)) * TICKS)

  return (
    <div ref={ref} className="flex min-w-0 flex-col bg-panel px-5 pb-3.5 pt-4">
      <dt className="flex items-start justify-between gap-2">
        {/* 2 líneas reservadas en angosto: los valores de una misma fila quedan alineados. */}
        <span className="min-h-[2.4em] font-mono text-label uppercase text-faint sm:min-h-0">{g.label}</span>
        <span
          aria-hidden="true"
          className="mt-[2px] h-[7px] w-[7px] flex-none rounded-full"
          style={{ background: tone.led }}
        />
      </dt>
      <dd className="mt-2 font-display text-[1.75rem] font-bold leading-[1.05] tracking-[-0.02em] text-ink tnum">
        <span className="sr-only">{final}</span>
        <span aria-hidden="true">{shown}</span>
      </dd>
      <dd className="mt-1.5 flex flex-1 flex-col">
        <span className="font-mono text-[11px] text-muted text-balance">{g.sub}</span>
        {/* Riel: 22 ticks de 2 px; encendido = scaleY .7→1 + capa de color por opacity.
            Ancho = el de la celda, tope 128 px (22 × 2 + 21 × 4): con lugar, separación de 4 px
            como siempre; en celdas más angostas (≤ 330 px de viewport) la separación se achica
            y el riel nunca cruza el divisor ni se recorta en el borde de la placa. */}
        <span aria-hidden="true" className="mt-auto flex w-full max-w-[128px] items-end justify-between pt-3">
          {Array.from({ length: TICKS }, (_, i) => {
            const on = active && i < lit
            const delay = reduced ? '0ms' : `${i * 45 + 300}ms`
            return (
              <span
                key={i}
                className="relative h-[10px] w-[2px] flex-none origin-bottom rounded-[1px] transition-transform duration-300"
                style={{
                  background: 'var(--color-surface-3)',
                  transform: on ? 'scaleY(1)' : 'scaleY(0.7)',
                  transitionDelay: delay,
                }}
              >
                <span
                  className="absolute inset-0 rounded-[inherit] transition-opacity duration-300"
                  style={{ background: tone.tick, opacity: on ? 1 : 0, transitionDelay: delay }}
                />
              </span>
            )
          })}
        </span>
      </dd>
    </div>
  )
}

export default function InstrumentBand() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <section id="proof" aria-labelledby="proof-title" className={band}>
      <div className={`${shell} py-16 md:py-20`}>
        <Reveal className="grid gap-5 md:grid-cols-12 md:items-end md:gap-6">
          {/* Una oración por línea: el corte cae entre "…simulated." y "These numbers…". */}
          <SectionHead
            id="proof-title"
            eyebrow={t.eyebrow}
            title={<Sentences text={t.title} />}
            className="md:col-span-7"
          />
          <p className="max-w-[46ch] text-small text-muted md:col-span-5 md:pb-1">{t.sub(PROOF.units, t.asOf)}</p>
        </Reveal>

        <Reveal delay={0.08} className="mt-10">
          {/* La placa de instrumentos (= Cluster de Foundation, como <dl>): una sola placa
              blanca con divisores hairline vía gap-px. */}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line-strong bg-line lg:grid-cols-4">
            {/* Key por posición, no por label: EN y ES tienen el mismo orden y los mismos
                valores, así cambiar de idioma no remonta los gauges ni repite el count-up. */}
            {t.gauges.map((g, i) => (
              <ProofGauge key={i} g={g} />
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  )
}
