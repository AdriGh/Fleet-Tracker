// Calculadora de /pricing (spec §12.1.3, §12.2): banda blanca, split desde lg.
// Izquierda: cabecera + selector de plan (Segmented Basic | Fleet | Premium, arranca en Fleet,
// el plan que se vende) + label + range nativo (`.rs-range`, 10–500, paso 5, default 100;
// ←→ ±5 nativo, PageUp/PageDown ±50 propio) con una regla de cotas aria-hidden.
// Derecha: placa clara con "{Plan} plan · n assets", total en Odometer (`text-price`; rueda
// rápido en manipulación directa), nota del tramo (mínimo del plan · por unidad · volumen),
// separador, promedio del mercado + nota (§9.8) y "You keep" en ok-ink. Premium cuesta lo
// mismo o más que el promedio del mercado: en vez de "You keep $0" dice qué agrega el plan.
// Precio SOLO desde lib/pricing (vía ./calc). aria-valuetext = unidades + total mensual;
// al cruzar un umbral (mínimo / volumen) la nota nueva se anuncia una vez (región polite);
// al cambiar de plan se anuncia el plan y su total.
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type KeyboardEvent } from 'react'
import Reveal from '../components/Reveal'
import { useAnnouncer } from '../components/LiveRegion'
import { Odometer } from '../components/Odometer'
import { SectionHead } from '../components/SectionHead'
import { Segmented } from '../components/Segmented'
import { useCopy } from '../components/i18n'
import { contactHref } from '../config'
import { fmtUSD } from '../lib/format'
import {
  ENTERPRISE_FROM,
  MARKET_AS_OF,
  MARKET_RANGE,
  PLAN_ORDER,
  PLANS,
  TRIAL_DAYS,
  minAssetsFor,
  type PlanId,
} from '../lib/pricing'
import { band, link, plate, section, shell } from '../ui'
import { RANGE, clampAssets, fraction, pageStep, quote, thumbAt, tier } from './calc'

const NAMES: Record<PlanId, string> = { basic: 'Basic', fleet: 'Fleet', premium: 'Premium' }

const EN = {
  eyebrow: 'Do the math',
  title: 'What would your fleet pay?',
  sub: 'Pick a plan and drag the slider. That number is the whole monthly bill, with every user included.',
  planLabel: 'Plan',
  label: 'Assets in your fleet',
  valueText: (n: number, total: string) => `${n} assets, ${total} a month`,
  plan: (p: PlanId, n: number) => `${NAMES[p]} plan · ${n} assets`,
  announcePlan: (p: PlanId, total: string) => `${NAMES[p]} plan: ${total} a month`,
  perMonth: '/mo',
  minimum: (p: PlanId) => `Under ${minAssetsFor(p)} assets the ${fmtUSD(PLANS[p].min)} minimum applies.`,
  standard: (p: PlanId) => `${fmtUSD(PLANS[p].perAsset)} per asset · first ${TRIAL_DAYS} days free`,
  // Con email: "… — talk to us." (link). Sin email (§7.2, §19.1): ningún "talk to us".
  volume: {
    before: `${ENTERPRISE_FROM}+ assets? Volume pricing — `,
    talk: 'talk to us',
    after: '.',
    noContact: `${ENTERPRISE_FROM}+ assets? Volume pricing.`,
  },
  market: (n: number) => `Market average at ${n} assets`,
  marketNote: `Per-asset tools at ${fmtUSD(MARKET_RANGE[0])}–${fmtUSD(MARKET_RANGE[1])}, typically billed annually (${MARKET_AS_OF.en}).`,
  keep: 'You keep',
  premiumAdds: 'Premium adds assisted migration, priority support and AI scanning with no cap.',
}

const ES: typeof EN = {
  eyebrow: 'Haz la cuenta',
  title: '¿Cuánto pagaría tu flota?',
  sub: 'Elige un plan y mueve el control. Ese número es toda la cuenta del mes, con todos los usuarios incluidos.',
  planLabel: 'Plan',
  label: 'Unidades en tu flota',
  valueText: (n: number, total: string) => `${n} unidades, ${total} al mes`,
  plan: (p: PlanId, n: number) => `Plan ${NAMES[p]} · ${n} unidades`,
  announcePlan: (p: PlanId, total: string) => `Plan ${NAMES[p]}: ${total} al mes`,
  perMonth: '/mes',
  minimum: (p: PlanId) => `Con menos de ${minAssetsFor(p)} unidades aplica el mínimo de ${fmtUSD(PLANS[p].min)}.`,
  standard: (p: PlanId) => `${fmtUSD(PLANS[p].perAsset)} por unidad · primeros ${TRIAL_DAYS} días gratis`,
  volume: {
    before: `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen: `,
    talk: 'hablemos',
    after: '.',
    noContact: `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen.`,
  },
  market: (n: number) => `Promedio del mercado con ${n} unidades`,
  marketNote: `Herramientas por unidad de ${fmtUSD(MARKET_RANGE[0])} a ${fmtUSD(MARKET_RANGE[1])}, normalmente con cobro anual (${MARKET_AS_OF.es}).`,
  keep: 'Te ahorras',
  premiumAdds: 'Premium suma migración asistida, soporte prioritario y escaneo con IA sin tope.',
}

const INPUT_ID = 'pricing-assets'
const TITLE_ID = 'pricing-calculator-title'
const usd = (v: number) => fmtUSD(v)

/** Regla de cotas bajo el range (decorativa): el mínimo + marcas cada 50, números cada 100. */
const MARKS = [
  RANGE.min,
  ...Array.from({ length: Math.floor(RANGE.max / RANGE.page) }, (_, i) => (i + 1) * RANGE.page),
]

function Ruler() {
  return (
    <div aria-hidden="true" className="pointer-events-none relative -mt-2.5 h-7 select-none">
      {MARKS.map((v) => {
        const major = v === RANGE.min || v % 100 === 0
        return (
          <span key={v} className="absolute top-0" style={{ left: thumbAt(fraction(v)) }}>
            <span className={`absolute left-[-0.5px] top-0 w-px bg-control ${major ? 'h-2' : 'h-1'}`} />
            {major && (
              <span className="absolute left-0 top-3.5 -translate-x-1/2 font-mono text-[11px] leading-none text-faint tnum">
                {v}
              </span>
            )}
          </span>
        )
      })}
    </div>
  )
}

export default function Calculator() {
  const t = useCopy({ en: EN, es: ES })
  const mail = contactHref()
  const [plan, setPlan] = useState<PlanId>('fleet')
  const [assets, setAssets] = useState<number>(RANGE.initial)
  // Rueda rápido (250 ms) con arrastre y flechas; los saltos grandes (PageUp/Down,
  // Home/End) y el cambio de plan ruedan a 600 ms, que se leen mejor.
  const [fast, setFast] = useState(false)

  const q = quote(assets, plan)
  const kind = tier(assets, plan)
  // Nota de volumen: "… — talk to us." solo si hay email; si no, sin invitación a contactar.
  const volumeText = mail ? `${t.volume.before}${t.volume.talk}${t.volume.after}` : t.volume.noContact
  const premium = plan === 'premium'

  // Cruce de umbral => anunciar la nota del tramo una vez (no en cada paso del range), solo
  // cuando el tramo se asienta 500 ms: un barrido 500 -> 10 no anuncia "volumen" de paso.
  const { announce, region } = useAnnouncer()
  const lastKind = useRef(kind)
  useEffect(() => {
    if (lastKind.current === kind) return
    const id = setTimeout(() => {
      lastKind.current = kind
      announce(kind === 'minimum' ? t.minimum(plan) : kind === 'volume' ? volumeText : t.standard(plan))
    }, 500)
    return () => clearTimeout(id)
  }, [kind, plan, t, volumeText, announce])

  const onPlan = (p: PlanId) => {
    setFast(false)
    setPlan(p)
    // El tramo nuevo de este plan no se vuelve a anunciar por separado: va el total.
    lastKind.current = tier(assets, p)
    announce(t.announcePlan(p, fmtUSD(quote(assets, p).price)))
  }

  const onChange = (e: ChangeEvent<HTMLInputElement>) => setAssets(clampAssets(Number(e.currentTarget.value)))

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault() // el nativo salta ~10 % del rango; acá es ±50 exacto
      const dir = e.key === 'PageUp' ? 1 : -1
      setFast(false)
      setAssets((v) => pageStep(v, dir))
    } else if (e.key === 'Home' || e.key === 'End') {
      setFast(false)
    } else if (e.key.startsWith('Arrow')) {
      setFast(true)
    }
  }

  return (
    <section id="calculator" aria-labelledby={TITLE_ID} className={`${band} ${section}`}>
      {region}
      <div className={`${shell} grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-x-16`}>
        <Reveal className="lg:col-span-6">
          <SectionHead id={TITLE_ID} eyebrow={t.eyebrow} title={t.title} sub={t.sub} />

          <div className="mt-8 max-w-[560px]">
            {/* El nombre accesible del grupo es "Plan" (prop label); el rótulo visible es el mismo texto. */}
            <p aria-hidden="true" className="font-mono text-label uppercase text-faint">
              {t.planLabel}
            </p>
            <Segmented
              value={plan}
              onChange={onPlan}
              label={t.planLabel}
              options={PLAN_ORDER.map((id) => ({ value: id, label: NAMES[id] }))}
              className="mt-2.5"
            />
          </div>

          <div className="mt-8 max-w-[560px]">
            <div className="flex items-end justify-between gap-4">
              <label htmlFor={INPUT_ID} className="font-mono text-label uppercase text-faint">
                {t.label}
              </label>
              <span aria-hidden="true" className="font-display text-h3 leading-none text-ink tnum">
                {assets}
              </span>
            </div>
            <input
              id={INPUT_ID}
              type="range"
              min={RANGE.min}
              max={RANGE.max}
              step={RANGE.step}
              value={assets}
              onChange={onChange}
              onKeyDown={onKeyDown}
              onPointerDown={() => setFast(true)}
              aria-valuetext={t.valueText(assets, fmtUSD(q.price))}
              className="rs-range mt-1 block"
              style={{ '--fill': thumbAt(fraction(assets)) } as CSSProperties}
            />
            <Ruler />
          </div>
        </Reveal>

        <Reveal delay={0.08} className="lg:col-span-6">
          <div className={`${plate} p-5 shadow-plate sm:p-6 md:p-8`}>
            <p className="font-mono text-label uppercase text-faint tnum">{t.plan(plan, assets)}</p>
            <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
              <Odometer value={q.price} format={usd} fast={fast} className="font-display text-price text-ink" />
              <span className="font-mono text-small text-faint">{t.perMonth}</span>
            </p>
            {/* Las 3 notas ocupan la misma celda; solo la del tramo es visible. La celda mide
                lo que la más alta (en cualquier idioma y ancho): cambiar de tramo no mueve nada. */}
            <p className="mt-3 grid text-small text-muted">
              <span className={`[grid-area:1/1] ${kind === 'minimum' ? '' : 'invisible'}`}>{t.minimum(plan)}</span>
              <span className={`[grid-area:1/1] ${kind === 'standard' ? '' : 'invisible'}`}>{t.standard(plan)}</span>
              <span className={`[grid-area:1/1] ${kind === 'volume' ? '' : 'invisible'}`}>
                {mail ? (
                  <>
                    {t.volume.before}
                    <a href={mail} className={link}>
                      {t.volume.talk}
                    </a>
                    {t.volume.after}
                  </>
                ) : (
                  t.volume.noContact
                )}
              </span>
            </p>

            <div aria-hidden="true" className="my-6 h-px bg-line" />

            <dl className="flex items-baseline justify-between gap-4">
              <dt className="text-small text-ink-2 tnum">{t.market(assets)}</dt>
              <dd className="whitespace-nowrap font-mono text-small text-ink tnum">
                {fmtUSD(q.market)}
                {t.perMonth}
              </dd>
            </dl>
            <p className="mt-1.5 max-w-[48ch] text-ui text-faint">{t.marketNote}</p>
            {/* "You keep" (Basic, Fleet) y lo que agrega Premium comparten celda: cambiar de plan
                no mueve la placa. */}
            <div className="mt-5 grid">
              <dl
                aria-hidden={premium || undefined}
                className={`flex items-baseline justify-between gap-4 [grid-area:1/1] ${premium ? 'invisible' : ''}`}
              >
                <dt className="text-body font-semibold text-ok-ink">{t.keep}</dt>
                <dd className="whitespace-nowrap font-mono text-body font-semibold text-ok-ink tnum">
                  {fmtUSD(q.savings)}
                  {t.perMonth}
                </dd>
              </dl>
              <p
                aria-hidden={!premium || undefined}
                className={`text-small text-ink-2 [grid-area:1/1] ${premium ? '' : 'invisible'}`}
              >
                {t.premiumAdds}
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
