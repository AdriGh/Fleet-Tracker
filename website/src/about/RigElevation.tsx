// "The whole rig, one record." (spec §13.3, id="rig"). Plano de taller: el rig en línea de
// acero (RigArt) + tres callouts con leader `control` 1 px y labels mono 11 con halo blanco.
// El de la unidad reefer va en brand-deep con una nube de revisión `brand` (la única zona roja).
//   ≥ md: callouts con leader + repisa (la repisa es el borde del label HTML: siempre mide lo
//         que mide el texto, a cualquier escala del dibujo).
//   < md: dibujo a ancho completo (recortado al rig) con globos ①②③ y los callouts como
//         lista numerada debajo. Sin scroll horizontal.
// A11y: el dibujo es role="img" con un resumen de los 3 registros; la lista <ol> es la lista
// espejo (visible en mobile, sr-only desde md). Labels y globos son aria-hidden (duplicados).
// Movimiento: al entrar (una vez) cada callout "golpea" (Strike, 120 ms, escalonado) y la nube
// se sella al final. Reducido: todo visible desde el primer cuadro, sin animar.
import { useRef } from 'react'
import { m, useInView } from 'motion/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { useReducedEffects } from '../components/effects'
import { useCopy } from '../components/i18n'
import { DUR, EASE } from '../lib/motion'
import { section, shell } from '../ui'
import { revisionCloud } from './cloud'
import { ANCHORS, GROUND_Y, REEFER_BOX, RigArt, VB, VB_MOBILE } from './RigArt'

// Registros con espacios duros (\u00a0): si la lista mobile parte una línea, nunca separa
// "→ WO-…", el número de su unidad ni el paréntesis "(opened itself)".
type Callout = { part: string; record: string }
type Copy = { title: string; sub: string; summary: string; brakes: Callout; engine: Callout; reefer: Callout }

const EN: Copy = {
  title: 'The whole rig, one record.',
  sub: 'Every part that can fail has a record behind it.',
  summary:
    'Side elevation of a tractor and a reefer trailer, with three records: drive-axle brakes, DVIR defect at 06:42, work order WO-1201; engine, PM-A due in 1,600 miles; reefer unit, temperature deviation, work order WO-2041 opened itself.',
  brakes: { part: 'Drive-axle brakes', record: 'DVIR defect 06:42 →\u00a0WO-1201' },
  engine: { part: 'Engine', record: 'PM-A due in 1,600\u00a0mi' },
  reefer: { part: 'Reefer unit', record: 'Temp deviation →\u00a0WO-2041 (opened\u00a0itself)' },
}
const ES: typeof EN = {
  title: 'Todo el equipo, un solo registro.',
  sub: 'Cada pieza que puede fallar tiene un registro detrás.',
  summary:
    'Vista lateral de un tractor y un tráiler reefer, con tres registros: frenos del eje motriz, defecto DVIR a las 06:42, orden de trabajo WO-1201; motor, PM-A en 1,600 millas; unidad reefer, desvío de temperatura, orden de trabajo WO-2041 que se abrió sola.',
  brakes: { part: 'Frenos del eje motriz', record: 'Defecto DVIR 06:42 →\u00a0WO-1201' },
  engine: { part: 'Motor', record: 'PM-A en 1,600\u00a0mi' },
  reefer: { part: 'Unidad reefer', record: 'Desvío de temperatura →\u00a0WO-2041 (se\u00a0abrió\u00a0sola)' },
}

// ---- Geometría de las anotaciones (coordenadas del viewBox) -------------------------------
// Nube: 4 festones arriba/abajo y 8 a los lados => hay cúspide justo en el centro de cada lado,
// y de ahí nacen los leaders (una cúspide es donde el contorno toca el rectángulo).
const CLOUD = revisionCloud(
  REEFER_BOX.x - 6,
  REEFER_BOX.y - 7,
  REEFER_BOX.x + REEFER_BOX.w + 8,
  REEFER_BOX.y + REEFER_BOX.h + 7,
  { across: 4, down: 8, k: 1.3 },
)
const CLOUD_TOP = CLOUD.cusps.top[2]
const CLOUD_RIGHT = CLOUD.cusps.right[4]

/** Repisas (desktop): arriba la del reefer; abajo, sobre la misma línea, motor y frenos. Cada
 *  label de 2 líneas pide ~56 unidades a 768 px (~0.67 px/unidad): de 0 a SHELF_TOP y de
 *  SHELF_BOTTOM al borde inferior del viewBox (VB.h = GROUND_Y + 14 + 56). */
const SHELF_TOP = 56
const SHELF_BOTTOM = GROUND_Y + 14

/** Globos (mobile), centros. */
const BALLOON = {
  brakes: { x: ANCHORS.brakes.x, y: GROUND_Y + 32 },
  engine: { x: ANCHORS.engineMobile.x, y: ANCHORS.engineMobile.y - 46 },
  reefer: { x: 400, y: CLOUD_RIGHT.y },
}

type Box = { x: number; y: number; w: number; h: number }
const at = (p: { x: number; y: number }, vb: Box) => ({
  left: `${((p.x - vb.x) / vb.w) * 100}%`,
  top: `${((p.y - vb.y) / vb.h) * 100}%`,
})

// Halo blanco detrás del texto (por si una línea del dibujo pasa cerca).
const HALO = '[text-shadow:0_0_2px_var(--color-surface),0_0_2px_var(--color-surface),0_0_4px_var(--color-surface)]'

type Pose = { opacity: number; y?: number; scale?: number }

/** Strike (§6.2): opacity 0→1 (+ y/scale opcionales), 120 ms ease-strike, escalonado por `i`.
 *  i = 3 es el sello de la nube (220 ms). Reducido: estado final sin animar. */
function strikeProps(show: boolean, reduced: boolean, i: number, from: { y?: number; scale?: number } = {}) {
  const start: Pose = { opacity: 0 }
  const end: Pose = { opacity: 1 }
  if (from.y !== undefined) {
    start.y = from.y
    end.y = 0
  }
  if (from.scale !== undefined) {
    start.scale = from.scale
    end.scale = 1
  }
  return {
    initial: reduced ? false : start,
    animate: show ? end : undefined,
    transition: reduced
      ? { duration: 0 }
      : { duration: i >= 3 ? DUR.mid : DUR.strike, ease: EASE.strike, delay: 0.15 + i * 0.14 },
  }
}

function Balloon({ n, hot = false }: { n: number; hot?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-5 w-5 flex-none items-center justify-center rounded-full border bg-surface font-mono text-[11px] font-medium leading-none tnum ${
        hot ? 'border-brand text-brand-deep' : 'border-control text-ink'
      }`}
    >
      {n}
    </span>
  )
}

/** Label de callout (desktop): parte + registro sobre/bajo su repisa. */
function Label({
  c,
  place,
  hot = false,
}: {
  c: Callout
  place: 'above' | 'below-left' | 'below-right'
  hot?: boolean
}) {
  const shelf =
    place === 'above'
      ? `border-b pb-1.5 ${hot ? 'border-brand-deep' : 'border-control'}`
      : `border-t pt-1.5 ${hot ? 'border-brand-deep' : 'border-control'}`
  return (
    <div className={`whitespace-nowrap font-mono ${HALO} ${shelf} ${place === 'below-right' ? 'text-right' : ''}`}>
      <span className={`block text-label uppercase ${hot ? 'text-brand-deep' : 'text-faint'}`}>{c.part}</span>
      <span className={`mt-1 block text-[11px] leading-[1.35] ${hot ? 'text-brand-deep' : 'text-ink'}`}>{c.record}</span>
    </div>
  )
}

export default function RigElevation() {
  const t = useCopy({ en: EN, es: ES })
  const reduced = useReducedEffects()
  const fig = useRef<HTMLElement>(null)
  const inView = useInView(fig, { once: true, amount: 0.35 })
  const strike = (i: number, from?: { y?: number; scale?: number }) => strikeProps(reduced || inView, reduced, i, from)

  // Orden de la lista = orden del spec: ① frenos ② motor ③ reefer.
  const items: Array<{ n: number; c: Callout; hot?: boolean }> = [
    { n: 1, c: t.brakes },
    { n: 2, c: t.engine },
    { n: 3, c: t.reefer, hot: true },
  ]

  const svgCls = 'block h-auto w-full overflow-visible [&_*]:[vector-effect:non-scaling-stroke]'
  const lead = 'stroke-control'
  const dot = (p: { x: number; y: number }) => <circle cx={p.x} cy={p.y} r={2.25} className="fill-control stroke-none" />

  return (
    <section id="rig" aria-labelledby="rig-title" className={section}>
      <div className={shell}>
        <Reveal>
          <SectionHead id="rig-title" title={t.title} sub={t.sub} />
        </Reveal>

        <figure
          ref={fig}
          className="mt-10 rounded-stage border border-line-strong bg-surface p-3 shadow-plate sm:p-5 md:mt-12 md:p-6 lg:p-8"
        >
          <div role="img" aria-label={t.summary}>
            {/* ---------- < md: rig recortado + globos ---------- */}
            <div className="relative md:hidden">
              <svg
                viewBox={`${VB_MOBILE.x} ${VB_MOBILE.y} ${VB_MOBILE.w} ${VB_MOBILE.h}`}
                className={svgCls}
                aria-hidden="true"
                focusable="false"
              >
                <RigArt fine={false} />
                <g strokeWidth={1} fill="none">
                  <m.g {...strike(0)}>
                    <line x1={ANCHORS.brakes.x} y1={ANCHORS.brakes.y} x2={BALLOON.brakes.x} y2={BALLOON.brakes.y} className={lead} />
                    {dot(ANCHORS.brakes)}
                  </m.g>
                  <m.g {...strike(1)}>
                    <line
                      x1={BALLOON.engine.x}
                      y1={BALLOON.engine.y}
                      x2={ANCHORS.engineMobile.x}
                      y2={ANCHORS.engineMobile.y}
                      className={lead}
                    />
                    {dot(ANCHORS.engineMobile)}
                  </m.g>
                  <m.g {...strike(2)}>
                    <line x1={CLOUD_RIGHT.x} y1={CLOUD_RIGHT.y} x2={BALLOON.reefer.x} y2={BALLOON.reefer.y} className="stroke-brand-deep" />
                  </m.g>
                  <m.path {...strike(3)} d={CLOUD.d} className="stroke-brand" strokeWidth={1.25} />
                </g>
              </svg>
              {(
                [
                  [BALLOON.brakes, 1, false, 0],
                  [BALLOON.engine, 2, false, 1],
                  [BALLOON.reefer, 3, true, 2],
                ] as const
              ).map(([p, n, hot, i]) => (
                <div key={n} className="absolute -translate-x-1/2 -translate-y-1/2" style={at(p, VB_MOBILE)}>
                  <m.div className="flex" {...strike(i, { scale: 1.15 })}>
                    <Balloon n={n} hot={hot} />
                  </m.div>
                </div>
              ))}
            </div>

            {/* ---------- ≥ md: callouts con leader y repisa ---------- */}
            <div className="relative hidden md:block">
              <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className={svgCls} aria-hidden="true" focusable="false">
                <RigArt />
                <g strokeWidth={1} fill="none">
                  <m.g {...strike(0)}>
                    <line x1={ANCHORS.brakes.x} y1={ANCHORS.brakes.y} x2={ANCHORS.brakes.x} y2={SHELF_BOTTOM} className={lead} />
                    {dot(ANCHORS.brakes)}
                  </m.g>
                  <m.g {...strike(1)}>
                    <line x1={ANCHORS.engine.x} y1={ANCHORS.engine.y} x2={ANCHORS.engine.x} y2={SHELF_BOTTOM} className={lead} />
                    {dot(ANCHORS.engine)}
                  </m.g>
                  <m.g {...strike(2)}>
                    <line x1={CLOUD_TOP.x} y1={CLOUD_TOP.y} x2={CLOUD_TOP.x} y2={SHELF_TOP} className="stroke-brand-deep" />
                  </m.g>
                  <m.path {...strike(3)} d={CLOUD.d} className="stroke-brand" strokeWidth={1.25} />
                </g>
              </svg>
              <div className="absolute" style={at({ x: ANCHORS.brakes.x, y: SHELF_BOTTOM }, VB)}>
                <m.div {...strike(0, { y: -4 })}>
                  <Label c={t.brakes} place="below-left" />
                </m.div>
              </div>
              <div className="absolute -translate-x-full" style={at({ x: ANCHORS.engine.x, y: SHELF_BOTTOM }, VB)}>
                <m.div {...strike(1, { y: -4 })}>
                  <Label c={t.engine} place="below-right" />
                </m.div>
              </div>
              <div className="absolute -translate-y-full" style={at({ x: CLOUD_TOP.x, y: SHELF_TOP }, VB)}>
                <m.div {...strike(2, { y: -4 })}>
                  <Label c={t.reefer} place="above" hot />
                </m.div>
              </div>
            </div>
          </div>

          {/* Lista espejo: numerada y visible en mobile; solo lectores de pantalla desde md. */}
          <ol role="list" className="mt-4 space-y-3 border-t border-line px-1 pt-4 md:sr-only">
            {items.map(({ n, c, hot }) => (
              <li key={n} className="flex items-start gap-3">
                <Balloon n={n} hot={hot} />
                <span className="min-w-0 font-mono">
                  <span className={`block text-label uppercase ${hot ? 'text-brand-deep' : 'text-faint'}`}>{c.part}</span>
                  <span className={`mt-1 block text-[12px] leading-[1.4] ${hot ? 'text-brand-deep' : 'text-ink'}`}>{c.record}</span>
                </span>
              </li>
            ))}
          </ol>
        </figure>
      </div>
    </section>
  )
}
