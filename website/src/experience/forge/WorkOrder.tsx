// La WO que se forja (spec §9.3): ForgeCard con useHeat; <dl> con placeholders punteados
// (border-b border-dashed border-line-heavy, del ancho exacto del valor que va a llegar)
// hasta que cada campo aterriza (Strike). Parts rueda con Odometer; el Total llega al rojo
// (HotText) y se enfría con la card. READY + Hallmark al final (3.1 s).
// UI de PRODUCTO: inglés mientras FLAGS.productUiEs sea false, con lang="en" en /es.
// El Hallmark y los chips son copy del sitio (se traducen).
import { useId, type ReactNode, type RefObject } from 'react'
import type { MotionValue } from 'motion/react'
import { ForgeCard, HotText } from '../../components/forge'
import { Hallmark } from '../../components/Hallmark'
import { Odometer } from '../../components/Odometer'
import { Pill } from '../../home/instrument'
import { FLAGS } from '../../config'
import { fmtUSD } from '../../lib/format'
import { chip } from '../../ui'
import { partsRunning, woOf } from './model'
import { FIELD_BIT, type Field } from './timeline'
import { WO_UI } from './copy'
import { Land } from './Land'
import type { ForgeView } from './useForge'

const usd = (cents: number) => fmtUSD(cents / 100, { cents: true })

// Placeholder punteado: ocupa exactamente el ancho del valor que espera.
function Blank({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-[3px] border-b border-dashed border-line-heavy transition-opacity duration-150"
      style={{ opacity: on ? 0 : 1 }}
    />
  )
}

function Row({
  label,
  on,
  reduced,
  mono = false,
  rule = false,
  children,
}: {
  label: ReactNode
  on: boolean
  reduced: boolean
  mono?: boolean
  rule?: boolean
  children: ReactNode
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${rule ? 'mt-1.5 border-t border-line pb-[7px] pt-[13px]' : 'py-[7px]'}`}>
      <dt className="min-w-0 text-muted">{label}</dt>
      <dd className={`relative shrink-0 text-right text-ink ${mono ? 'font-mono tnum' : ''}`}>
        <Land on={on} reduced={reduced}>
          {children}
        </Land>
        <Blank on={on} />
      </dd>
    </div>
  )
}

export function WorkOrder({
  view,
  heat,
  woRef,
  totalRef,
  pageLang,
  hallmark,
  reduced,
  className = '',
}: {
  view: ForgeView
  heat: MotionValue<number>
  /** La card entera: el autoplay espera a que esté en pantalla. */
  woRef: RefObject<HTMLElement>
  totalRef: RefObject<HTMLSpanElement>
  pageLang: 'en' | 'es'
  hallmark: string
  reduced: boolean
  className?: string
}) {
  const id = useId()
  const uiLang = FLAGS.productUiEs ? pageLang : 'en'
  const ui = WO_UI[uiLang]
  const w = woOf(view.sample)
  const running = partsRunning(view.sample)
  const has = (f: Field) => (view.landed & FIELD_BIT[f]) !== 0
  const done = view.phase === 'done'

  return (
    <ForgeCard
      ref={woRef}
      heat={heat}
      as="article"
      aria-labelledby={`${id}l ${id}n`}
      lang={uiLang !== pageLang ? uiLang : undefined}
      className={`w-full p-5 md:p-6 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p id={`${id}l`} className="font-mono text-label uppercase text-faint">
            {ui.workOrder}
          </p>
          <p id={`${id}n`} className="mt-1.5 font-display text-[18px] font-semibold leading-none tracking-[-0.01em] text-ink tnum">
            {w.wo}
          </p>
        </div>
        <Land on={done} reduced={reduced}>
          <Pill kind="ready">{ui.ready}</Pill>
        </Land>
      </div>

      <dl className="mt-4 text-ui">
        <Row label={ui.vendor} on={has('vendor')} reduced={reduced}>
          {w.vendor}
        </Row>
        <Row label={ui.unit} on={has('unit')} reduced={reduced}>
          <span className="rounded-md border border-line-strong bg-surface-2 px-1.5 py-px font-mono text-[11.5px] text-ink tnum">
            {w.unit}
          </span>
        </Row>
        <Row
          rule
          mono
          on={has('parts')}
          reduced={reduced}
          label={
            <>
              {ui.parts}{' '}
              <Land on={has('parts')} reduced={reduced} className="tnum">
                ({Math.min(view.parts + 1, w.partsCount)})
              </Land>
            </>
          }
        >
          <Odometer value={running[view.parts] ?? 0} format={usd} />
        </Row>
        <Row
          mono
          on={has('labor')}
          reduced={reduced}
          label={
            <>
              {ui.labor}{' '}
              <Land on={has('labor')} reduced={reduced}>
                · {ui.hours(w.laborHours.toFixed(1))}
              </Land>
            </>
          }
        >
          {usd(w.laborCents)}
        </Row>
        <Row mono label={ui.supplies} on={has('supplies')} reduced={reduced}>
          {usd(w.suppliesCents)}
        </Row>
        <div className="mt-1.5 flex items-baseline justify-between gap-4 border-t border-line pt-3">
          <dt className="font-display text-[15px] font-semibold text-ink">{ui.total}</dt>
          <dd className="relative shrink-0">
            <Land on={has('total')} reduced={reduced}>
              <span ref={totalRef} className="font-display text-[22px] font-semibold leading-none tracking-[-0.01em] tnum">
                <HotText>{usd(w.totalCents)}</HotText>
              </span>
            </Land>
            <Blank on={has('total')} />
          </dd>
        </div>
      </dl>

      {/* Sello del herrero abajo a la derecha (copy del sitio: va en el idioma de la página). */}
      <div className="mt-4 flex min-h-[26px] items-end justify-end" lang={uiLang !== pageLang ? pageLang : undefined}>
        <Hallmark key={view.run} show={done}>
          {hallmark}
        </Hallmark>
      </div>
    </ForgeCard>
  )
}

// Chips de extracción (EXTRACT_CHIPS del Hero viejo): aterrizan a 2050/2150/2250.
export function Chips({
  items,
  shown,
  reduced,
  className = '',
}: {
  items: string[]
  shown: number
  reduced: boolean
  className?: string
}) {
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {items.map((label, i) => {
        const on = shown > i
        return (
          <li key={i} aria-hidden={on ? undefined : true}>
            <Land on={on} reduced={reduced}>
              <span className={chip}>
                <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3 w-3 flex-none text-ink">
                  <path
                    d="M3.25 8.5 6.5 11.5 12.75 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {label}
              </span>
            </Land>
          </li>
        )
      })}
    </ul>
  )
}
