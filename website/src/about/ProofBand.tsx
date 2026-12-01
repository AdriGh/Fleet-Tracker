// Números (spec §13.2): banda blanca con la placa de instrumentos clara (4 gauges) y la
// fecha del corte ("Snapshot: {PROOF.asOf}"). PROOF es la única fuente de los números.
//
// Gauge local (§0.2): mismo look y lógica que `Gauge` de home/instrument.tsx (TONES y
// useCountUp se importan de ahí) con tres cambios para el mobile 2×2 y la accesibilidad:
//   - la label puede ir en 2 líneas (la de Foundation trunca "UNITS IN PRODUC…" a 390 px) y
//     reserva esas 2 líneas en angosto, así los valores de una fila quedan alineados;
//   - el sub se balancea (`140 trucks · / 290 trailers`, nunca una palabra huérfana);
//   - semántica <dl> (label = dt; valor y sub = dd): el lector de pantalla lee el valor final,
//     nunca un número a mitad del count-up.
// Reducido: valores finales y ticks encendidos, sin count-up ni transición.
import { useRef } from 'react'
import { useInView } from 'motion/react'
import Reveal from '../components/Reveal'
import { useReducedEffects } from '../components/effects'
import { useCopy } from '../components/i18n'
import { PROOF } from '../config'
import { TONES, useCountUp, type Tone } from '../home/instrument'
import { band, shell } from '../ui'

const TICKS = 22
/** Espacio duro antes del punto medio: si el sub parte, parte DESPUÉS del "·". */
const NBSP = '\u00a0'

type GaugeData = {
  label: string
  countTo?: number
  decimals?: number
  suffix?: string
  value?: string
  sub: string
  tone: Tone
  progress: number
}

const EN = {
  snapshot: `Snapshot: ${PROOF.asOf.en}`,
  gauges: [
    {
      label: 'Units in production',
      countTo: PROOF.units,
      sub: `${PROOF.trucks} trucks${NBSP}· ${PROOF.trailers} trailers`,
      tone: 'info',
      progress: 0.78,
    },
    { label: 'Terminals', countTo: PROOF.terminals, sub: 'one live dashboard', tone: 'neutral', progress: 0.36 },
    {
      label: 'Invoice scan',
      value: `~${PROOF.scanSeconds} s`,
      sub: 'the bar for everything else',
      tone: 'accent',
      progress: 0.14,
    },
    {
      label: 'Fleet safe',
      countTo: PROOF.fleetSafePct,
      decimals: 1,
      suffix: '%',
      sub: 'and climbing',
      tone: 'ok',
      progress: 0.94,
    },
  ] satisfies GaugeData[],
}
const ES: typeof EN = {
  snapshot: `Corte: ${PROOF.asOf.es}`,
  gauges: [
    {
      label: 'Unidades en producción',
      countTo: PROOF.units,
      sub: `${PROOF.trucks} tractores${NBSP}· ${PROOF.trailers} tráilers`,
      tone: 'info',
      progress: 0.78,
    },
    { label: 'Terminales', countTo: PROOF.terminals, sub: 'un solo tablero en vivo', tone: 'neutral', progress: 0.36 },
    {
      label: 'Escaneo de factura',
      value: `~${PROOF.scanSeconds} s`,
      sub: 'la vara para todo lo demás',
      tone: 'accent',
      progress: 0.14,
    },
    {
      label: 'Flota segura',
      countTo: PROOF.fleetSafePct,
      decimals: 1,
      suffix: '%',
      sub: 'y subiendo',
      tone: 'ok',
      progress: 0.94,
    },
  ],
}

// Formato US en ambos idiomas (§8.1). Un formateador por cantidad de decimales: el count-up
// llama a fmtNum en cada frame.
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
  const n = useCountUp(g.countTo ?? 0, active && !reduced)
  const final = g.countTo != null ? fmtNum(g.countTo, decimals) + suffix : (g.value ?? '')
  const shown = g.countTo != null ? fmtNum(reduced ? g.countTo : n, decimals) + suffix : final
  const lit = Math.round(Math.min(1, Math.max(0, g.progress)) * TICKS)

  return (
    <div ref={ref} className="flex min-w-0 flex-col bg-panel px-5 pb-3.5 pt-4">
      <dt className="flex items-start justify-between gap-2">
        <span className="min-h-[2.4em] font-mono text-label uppercase text-faint sm:min-h-0">{g.label}</span>
        <span aria-hidden="true" className="mt-[2px] h-[7px] w-[7px] flex-none rounded-full" style={{ background: tone.led }} />
      </dt>
      <dd className="mt-2 font-display text-[1.75rem] font-bold leading-[1.05] tracking-[-0.02em] text-ink tnum">
        <span className="sr-only">{final}</span>
        <span aria-hidden="true">{shown}</span>
      </dd>
      <dd className="mt-1.5 flex flex-1 flex-col">
        <span className="font-mono text-[11px] text-muted [text-wrap:balance]">{g.sub}</span>
        {/* Riel: 22 ticks de 2 px; encendido = scaleY .7→1 + capa de color por opacity. Hasta
            128 px (4 px entre ticks) y se encoge con la celda (≤330 px no desborda). */}
        <span aria-hidden="true" className="mt-auto flex w-full max-w-[128px] items-end justify-between pt-3">
          {Array.from({ length: TICKS }, (_, i) => {
            const on = active && i < lit
            const delay = reduced ? '0ms' : `${i * 45 + 300}ms`
            return (
              <span
                key={i}
                className="relative h-[10px] w-[2px] flex-none origin-bottom rounded-[1px] transition-transform duration-300"
                style={{ background: 'var(--color-surface-3)', transform: on ? 'scaleY(1)' : 'scaleY(0.7)', transitionDelay: delay }}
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

export default function ProofBand() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <div className={band}>
      <Reveal className={`${shell} py-12 md:py-16`}>
        <figure>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line-strong bg-line lg:grid-cols-4">
            {/* key por posición (no por la label traducida): EN↔ES no remonta ni repite el count-up. */}
            {t.gauges.map((g, i) => (
              <ProofGauge key={i} g={g} />
            ))}
          </dl>
          <figcaption className="mt-3 text-right font-mono text-[11px] text-faint">{t.snapshot}</figcaption>
        </figure>
      </Reveal>
    </div>
  )
}
