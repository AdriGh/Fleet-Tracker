// Precio (spec §9.8): "Priced per unit. Not per person."
// Banda blanca, split 5/7. Izquierda: póster $3 + "per asset / month" + H2 + sub.
// Derecha: calculadora en placa (range nativo .rs-range 10–500 paso 5, default 100;
// ←→ ±5 y Home/End nativos, PageUp/PageDown ±50 propios; aria-valuetext "100 units,
// $300 a month"), total con Odometer (`fast` mientras se manipula), mercado, ahorro y
// notas condicionales (<17: mínimo de $49 · ≥300: volumen). Todo precio sale de
// lib/pricing (única fuente). Sin layout shift: la ranura de notas reserva el alto de
// la nota más alta (fantasmas invisibles) y el total tiene alto fijo.
// "talk to us" de la nota de volumen solo con contactHref() (§7.2, §17.5, §19.1): sin email la
// nota se queda en "300+ units? Volume pricing." (nunca un "talk to us" que no lleva a nada).
import { useEffect, useId, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { Odometer } from '../components/Odometer'
import { StartFree } from '../components/StartFree'
import { LangLink, useCopy } from '../components/i18n'
import { contactHref } from '../config'
import { fmtUSD } from '../lib/format'
import {
  ENTERPRISE_FROM,
  FLEET_MIN,
  MARKET_AS_OF,
  MARKET_RANGE,
  MIN_ASSETS_FOR_PER_ASSET,
  PER_ASSET,
  TRIAL_DAYS,
  fleetPrice,
  marketPrice,
  savings,
} from '../lib/pricing'
import { band, eyebrow, link, plate, section, shell } from '../ui'
import { Sentences } from './Bilingual'

const MIN = 10
const MAX = 500
const STEP = 5
const PAGE = 50
const DEFAULT_UNITS = 100

const usd = (n: number) => fmtUSD(n)

const EN = {
  eyebrow: 'PRICING',
  per: 'per asset / month',
  title: 'Priced per unit. Not per person.',
  // Fleet (el plan que se vende). Basic y Premium viven en /pricing (link "See all three plans").
  sub: `${usd(PER_ASSET)} per asset a month on Fleet — trucks, trailers and chassis. The shop, the cold chain and AI scanning, unlimited users, billed monthly. First ${TRIAL_DAYS} days free, no card.`,
  label: 'Units in your fleet',
  perMonth: '/mo',
  valueText: (n: number) => `${n} units, ${usd(fleetPrice(n))} a month`,
  market: (n: number) => `Market average at ${n} units:`,
  marketValue: (n: number) => `${usd(marketPrice(n))}/mo`,
  marketNote: `Per-asset tools at ${usd(MARKET_RANGE[0])}–${usd(MARKET_RANGE[1])}, typically billed annually (${MARKET_AS_OF.en}).`,
  keep: 'You keep',
  keepValue: (n: number) => `${usd(savings(n))}/mo`,
  minNote: `Under ${MIN_ASSETS_FOR_PER_ASSET} units the ${usd(FLEET_MIN)} minimum applies.`,
  volumeBefore: `${ENTERPRISE_FROM}+ units? Volume pricing — `,
  volumeTalk: 'talk to us',
  volumeAfter: '.',
  /** Sin email de contacto: la misma nota sin "talk to us". */
  volumeNoContact: `${ENTERPRISE_FROM}+ units? Volume pricing.`,
  full: 'See all three plans',
}
const ES: typeof EN = {
  eyebrow: 'PRECIOS',
  per: 'por unidad / mes',
  title: 'Se cobra por unidad. No por persona.',
  sub: `${usd(PER_ASSET)} por unidad al mes con Fleet: tractores, tráilers y chasis. El taller, la cadena de frío y el escaneo con IA, usuarios ilimitados, cobro mensual. Los primeros ${TRIAL_DAYS} días son gratis, sin tarjeta.`,
  label: 'Unidades en tu flota',
  perMonth: '/mes',
  valueText: (n: number) => `${n} unidades, ${usd(fleetPrice(n))} al mes`,
  market: (n: number) => `Promedio del mercado con ${n} unidades:`,
  marketValue: (n: number) => `${usd(marketPrice(n))}/mes`,
  marketNote: `Herramientas por unidad de ${usd(MARKET_RANGE[0])} a ${usd(MARKET_RANGE[1])}, normalmente con cobro anual (${MARKET_AS_OF.es}).`,
  keep: 'Te ahorras',
  keepValue: (n: number) => `${usd(savings(n))}/mes`,
  minNote: `Con menos de ${MIN_ASSETS_FOR_PER_ASSET} unidades aplica el mínimo de ${usd(FLEET_MIN)}.`,
  volumeBefore: `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen: `,
  volumeTalk: 'hablemos',
  volumeAfter: '.',
  volumeNoContact: `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen.`,
  full: 'Ver los tres planes',
}

const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n))
const snap = (n: number) => clamp(MIN + Math.round((n - MIN) / STEP) * STEP)

export default function PriceBand() {
  const t = useCopy({ en: EN, es: ES })
  const id = useId()
  const [units, setUnits] = useState(DEFAULT_UNITS)
  // Manipulación directa (arrastre o tecla sostenida): el Odometer rueda rápido (250 ms).
  const [direct, setDirect] = useState(false)
  const contact = contactHref()

  useEffect(() => {
    if (!direct) return
    const end = () => setDirect(false)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keyup', end)
    window.addEventListener('blur', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keyup', end)
      window.removeEventListener('blur', end)
    }
  }, [direct])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      setUnits((n) => snap(n + (e.key === 'PageUp' ? PAGE : -PAGE)))
    }
    if (!e.metaKey && !e.ctrlKey && !e.altKey) setDirect(true)
  }

  const fill = ((units - MIN) / (MAX - MIN)) * 100
  const underMin = units < MIN_ASSETS_FOR_PER_ASSET
  const volume = units >= ENTERPRISE_FROM

  const minNote = <span className="text-small text-ink-2">{t.minNote}</span>
  // El fantasma invisible de la ranura usa esta misma nota: el alto reservado sigue siendo exacto.
  const volumeNote = (
    <span className="text-small text-ink-2">
      {contact ? (
        <>
          {t.volumeBefore}
          <a href={contact} className={link}>
            {t.volumeTalk}
          </a>
          {t.volumeAfter}
        </>
      ) : (
        t.volumeNoContact
      )}
    </span>
  )

  return (
    <section id="price" aria-labelledby="price-title" className={band}>
      <div className={`${shell} ${section} grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-6`}>
        {/* ---------- Póster + cabecera ---------- */}
        <Reveal className="lg:col-span-5 lg:pr-6">
          <p className={eyebrow}>{t.eyebrow}</p>
          <p className="mt-5 font-display font-bold leading-none tracking-[-0.04em] text-ink tnum text-[clamp(4.5rem,3rem+5vw,7.5rem)]">
            {usd(PER_ASSET)}
          </p>
          <p className="mt-3 font-mono text-label uppercase text-faint">{t.per}</p>
          {/* Una oración por línea: "Priced per unit." / "Not per person." (nunca "…por / unidad. No / por…"). */}
          <h2 id="price-title" className="mt-8 max-w-[18ch] font-display text-h2 text-ink">
            <Sentences text={t.title} />
          </h2>
          <p className="mt-5 max-w-[48ch] text-lead text-muted">{t.sub}</p>
        </Reveal>

        {/* ---------- Calculadora ---------- */}
        <Reveal delay={0.08} className="lg:col-span-7">
          <div className={`${plate} p-6 shadow-plate`}>
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor={id} className="font-mono text-label uppercase text-faint">
                {t.label}
              </label>
              <span aria-hidden="true" className="font-mono text-[15px] font-semibold text-ink tnum">
                {units}
              </span>
            </div>
            <input
              id={id}
              type="range"
              min={MIN}
              max={MAX}
              step={STEP}
              value={units}
              aria-valuetext={t.valueText(units)}
              onChange={(e) => setUnits(snap(Number(e.currentTarget.value)))}
              onPointerDown={() => setDirect(true)}
              onKeyDown={onKeyDown}
              className="rs-range mt-1 block"
              style={{ '--fill': `${fill}%` } as CSSProperties}
            />
            <div aria-hidden="true" className="-mt-1 flex justify-between font-mono text-[11px] text-faint tnum">
              <span>{MIN}</span>
              <span>{MAX}</span>
            </div>

            <div className="mt-6 flex items-baseline gap-2">
              <Odometer
                value={fleetPrice(units)}
                format={usd}
                fast={direct}
                className="font-display text-price text-ink"
              />
              <span className="font-mono text-small text-muted">{t.perMonth}</span>
            </div>

            <div className="mt-5 border-t border-line pt-4 text-small">
              <p className="grid grid-cols-[1fr_auto] items-baseline gap-x-4">
                <span className="text-muted">{t.market(units)}</span>
                <span className="font-mono text-ink tnum">{t.marketValue(units)}</span>
              </p>
              <p className="mt-1 text-ui text-faint">{t.marketNote}</p>
              <p className="mt-3 grid grid-cols-[1fr_auto] items-baseline gap-x-4 font-semibold text-ok-ink">
                <span>{t.keep}</span>
                <span className="font-mono tnum">{t.keepValue(units)}</span>
              </p>
            </div>

            {/* Ranura de notas condicionales: reserva el alto de la más alta (sin saltos al arrastrar). */}
            <div className="mt-4 grid" aria-live="polite">
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                {minNote}
              </span>
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                {volumeNote}
              </span>
              <span className="col-start-1 row-start-1">
                {underMin ? minNote : volume ? volumeNote : null}
              </span>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
              {/* ink (§7.3 "cuando ya hay un rojo en pantalla"): el CTA final (línea+llave,
                  "forged right." y su CTA rojo) entra en el mismo viewport a 1440×900 y 390×844;
                  con brand serían 4 zonas rojas. Mientras esta banda está sola, el CTA del nav queda rojo. */}
              <StartFree variant="ink" fullWidth className="sm:w-auto" />
              <LangLink to="/pricing" className={`${link} inline-flex min-h-11 items-center gap-1.5 self-start text-small sm:self-auto`}>
                {t.full}
                <ArrowRight aria-hidden="true" size={14} weight="bold" />
              </LangLink>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
