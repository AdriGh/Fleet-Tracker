// La factura "papel" (spec §9.3): card blanca, borde line-strong, shadow-paper, −1.5°, mono.
// Encabezado proveedor + número (+ unidad); 6 líneas; total. Es UI de DOCUMENTO: se muestra
// en el idioma del taller (EN para Brazos Diesel Works) aun en /es, con su `lang`.
// Mobile: compacta (encabezado + 3 líneas + "+3 more"). Con puntero fino es arrastrable
// (useInvoiceDrag); la rotación y el desplazamiento los escribe motion por transform.
// El haz de Sweep vive acá adentro (gira con el papel); useForge lo anima por ref.
import type { CSSProperties, PointerEvent, RefObject } from 'react'
import { m, type MotionValue } from 'motion/react'
import { COMPACT_LINES, totalOf, type Sample } from './model'
import { DOC_UI } from './copy'
import { fmtUSD } from '../../lib/format'

const money = (cents: number) => fmtUSD(cents / 100, { cents: true })
const amount = (cents: number) => money(cents).slice(1) // columna de importes: sin "$"

// Estela de 24 px brand-soft por encima del haz de 1 px brand-bright (§6.2 Sweep).
const TRAIL: CSSProperties = { background: 'linear-gradient(to bottom, transparent, var(--color-brand-soft))' }

type Handlers = {
  onPointerDown(e: PointerEvent<HTMLElement>): void
  onPointerMove(e: PointerEvent<HTMLElement>): void
  onPointerUp(e: PointerEvent<HTMLElement>): void
  onPointerCancel(e: PointerEvent<HTMLElement>): void
  onLostPointerCapture(e: PointerEvent<HTMLElement>): void
}

export function Invoice({
  sample,
  pageLang,
  label,
  figureRef,
  listRef,
  beamRef,
  motion,
  draggable,
  touchNone,
  handlers,
  className = '',
}: {
  sample: Sample
  pageLang: 'en' | 'es'
  label: string
  figureRef: RefObject<HTMLElement>
  listRef: RefObject<HTMLDivElement>
  beamRef: RefObject<HTMLDivElement>
  motion: { x: MotionValue<number>; y: MotionValue<number>; rotate: MotionValue<number>; scale: MotionValue<number> }
  draggable: boolean
  touchNone: boolean
  handlers: Handlers
  className?: string
}) {
  const doc = DOC_UI[sample.docLang]
  const extra = Math.max(0, sample.lines.length - COMPACT_LINES)
  return (
    <m.figure
      ref={figureRef}
      aria-label={label}
      data-dragging="false"
      style={{
        x: motion.x,
        y: motion.y,
        rotate: motion.rotate,
        scale: motion.scale,
        touchAction: draggable && touchNone ? 'none' : undefined,
      }}
      className={`relative z-10 m-0 w-full rounded-card border border-line-strong bg-surface px-5 pb-[18px] pt-[18px] font-mono shadow-paper data-[dragging=true]:z-30 ${
        draggable ? 'cursor-grab select-none data-[dragging=true]:cursor-grabbing' : ''
      } ${className}`}
      {...(draggable ? handlers : {})}
    >
      <div lang={sample.docLang !== pageLang ? sample.docLang : undefined}>
        <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.12em] text-ink">{sample.vendor}</p>
        <p className="mt-1.5 flex items-baseline justify-between gap-3 text-[12px] leading-tight text-muted">
          <span>{doc.invoice(sample.number)}</span>
          <span>{doc.unit(sample.unit)}</span>
        </p>
        {/* Las filas no tienen márgenes entre sí: el haz las recorre en tramos contiguos.
            min-h-7 (28 px) + descripción que se parte en vez de truncar: con espaciado de texto
            del usuario (WCAG 1.4.12) "(x2)" no se pierde; el haz mide cada fila (offsetTop/Height). */}
        <div ref={listRef} className="relative -mx-5 mt-3.5 overflow-hidden border-t border-line px-5 py-1.5">
          <ul className="text-[12px]">
            {sample.lines.map((l, i) => (
              <li
                key={l.desc}
                data-line={i}
                className={`min-h-7 items-center justify-between gap-3 ${i >= COMPACT_LINES ? 'hidden md:flex' : 'flex'}`}
              >
                <span className="min-w-0 text-ink-2">{l.desc}</span>
                <span className="text-ink tnum">{amount(l.cents)}</span>
              </li>
            ))}
            {extra > 0 && (
              <li data-more="" className="flex h-7 items-center text-faint md:hidden">
                {doc.more(extra)}
              </li>
            )}
          </ul>
          <div ref={beamRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-brand-bright opacity-0">
            <span className="absolute inset-x-0 bottom-full h-6" style={TRAIL} />
          </div>
        </div>
        <p className="flex items-baseline justify-between border-t-[3px] border-double border-line-heavy pt-3 text-[13px] font-semibold text-ink">
          <span>{doc.total}</span>
          <span className="tnum">{money(totalOf(sample))}</span>
        </p>
      </div>
    </m.figure>
  )
}
