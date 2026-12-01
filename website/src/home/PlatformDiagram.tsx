// Integraciones (spec §9.5): "Runs on the ELD you already pay for."
// Banda blanca. Desktop (≥1024): diagrama en coordenadas de un viewBox 1160×560
//   - SVG (role="img" + descripción completa): paths 1.25 `line-heavy` que se dibujan
//     con pathLength al entrar y beads SMIL finitos (repeatCount="3"). Un solo cable
//     rojo: OEM reefer telematics → hub → "Work orders open themselves" (path y bead brand).
//   - Chips, hub y textos en HTML posicionado con las MISMAS coordenadas (unidades
//     `--u` = 100cqw / 1160): el copy EN/ES envuelve dentro de los 222 de ancho del chip
//     (el texto SVG no envuelve y "Costo por unidad, listo para tu contabilidad" no entra
//     en una línea) y las entradas son <button> reales: foco visible nativo, Enter/Espacio.
//   - Hover/foco en una entrada: sus paths pasan a ink 1.5, los demás paths se atenúan
//     (los chips no: su texto mantiene AA), se reinician sus beads y las salidas que
//     alimenta reciben contorno ink 1 px. Todos los chips miden lo mismo (columnas parejas).
// Mobile/tablet (<1024): chips apilados con flechas `control`; reefer y su salida con borde brand.
// Efectos reducidos: diagrama dibujado y estático, sin beads.
import { Fragment, useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { m, useInView } from 'motion/react'
import { ArrowDown, ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { RigsmithMark } from '../components/Logo'
import { SectionHead } from '../components/SectionHead'
import { useReducedEffects } from '../components/effects'
import { LangLink, useCopy } from '../components/i18n'
import { EASE } from '../lib/motion'
import { band, link, section, shell } from '../ui'

type Chip = { title: string; sub: string }

const EN = {
  eyebrow: 'INTEGRATIONS',
  title: 'Runs on the ELD you already pay for.',
  sub: 'No new hardware, no rip-and-replace. Adapters read the telematics you already have into one record per unit, and the shop works from that record.',
  inputs: [
    { title: 'Your ELD / telematics', sub: 'odometer · DVIR · engine faults' },
    { title: 'OEM reefer telematics', sub: 'temps · alarms · fault codes' },
    { title: 'Shop invoices', sub: 'PDF or photo · AI-scanned' },
    { title: 'Your parts room', sub: 'bins · on hand · reorder points' },
  ] as Chip[],
  hub: 'ONE RECORD PER UNIT',
  outputs: [
    { title: 'Work orders open themselves', sub: 'from reefer faults' },
    { title: 'Defect → work order in one click', sub: 'DVIR defects, prefilled' },
    { title: 'PM on real mileage', sub: 'no manual meter entry' },
    { title: 'Cost per unit, ready for your books', sub: 'reports · CSV export' },
  ] as Chip[],
  note: 'Running an ELD we haven’t met yet? The adapter framework was built for exactly that.',
  link: 'Explore integrations',
  feeds: 'Feeds:',
  figure:
    'Integrations diagram. Four sources feed Rigsmith, one record per unit. Your ELD / telematics (odometer · DVIR · engine faults) feeds three results: Defect → work order in one click, PM on real mileage, and Cost per unit, ready for your books. OEM reefer telematics (temps · alarms · fault codes) feeds Work orders open themselves, from reefer faults. Shop invoices (PDF or photo · AI-scanned) and Your parts room (bins · on hand · reorder points) feed Cost per unit, ready for your books, with reports and CSV export.',
}

const ES: typeof EN = {
  eyebrow: 'INTEGRACIONES',
  title: 'Corre sobre el ELD que ya pagas.',
  sub: 'Sin hardware nuevo y sin cambiarlo todo. Los adaptadores leen la telemática que ya tienes en un solo registro por unidad, y el taller trabaja sobre ese registro.',
  inputs: [
    { title: 'Tu ELD / telemática', sub: 'odómetro · DVIR · fallas de motor' },
    { title: 'Telemática OEM del reefer', sub: 'temperaturas · alarmas · códigos de falla' },
    { title: 'Facturas del taller', sub: 'PDF o foto · escaneo con IA' },
    { title: 'Tu cuarto de partes', sub: 'ubicaciones · existencias · reorden' },
  ],
  hub: 'UN REGISTRO POR UNIDAD',
  outputs: [
    { title: 'Órdenes que se abren solas', sub: 'desde fallas del reefer' },
    { title: 'Defecto → orden en un clic', sub: 'defectos del DVIR, prellenados' },
    { title: 'PM con millaje real', sub: 'sin capturar odómetros' },
    { title: 'Costo por unidad, listo para tu contabilidad', sub: 'reportes · CSV' },
  ],
  note: '¿Tu ELD no está en la lista? El framework de adaptadores se hizo justo para eso.',
  link: 'Ver integraciones',
  feeds: 'Alimenta:',
  figure:
    'Diagrama de integraciones. Cuatro fuentes alimentan a Rigsmith, un registro por unidad. Tu ELD / telemática (odómetro · DVIR · fallas de motor) alimenta tres resultados: Defecto → orden en un clic, PM con millaje real y Costo por unidad, listo para tu contabilidad. La telemática OEM del reefer (temperaturas · alarmas · códigos de falla) alimenta Órdenes que se abren solas, desde fallas del reefer. Las facturas del taller (PDF o foto · escaneo con IA) y tu cuarto de partes (ubicaciones · existencias · reorden) alimentan Costo por unidad, listo para tu contabilidad, con reportes y CSV.',
}

// ---------- Geometría (viewBox 1160 × 560; spec §9.5) ----------
const VB_W = 1160
const VB_H = 560
const IN_X = 30
const OUT_X = 908
const CHIP_W = 222
const HUB = { x: 480, y: 200, w: 200, h: 160 }
const IN_Y = [100, 220, 340, 460]
const IN_T = [250, 270, 290, 310]
const OUT_Y = [100, 220, 340, 460]
const OUT_S = [250, 270, 290, 310]

function inPath(i: number) {
  return `M 252 ${IN_Y[i]} C 370 ${IN_Y[i]}, 380 ${IN_T[i]}, 476 ${IN_T[i]}`
}
function outPath(j: number) {
  return `M 684 ${OUT_S[j]} C 790 ${OUT_S[j]}, 800 ${OUT_Y[j]}, 906 ${OUT_Y[j]}`
}

// Qué salidas alimenta cada entrada: ELD → Defect→WO, PM, Cost · Reefer → WO solas ·
// Facturas → Cost · Cuarto de partes → Cost.
const FEEDS: number[][] = [[1, 2, 3], [0], [3], [3]]
const RED_IN = 1
const RED_OUT = 0
const ROUTES = FEEDS.flatMap((outs, i) => outs.map((j) => ({ i, j })))

// ---------- Beads: un ciclo de alertas por ruta (entrada → hub → salida) ----------
// Recorren entrada + cruce oculto bajo el hub + salida a velocidad constante; todas las
// rutas comparten el período, así un bead del ELD entra al hub y salen tres.
const PERIOD = 3.2 // s por ciclo (3 ciclos, finito)
const SPEED = 320 // unidades de viewBox por segundo
const FADE_IN = 0.12 // s
const FADE_OUT = 0.2 // s
const START = [0.35, 0, 0.7, 1.05] // s de desfase por entrada (el cable rojo arranca primero)
const DRAW_IN = 0.9 // s que tarda cada path en dibujarse

type Pt = readonly [number, number]
function cubicLength(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 48): number {
  let len = 0
  let px = p0[0]
  let py = p0[1]
  for (let k = 1; k <= steps; k++) {
    const t = k / steps
    const u = 1 - t
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0]
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
    len += Math.hypot(x - px, y - py)
    px = x
    py = y
  }
  return len
}

const BEADS = ROUTES.map(({ i, j }) => {
  const length =
    cubicLength([252, IN_Y[i]], [370, IN_Y[i]], [380, IN_T[i]], [476, IN_T[i]]) +
    Math.hypot(684 - 476, OUT_S[j] - IN_T[i]) +
    cubicLength([684, OUT_S[j]], [790, OUT_S[j]], [800, OUT_Y[j]], [906, OUT_Y[j]])
  const f = Math.min(0.95, length / SPEED / PERIOD) // fracción del período en movimiento
  const a = FADE_IN / PERIOD
  const b = FADE_OUT / PERIOD
  const k = (n: number) => n.toFixed(4)
  return {
    i,
    j,
    red: i === RED_IN && j === RED_OUT,
    d: `${inPath(i)} L 684 ${OUT_S[j]} C 790 ${OUT_S[j]}, 800 ${OUT_Y[j]}, 906 ${OUT_Y[j]}`,
    motionTimes: `0;${k(f)};1`,
    fadeTimes: `0;${k(a)};${k(f - b)};${k(f)};1`,
  }
})

// Medidas en unidades del viewBox → CSS (escala con el ancho del diagrama).
const u = (n: number) => `calc(var(--u) * ${n})`
const pctX = (x: number) => `${(x / VB_W) * 100}%`
const pctY = (y: number) => `${(y / VB_H) * 100}%`
const CHIP_TITLE: CSSProperties = { fontSize: `max(12px, ${u(13.5)})`, lineHeight: 1.25, textWrap: 'balance' }
const CHIP_SUB: CSSProperties = { fontSize: `max(9.5px, ${u(10)})`, lineHeight: 1.35, marginTop: u(3), textWrap: 'balance' }
// Todos los chips (entradas y salidas) miden lo mismo: el alto del chip más alto del copy
// (título en 2 líneas + sub, o título + sub en 2 líneas; en 1024 la letra mínima de 12 px
// manda) con el contenido centrado. Las dos columnas quedan parejas en EN y ES.
const chipBox = (x: number, y: number): CSSProperties => ({
  left: pctX(x),
  top: pctY(y),
  width: pctX(CHIP_W),
  minHeight: `max(64px, ${u(74)})`,
  padding: `${u(10)} ${u(12)}`,
  borderRadius: u(12),
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
})

/** "work order(s)" es un compuesto: nunca se parte en "work / order". Va con espacio duro
 *  (U+00A0) y no con un span nowrap: con un span, el balance de Chrome corta después de la
 *  flecha ("Defect → / work order in one click"); con U+00A0 da "Defect → work order / in one click". */
function Title({ text }: { text: string }) {
  return <>{text.replace(/\b(work) (orders?)\b/gi, '$1\u00a0$2')}</>
}

/** "a · b · c": segmentos que no se parten; el "·" cierra la línea, nunca la abre. */
function Dots({ text }: { text: string }) {
  const parts = text.split(' · ')
  if (parts.length < 2) return <>{text}</>
  return (
    <>
      {parts.map((p, i) => {
        const last = i === parts.length - 1
        return (
          <Fragment key={p}>
            <span className="whitespace-nowrap">{last ? p : `${p}\u00a0·`}</span>
            {last ? null : ' '}
          </Fragment>
        )
      })}
    </>
  )
}

type AnimEl = SVGElement & { beginElement?: () => void; beginElementAt?: (offset: number) => void }

export default function PlatformDiagram() {
  const t = useCopy({ en: EN, es: ES })
  const reduced = useReducedEffects()
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const stageRef = useRef<HTMLDivElement>(null)
  const inView = useInView(stageRef, { once: true, amount: 0.35 })
  const drawn = inView || reduced

  // Entrada activa: hover (mouse) tiene prioridad sobre foco.
  const [hovered, setHovered] = useState<number | null>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const active = hovered ?? focused

  // Animaciones SMIL por ruta: [animateMotion, animate opacity].
  const anims = useRef<Array<Array<AnimEl | null>>>(BEADS.map(() => [null, null]))
  const setAnim = useCallback(
    (r: number, k: number) => (el: SVGElement | null) => {
      anims.current[r][k] = el as AnimEl | null
    },
    [],
  )

  const begin = useCallback((input: number | null, offset?: number) => {
    BEADS.forEach((b, r) => {
      if (input !== null && b.i !== input) return
      for (const el of anims.current[r]) {
        try {
          if (offset == null) el?.beginElement?.()
          else el?.beginElementAt?.(offset + START[b.i])
        } catch {
          /* SMIL no disponible: el diagrama queda estático */
        }
      }
    })
  }, [])

  // Primera vez en vista: los paths se dibujan y después arrancan los beads (3 ciclos).
  useEffect(() => {
    if (!inView || reduced) return
    begin(null, DRAW_IN + 0.5)
  }, [inView, reduced, begin])

  const activate = (i: number) => {
    if (!reduced && drawn) begin(i)
  }

  const inputOn = (i: number) => active === null || active === i
  const outputOn = (j: number) => active === null || FEEDS[active].includes(j)

  return (
    <section id="platform" aria-labelledby="platform-title" className={`${band} ${section}`}>
      <div className={shell}>
        <Reveal>
          <SectionHead id="platform-title" eyebrow={t.eyebrow} title={t.title} sub={t.sub} className="max-w-[720px]" />
        </Reveal>

        {/* ---------- Desktop: diagrama ---------- */}
        <Reveal delay={0.08} className="mt-6 hidden lg:block">
          <div className="@container">
            <div
              ref={stageRef}
              className="relative aspect-[1160/560]"
              style={{ '--u': `calc(100cqw / ${VB_W})` } as CSSProperties}
            >
              <svg
                viewBox={`0 0 ${VB_W} ${VB_H}`}
                className="absolute inset-0 h-full w-full overflow-visible"
                role="img"
                aria-label={t.figure}
              >
                {/* Paths base: entradas y salidas (el cable rojo siempre en brand). */}
                {/* La atenuación va en un <g> propio: motion solo maneja el pathLength del path. */}
                {IN_Y.map((_, i) => (
                  <g key={`in${i}`} className="transition-opacity duration-200" style={{ opacity: inputOn(i) ? 1 : 0.35 }}>
                    <m.path
                      d={inPath(i)}
                      fill="none"
                      stroke={i === RED_IN ? 'var(--color-brand)' : 'var(--color-line-heavy)'}
                      strokeWidth={1.25}
                      strokeLinecap="round"
                      initial={reduced ? false : { pathLength: 0 }}
                      animate={{ pathLength: drawn ? 1 : 0 }}
                      transition={reduced ? { duration: 0 } : { duration: DRAW_IN, delay: i * 0.08, ease: EASE.outSoft }}
                    />
                  </g>
                ))}
                {OUT_Y.map((_, j) => (
                  <g key={`out${j}`} className="transition-opacity duration-200" style={{ opacity: outputOn(j) ? 1 : 0.35 }}>
                    <m.path
                      d={outPath(j)}
                      fill="none"
                      stroke={j === RED_OUT ? 'var(--color-brand)' : 'var(--color-line-heavy)'}
                      strokeWidth={1.25}
                      strokeLinecap="round"
                      initial={reduced ? false : { pathLength: 0 }}
                      animate={{ pathLength: drawn ? 1 : 0 }}
                      transition={
                        reduced ? { duration: 0 } : { duration: DRAW_IN, delay: 0.4 + j * 0.08, ease: EASE.outSoft }
                      }
                    />
                  </g>
                ))}

                {/* Resaltado de la ruta activa: ink 1.5 (el cable rojo, brand 1.75). Solo opacity. */}
                {IN_Y.map((_, i) => (
                  <path
                    key={`hin${i}`}
                    d={inPath(i)}
                    fill="none"
                    stroke={i === RED_IN ? 'var(--color-brand)' : 'var(--color-ink)'}
                    strokeWidth={i === RED_IN ? 1.75 : 1.5}
                    strokeLinecap="round"
                    className="transition-opacity duration-150"
                    style={{ opacity: active === i ? 1 : 0 }}
                  />
                ))}
                {OUT_Y.map((_, j) => (
                  <path
                    key={`hout${j}`}
                    d={outPath(j)}
                    fill="none"
                    stroke={j === RED_OUT ? 'var(--color-brand)' : 'var(--color-ink)'}
                    strokeWidth={j === RED_OUT ? 1.75 : 1.5}
                    strokeLinecap="round"
                    className="transition-opacity duration-150"
                    style={{ opacity: active !== null && FEEDS[active].includes(j) ? 1 : 0 }}
                  />
                ))}

                {/* Beads (debajo del hub HTML: cruzan el hub ocultos). Opacity 0 fuera de su ciclo. */}
                {!reduced &&
                  BEADS.map((b, r) => (
                    <circle
                      key={`bead${r}`}
                      r={3}
                      fill={b.red ? 'var(--color-brand)' : 'var(--color-ink)'}
                      opacity={0}
                    >
                      <animateMotion
                        ref={setAnim(r, 0)}
                        path={b.d}
                        begin="indefinite"
                        dur={`${PERIOD}s`}
                        repeatCount="3"
                        fill="remove"
                        calcMode="linear"
                        keyPoints="0;1;1"
                        keyTimes={b.motionTimes}
                      />
                      <animate
                        ref={setAnim(r, 1)}
                        attributeName="opacity"
                        begin="indefinite"
                        dur={`${PERIOD}s`}
                        repeatCount="3"
                        fill="remove"
                        values="0;1;1;0;0"
                        keyTimes={b.fadeTimes}
                      />
                    </circle>
                  ))}
              </svg>

              {/* Entradas: botones reales sobre el dibujo. */}
              {t.inputs.map((c, i) => {
                const red = i === RED_IN
                const on = active === i
                return (
                  <button
                    key={`chip-in-${i}`}
                    type="button"
                    aria-describedby={`${uid}-feeds-${i}`}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== 'mouse') return
                      setHovered(i)
                      activate(i)
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') setHovered(null)
                    }}
                    onFocus={() => {
                      setFocused(i)
                      if (hovered === null) activate(i)
                    }}
                    onBlur={() => setFocused(null)}
                    onClick={(e) => {
                      // Táctil/Safari no enfocan el botón al tocarlo: el resaltado queda fijo hasta tocar fuera.
                      e.currentTarget.focus()
                      activate(i)
                    }}
                    className={`absolute -translate-y-1/2 cursor-pointer border bg-surface text-left transition-[border-color,box-shadow] duration-150 ${
                      on ? (red ? 'border-brand shadow-plate' : 'border-ink shadow-plate') : 'border-line-strong hover:border-control'
                    }`}
                    style={chipBox(IN_X, IN_Y[i])}
                  >
                    <span className="block font-semibold text-ink" style={CHIP_TITLE}>
                      <Title text={c.title} />
                    </span>
                    <span className="sr-only">: </span>
                    <span className="block font-mono text-faint" style={CHIP_SUB}>
                      <Dots text={c.sub} />
                    </span>
                  </button>
                )
              })}
              {t.inputs.map((_, i) => (
                <span key={`feeds-${i}`} id={`${uid}-feeds-${i}`} hidden>
                  {`${t.feeds} ${FEEDS[i].map((j) => t.outputs[j].title).join('; ')}.`}
                </span>
              ))}

              {/* Hub: un registro por unidad (decorativo para AT: lo describe el role="img"). */}
              <div
                aria-hidden="true"
                className="absolute flex flex-col items-center justify-center border-[1.5px] border-control bg-surface text-center"
                style={{
                  left: pctX(HUB.x),
                  top: pctY(HUB.y),
                  width: pctX(HUB.w),
                  height: pctY(HUB.h),
                  borderRadius: u(18),
                  gap: u(2),
                }}
              >
                <RigsmithMark className="h-auto w-[calc(var(--u)*64)]" />
                <span
                  className="font-display font-bold tracking-[-0.02em] text-ink"
                  style={{ fontSize: `max(15px, ${u(19)})`, lineHeight: 1.1, marginTop: u(4) }}
                >
                  Rigsmith
                </span>
                <span
                  className="font-mono uppercase tracking-[0.16em] text-faint"
                  style={{ fontSize: `max(9px, ${u(9.5)})`, lineHeight: 1.3, marginTop: u(4) }}
                >
                  {t.hub}
                </span>
              </div>

              {/* Salidas (decorativas para AT: las describe el role="img" y el "Feeds:" de cada entrada).
                  Las que alimenta la entrada activa reciben contorno; las demás NO se atenúan
                  (su texto mantiene el contraste AA): la ruta ya la marcan los paths. */}
              {t.outputs.map((c, j) => {
                const fed = active !== null && FEEDS[active].includes(j)
                const red = j === RED_OUT
                return (
                  <div
                    key={`chip-out-${j}`}
                    aria-hidden="true"
                    className={`absolute -translate-y-1/2 border bg-surface transition-[border-color,box-shadow] duration-200 ${
                      fed ? (red && active === RED_IN ? 'border-brand shadow-plate' : 'border-ink shadow-plate') : 'border-line-strong'
                    }`}
                    style={chipBox(OUT_X, OUT_Y[j])}
                  >
                    <span className="block font-semibold text-ink" style={CHIP_TITLE}>
                      <Title text={c.title} />
                    </span>
                    <span className="block font-mono text-faint" style={CHIP_SUB}>
                      <Dots text={c.sub} />
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </Reveal>

        {/* ---------- Mobile/tablet: apilado ---------- */}
        <Reveal delay={0.08} className="mt-10 lg:hidden">
          <ul role="list" className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
            {t.inputs.map((c, i) => (
              <li
                key={`m-in-${i}`}
                className={`rounded-[12px] border bg-surface px-4 py-3 ${i === RED_IN ? 'border-brand' : 'border-line-strong'}`}
              >
                <p className="text-[13.5px] font-semibold leading-snug text-ink">
                  <Title text={c.title} />
                </p>
                <p className="mt-0.5 font-mono text-[10.5px] tracking-[0.02em] text-faint">
                  <Dots text={c.sub} />
                </p>
                <p className="sr-only">{`${t.feeds} ${FEEDS[i].map((j) => t.outputs[j].title).join('; ')}.`}</p>
              </li>
            ))}
          </ul>
          <ArrowDown aria-hidden="true" size={18} className="mx-auto my-3 block text-control" />
          <div className="rounded-card border-[1.5px] border-control bg-surface px-5 py-4 text-center">
            <p className="font-display text-lg font-bold tracking-[-0.02em] text-ink">Rigsmith</p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-faint">{t.hub}</p>
          </div>
          <ArrowDown aria-hidden="true" size={18} className="mx-auto my-3 block text-control" />
          <ul role="list" className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
            {t.outputs.map((c, j) => (
              <li
                key={`m-out-${j}`}
                className={`rounded-[12px] border bg-surface px-4 py-3 ${j === RED_OUT ? 'border-brand' : 'border-line-strong'}`}
              >
                <p className="text-[13.5px] font-semibold leading-snug text-ink">
                  <Title text={c.title} />
                </p>
                <p className="mt-0.5 font-mono text-[10.5px] tracking-[0.02em] text-faint">
                  <Dots text={c.sub} />
                </p>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={0.12} className="mt-8 flex flex-col gap-2 md:mt-10 md:flex-row md:items-center md:justify-between md:gap-6 lg:mt-0">
          <p className="max-w-[62ch] text-small text-muted">{t.note}</p>
          <LangLink
            to="/features#integrations"
            className={`${link} inline-flex min-h-11 flex-none items-center gap-1.5 self-start text-small md:self-auto`}
          >
            {t.link}
            <ArrowRight aria-hidden="true" size={14} weight="bold" />
          </LangLink>
        </Reveal>
      </div>
    </section>
  )
}
