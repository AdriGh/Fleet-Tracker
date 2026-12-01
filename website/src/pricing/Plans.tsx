// Planes de /pricing (spec §12.1.2, §12.2).
// - Fleet: placa blanca con borde superior 2 px `brand` (afinado en las esquinas), chip
//   `bg-brand-soft text-brand-deep`, nombre mono, $3 en `text-price`, lista con checks ink
//   y StartFree (rojo: registra el CTA primario, el del nav pasa a ink).
// - Enterprise: `bg-surface-2` + borde `line`. "Talk to us" solo con contactHref(); si no hay
//   email, nota de la prueba + StartFree variant="ink".
// Desde md las dos placas comparten filas con CSS subgrid (nombre · precio · sub · blurb ·
// lista · CTA): todo queda alineado aunque Fleet tenga chip y más ítems. Mobile: apiladas.
// Precios SOLO desde lib/pricing.
// Keys de la lista por posición (no por texto): el idioma cambia el texto, no los ítems.
import { ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { StartFree } from '../components/StartFree'
import { useCopy } from '../components/i18n'
import { contactHref } from '../config'
import { fmtUSD } from '../lib/format'
import { ENTERPRISE_FROM, FLEET_MIN, PER_ASSET, TRIAL_DAYS } from '../lib/pricing'
import { btnGhost, shell } from '../ui'
import { CheckIcon } from './icons'

// Espacio duro: "reefer → work order" / "reefer → orden" es una sola idea; la flecha nunca
// empieza ni termina una línea.
const NB = '\u00a0'

const EN = {
  label: 'Plans',
  fleet: {
    name: 'Fleet',
    chip: `${TRIAL_DAYS} days free · no card`,
    sub: `per asset / month · ${fmtUSD(FLEET_MIN)} minimum`,
    blurb: `The whole platform. Your first ${TRIAL_DAYS} days are free, no card. Billed monthly after, cancel anytime.`,
    features: [
      'Everything, no caps or add-ons',
      'Unlimited users. No per-seat pricing, ever',
      'AI invoice scanning included (fair use)',
      'Work orders, parts & purchase orders',
      'PM/DOT, DVIR and unit profiles',
      // GATE: confirmar con el dueño (§19) — si "Cold Chain Control" pasa a add-on, cambia el mismo día.
      `Cold chain monitoring + reefer${NB}→${NB}work${NB}order`,
      'Live map and driver notices',
      'Reports with CSV export',
      'ELD sync',
      'Priority support',
    ],
    cta: `Start your free ${TRIAL_DAYS} days`,
  },
  enterprise: {
    name: 'Enterprise',
    price: 'Custom',
    sub: `${ENTERPRISE_FROM}+ assets`,
    blurb: 'Volume pricing and white-glove onboarding for large operations.',
    features: [
      'Everything in Fleet',
      'Volume pricing per asset',
      'Assisted data migration from your old suite',
      'Bring-your-own AI keys if you want them',
    ],
    talk: 'Talk to us',
    trial: `Enterprise starts with the same ${TRIAL_DAYS}-day trial.`,
  },
}

const ES: typeof EN = {
  label: 'Planes',
  fleet: {
    name: 'Fleet',
    chip: `${TRIAL_DAYS} días gratis · sin tarjeta`,
    sub: `por unidad / mes · mínimo ${fmtUSD(FLEET_MIN)}`,
    blurb: `Toda la plataforma. Tus primeros ${TRIAL_DAYS} días son gratis, sin tarjeta. Después, cobro mensual; cancela cuando quieras.`,
    features: [
      'Todo, sin topes ni add-ons',
      'Usuarios ilimitados. Nunca por asiento',
      'Escaneo de facturas con IA incluido (uso razonable)',
      'Órdenes, partes y órdenes de compra',
      'PM/DOT, DVIR y perfiles de unidad',
      // GATE: confirmar con el dueño (§19) — si "Cold Chain Control" pasa a add-on, cambia el mismo día.
      `Monitoreo de cadena de frío + reefer${NB}→${NB}orden`,
      'Mapa en vivo y avisos a choferes',
      'Reportes con exportación CSV',
      'Sincronización con tu ELD',
      'Soporte prioritario',
    ],
    cta: `Empieza tus ${TRIAL_DAYS} días gratis`,
  },
  enterprise: {
    name: 'Enterprise',
    price: 'A medida',
    sub: `${ENTERPRISE_FROM}+ unidades`,
    blurb: 'Precio por volumen y onboarding acompañado para operaciones grandes.',
    features: [
      'Todo lo de Fleet',
      'Precio por volumen por unidad',
      'Migración asistida desde tu sistema anterior',
      'Tus propias llaves de IA si las quieres',
    ],
    talk: 'Hablemos',
    trial: `Enterprise empieza con la misma prueba de ${TRIAL_DAYS} días.`,
  },
}

// Placa: columna flex en mobile; desde md, 6 filas de la grilla padre (subgrid).
const PLATE =
  'relative flex flex-col rounded-card border p-6 md:row-span-6 md:grid md:grid-rows-subgrid md:p-8'
const NAME = 'font-mono text-[12px] font-medium uppercase leading-none tracking-[0.16em] text-ink'
// Precio: las dos filas son `text-price` (misma caja y misma línea base en cualquier
// navegador). "Custom" va en un span más chico sobre esa línea base: el plan con precio
// manda; Enterprise no compite con 6 letras a 64 px.
const PRICE = 'mt-6 font-display text-price text-ink tnum'
const PRICE_WORD = 'text-[2.5rem] tracking-[-0.03em]'
const SUB = 'mt-2.5 font-mono text-ui text-muted tnum'
const BLURB = 'mt-5 max-w-[46ch] text-body text-ink-2'
const LIST = 'mt-6 space-y-3 border-t pt-6'

function Features({ items }: { items: string[] }) {
  return (
    <>
      {items.map((f, i) => (
        <li key={i} className="flex gap-3">
          <CheckIcon className="mt-[2.5px] size-4 flex-none text-ink" />
          <span className="text-small text-ink-2">{f}</span>
        </li>
      ))}
    </>
  )
}

export default function Plans() {
  const t = useCopy({ en: EN, es: ES })
  const mail = contactHref()

  return (
    <section id="plans" aria-label={t.label} className={`${shell} pb-16 md:pb-24`}>
      <div className="mx-auto grid max-w-4xl gap-4 md:grid-cols-2 md:gap-x-6 md:gap-y-0">
        {/* ---------- Fleet ---------- */}
        <Reveal className={`${PLATE} border-line-strong bg-surface shadow-plate`}>
          {/* Borde superior 2 px brand: capa propia sobre el borde de la placa; sin bordes
              laterales, el trazo se afina siguiendo la curva de las esquinas. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-px rounded-card border-t-2 border-brand"
          />
          <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className={NAME}>{t.fleet.name}</h2>
            <span className="inline-flex min-h-7 items-center rounded-full bg-brand-soft px-2.5 font-mono text-[11px] font-medium uppercase leading-none tracking-[0.06em] text-brand-deep">
              {t.fleet.chip}
            </span>
          </div>
          <p className={PRICE}>{fmtUSD(PER_ASSET)}</p>
          <p className={SUB}>{t.fleet.sub}</p>
          <p className={BLURB}>{t.fleet.blurb}</p>
          <ul className={`${LIST} border-line`}>
            <Features items={t.fleet.features} />
          </ul>
          <div className="mt-8 md:self-end">
            <StartFree label={t.fleet.cta} fullWidth />
          </div>
        </Reveal>

        {/* ---------- Enterprise ---------- */}
        <Reveal delay={0.06} className={`${PLATE} border-line bg-surface-2`}>
          <div className="flex min-h-7 items-center">
            <h2 className={NAME}>{t.enterprise.name}</h2>
          </div>
          <p className={PRICE}>
            <span className={PRICE_WORD}>{t.enterprise.price}</span>
          </p>
          <p className={SUB}>{t.enterprise.sub}</p>
          <p className={BLURB}>{t.enterprise.blurb}</p>
          <ul className={`${LIST} border-line-strong`}>
            <Features items={t.enterprise.features} />
          </ul>
          <div className="mt-8 md:self-end">
            {mail ? (
              <a href={mail} className={`${btnGhost} w-full`}>
                {t.enterprise.talk}
                <ArrowRight aria-hidden="true" size={16} weight="bold" className="flex-none" />
              </a>
            ) : (
              <>
                <p className="mb-3 text-small text-muted">{t.enterprise.trial}</p>
                <StartFree variant="ink" fullWidth />
              </>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
