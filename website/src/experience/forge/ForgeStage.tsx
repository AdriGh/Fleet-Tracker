// Stage de La Forja (spec §9.3): factura → firebox → WO en 3.1 s REALES.
// Layout: barra superior (40 px) · cuerpo [factura | firebox 48 px | WO] · chips · cota con
// cronómetro · controles · nota. Mobile: apilado (factura compacta, firebox horizontal,
// WO, cota, botón a ancho completo). La grilla de plano (.rs-grid) va sobre el fondo de la
// página, DETRÁS del stage (§9, §5.5), con los mismos márgenes que la del Hero (WP1): las dos
// demos comparten la textura. Necesita que la sección sea `isolate overflow-x-clip` (Forge.tsx).
// A11y: role="group" + aria-labelledby (H2) + aria-busy durante el forjado; la factura es
// <figure aria-label>; la WO un <dl>; una región polite con el anuncio final.
import { useRef, useState } from 'react'
import { ArrowCounterClockwise } from '@phosphor-icons/react'
import { useCopy, useLang } from '../../components/i18n'
import { useReducedEffects } from '../../components/effects'
import { useAnnouncer } from '../../components/LiveRegion'
import { useHeat } from '../../components/forge'
import { useSparks } from '../../components/sparks'
import { DimensionLine } from '../../components/DimensionLine'
import { Segmented } from '../../components/Segmented'
import { FLAGS } from '../../config'
import { fmtUSD } from '../../lib/format'
import { btnInk, eyebrow, stage } from '../../ui'
import { FORGE_COPY } from './copy'
import { SAMPLES, totalOf, type Sample, type SampleId } from './model'
import { useForge } from './useForge'
import { useInvoiceDrag } from './useInvoiceDrag'
import { usePointerCaps } from './usePointerCaps'
import { Invoice } from './Invoice'
import { Firebox } from './Firebox'
import { Chips, WorkOrder } from './WorkOrder'

const money = (s: Sample) => fmtUSD(totalOf(s) / 100, { cents: true })

export function ForgeStage({ labelledBy, className = '' }: { labelledBy: string; className?: string }) {
  const t = useCopy(FORGE_COPY)
  const lang = useLang()
  const reduced = useReducedEffects()
  const { announce, region } = useAnnouncer()
  const heat = useHeat()
  const sparks = useSparks()
  const caps = usePointerCaps()
  const [sampleId, setSampleId] = useState<SampleId>('en')

  const forge = useForge({
    sample: SAMPLES[sampleId],
    reduced,
    heat,
    sparks,
    announce,
    doneMessage: (s) => t.done(s.wo, s.lines.length, money(s)),
  })
  const { view, refs } = forge
  const s = view.sample

  const firebox = useRef<HTMLDivElement>(null)
  const drag = useInvoiceDrag({
    enabled: caps.fine,
    reduced,
    target: refs.invoice,
    firebox,
    onGrab: forge.interact,
    onDrop: () => forge.play(),
  })

  const pickSample = (id: SampleId) => {
    setSampleId(id)
    forge.play(SAMPLES[id])
  }

  const fresh = view.phase === 'idle'

  return (
    <div className={`relative ${className}`}>
      {/* Grilla de plano de taller: solo detrás de los dos demos (§5.5). Capa vacía con z negativo:
          queda bajo el título de la sección y bajo el stage, que la tapa con su placa blanca. */}
      <div
        aria-hidden="true"
        className="rs-grid pointer-events-none absolute -inset-x-4 -inset-y-8 -z-10 sm:-inset-x-6 md:-inset-x-16 md:-inset-y-14"
      />
      <div
        ref={refs.stage}
        role="group"
        aria-labelledby={labelledBy}
        aria-busy={view.phase === 'running'}
        className={`${stage} relative isolate min-h-[440px] p-6 md:p-8`}
      >
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className={eyebrow}>{t.bar}</p>
          {FLAGS.esInvoiceSample && (
            <Segmented<SampleId>
              size="sm"
              label={t.sampleLabel}
              value={sampleId}
              onChange={pickSample}
              options={[
                { value: 'en', label: t.sampleEn },
                { value: 'es', label: t.sampleEs, lang: 'es' },
              ]}
            />
          )}
        </div>

        <div ref={refs.machine} className="relative mx-auto mt-6 w-full max-w-[868px] md:mt-8">
          <div className="grid grid-cols-1 gap-y-5 md:grid-cols-[minmax(220px,260px)_48px_minmax(0,1fr)] md:items-center md:gap-x-6 md:gap-y-3 lg:grid-cols-[minmax(240px,300px)_48px_minmax(320px,440px)] lg:justify-center lg:gap-x-10">
            <Invoice
              className="md:col-start-1 md:row-start-1"
              sample={s}
              pageLang={lang}
              label={t.figure(s.vendor, s.number, s.lines.length, money(s))}
              figureRef={refs.invoice}
              listRef={refs.list}
              beamRef={refs.beam}
              motion={drag.motion}
              draggable={caps.fine}
              touchNone={!caps.anyCoarse}
              handlers={drag.handlers}
            />
            <Firebox
              className="md:col-start-2 md:row-start-1 md:self-stretch"
              label={t.ai}
              boxRef={firebox}
              coreRef={refs.core}
              flareRef={refs.flare}
            />
            <WorkOrder
              className="md:col-start-3 md:row-start-1"
              view={view}
              heat={heat.heat}
              woRef={refs.wo}
              totalRef={refs.total}
              pageLang={lang}
              hallmark={t.hallmark}
              reduced={reduced}
            />
            <Chips
              className="md:col-span-3 md:row-start-2 md:mt-2 md:justify-center"
              items={[t.vendorMatched, t.unitDetected(s.unit), t.linesRead(s.lines.length)]}
              shown={view.chips}
              reduced={reduced}
            />
            {/* Cota de la factura a la WO con el cronómetro (lo escribe useForge por ref). */}
            <div className="md:col-span-3 md:row-start-3 md:mt-5">
              <DimensionLine label={<span ref={refs.chrono} className="text-[13px] font-medium text-ink" />} />
              <p className="mt-2 text-center font-mono text-[11px] leading-snug text-faint">
                {reduced ? t.captionReduced : t.caption}
              </p>
            </div>
          </div>

          {/* Bead 4 px: viaja de la línea leída al núcleo (Web Animations por ref). */}
          <span
            ref={refs.bead}
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-40 h-1 w-1 rounded-full bg-brand-bright opacity-0"
          />

          <div className="mt-7 flex flex-col gap-3 md:flex-row md:items-center md:gap-5">
            <button type="button" onClick={() => forge.play()} className={`${btnInk} w-full md:w-auto`}>
              {/* Ambas etiquetas apiladas: el botón no cambia de ancho al pasar a "Forge again".
                  La flecha ↺ del spec es un ícono Phosphor (Geist no tiene el glifo). */}
              <span className="grid">
                <span className={`[grid-area:1/1] ${fresh ? '' : 'invisible'}`}>{t.forge}</span>
                <span className={`inline-flex items-center justify-center gap-1.5 [grid-area:1/1] ${fresh ? 'invisible' : ''}`}>
                  {t.again}
                  <ArrowCounterClockwise aria-hidden="true" size={16} weight="bold" className="flex-none" />
                </span>
              </span>
            </button>
            {caps.fine && <p className="text-small text-faint">{t.hint}</p>}
          </div>
        </div>

        <p className="mt-7 border-t border-line pt-4 text-small text-faint">{t.note}</p>
        {region}
      </div>
    </div>
  )
}
