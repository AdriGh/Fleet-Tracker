// Planes de /pricing (spec §12.1.2, §12.2). Tres planes (dueño, 2026-12-01), de menos a más:
// - Basic: el taller solo (sin cadena de frío, sin escaneo con IA, sin mapa en vivo).
//   `bg-surface-2` + borde `line`; CTA de contorno.
// - Fleet: EL plan que se vende, al medio. Placa blanca con borde superior 2 px `brand`
//   (afinado en las esquinas), chip "Recommended" `bg-brand-soft text-brand-deep`, nombre mono,
//   precio en `text-price`, lista con checks ink y StartFree rojo (único rojo de la sección:
//   registra el CTA primario y el del nav pasa a ink).
// - Premium: todo Fleet + IA sin tope de uso, migración, onboarding y soporte prioritario.
//   Reemplaza a la tarjeta Enterprise; el volumen (300+) queda como nota bajo las placas.
//   `bg-surface-2` + borde `line`; CTA de contorno.
// Desde lg las tres placas comparten filas con CSS subgrid (nombre · precio · sub · blurb ·
// lista · CTA): todo queda alineado aunque Fleet tenga chip. Debajo de lg: apiladas, en el
// mismo orden (el orden visual sigue al del DOM y al del foco).
// Precios SOLO desde lib/pricing.
// Keys de la lista por posición (no por texto): el idioma cambia el texto, no los ítems.
import type { ReactNode } from 'react'
import { ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { StartFree } from '../components/StartFree'
import { useCopy } from '../components/i18n'
import { APP_URL, contactHref } from '../config'
import { fmtUSD } from '../lib/format'
import { ENTERPRISE_FROM, PLANS, TRIAL_DAYS } from '../lib/pricing'
import { btnGhost, link, shell } from '../ui'
import { CheckIcon, PlusIcon } from './icons'

// Espacio duro: "reefer → work order" / "reefer → orden" es una sola idea; la flecha nunca
// empieza ni termina una línea.
const NB = ' '

type PlanCopy = { name: string; sub: string; blurb: string; features: string[]; missing?: string }

const sub = (min: number) => `per asset / month · ${fmtUSD(min)} minimum`
const subEs = (min: number) => `por unidad / mes · mínimo ${fmtUSD(min)}`

const EN = {
  label: 'Plans',
  cta: `Start your free ${TRIAL_DAYS} days`,
  chip: 'Recommended',
  basic: {
    name: 'Basic',
    sub: sub(PLANS.basic.min),
    blurb: 'The shop on its own: work orders, PM and DVIR in one place, for fleets that don’t need the cold chain.',
    features: [
      'Work orders, parts & purchase orders',
      'PM/DOT, DVIR and unit profiles',
      'ELD sync',
      'Reports with CSV export',
      'Unlimited users. No per-seat pricing, ever',
    ],
    missing: 'No cold chain, AI invoice scanning or live map',
  } as PlanCopy,
  fleet: {
    name: 'Fleet',
    sub: sub(PLANS.fleet.min),
    blurb: 'The shop and the cold chain, wired together, with AI invoice scanning. Billed monthly, cancel anytime.',
    features: [
      'Everything in Basic',
      // GATE: confirmar con el dueño (§19) — si "Cold Chain Control" pasa a add-on, cambia el mismo día.
      `Cold chain monitoring + reefer${NB}→${NB}work${NB}order`,
      'AI invoice scanning included (fair use)',
      'Live map and driver notices',
    ],
  } as PlanCopy,
  premium: {
    name: 'Premium',
    sub: sub(PLANS.premium.min),
    blurb: 'Everything, with hands-on help: assisted migration, guided onboarding and priority support.',
    features: [
      'Everything in Fleet',
      'AI invoice scanning with no usage cap',
      'Priority support and guided onboarding',
      'Assisted data migration from your old suite',
      'Bring-your-own AI keys if you want them',
    ],
  } as PlanCopy,
  // Con email: "… — talk to us." (link). Sin email (§7.2, §19.1): ningún "talk to us".
  volume: {
    before: `${ENTERPRISE_FROM}+ assets? Volume pricing on any plan — `,
    talk: 'talk to us',
    after: '.',
    noContact: `${ENTERPRISE_FROM}+ assets? Volume pricing on any plan.`,
  },
}

const ES: typeof EN = {
  label: 'Planes',
  cta: `Empieza tus ${TRIAL_DAYS} días gratis`,
  chip: 'Recomendado',
  basic: {
    name: 'Basic',
    sub: subEs(PLANS.basic.min),
    blurb: 'El taller solo: órdenes, PM y DVIR en un mismo lugar, para flotas que no necesitan la cadena de frío.',
    features: [
      'Órdenes, partes y órdenes de compra',
      'PM/DOT, DVIR y perfiles de unidad',
      'Sincronización con tu ELD',
      'Reportes con exportación CSV',
      'Usuarios ilimitados. Nunca por asiento',
    ],
    missing: 'Sin cadena de frío, escaneo de facturas con IA ni mapa en vivo',
  },
  fleet: {
    name: 'Fleet',
    sub: subEs(PLANS.fleet.min),
    blurb: 'El taller y la cadena de frío conectados, con escaneo de facturas con IA. Cobro mensual; cancela cuando quieras.',
    features: [
      'Todo lo de Basic',
      // GATE: confirmar con el dueño (§19) — si "Cold Chain Control" pasa a add-on, cambia el mismo día.
      `Monitoreo de cadena de frío + reefer${NB}→${NB}orden`,
      'Escaneo de facturas con IA incluido (uso razonable)',
      'Mapa en vivo y avisos a choferes',
    ],
  },
  premium: {
    name: 'Premium',
    sub: subEs(PLANS.premium.min),
    blurb: 'Todo, con ayuda de cerca: migración asistida, onboarding acompañado y soporte prioritario.',
    features: [
      'Todo lo de Fleet',
      'Escaneo de facturas con IA sin tope de uso',
      'Soporte prioritario y onboarding acompañado',
      'Migración asistida desde tu sistema anterior',
      'Tus propias llaves de IA si las quieres',
    ],
  },
  volume: {
    before: `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen en cualquier plan: `,
    talk: 'hablemos',
    after: '.',
    noContact: `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen en cualquier plan.`,
  },
}

// Placa: columna flex debajo de lg; desde lg, 6 filas de la grilla padre (subgrid).
const PLATE =
  'relative flex flex-col rounded-card border p-6 md:p-8 lg:row-span-6 lg:grid lg:grid-rows-subgrid'
const QUIET = 'border-line bg-surface-2'
const NAME = 'font-mono text-[12px] font-medium uppercase leading-none tracking-[0.16em] text-ink'
const PRICE = 'mt-6 font-display text-price text-ink tnum'
const SUB = 'mt-2.5 font-mono text-ui text-muted tnum'
const BLURB = 'mt-5 max-w-[46ch] text-body text-ink-2'
const LIST = 'mt-6 space-y-3 border-t pt-6'

function Features({ items, missing }: { items: string[]; missing?: string }) {
  return (
    <>
      {items.map((f, i) => (
        <li key={i} className="flex gap-3">
          <CheckIcon className="mt-[2.5px] size-4 flex-none text-ink" />
          <span className="text-small text-ink-2">{f}</span>
        </li>
      ))}
      {missing && (
        <li className="flex gap-3">
          <PlusIcon className="mt-[2.5px] size-4 flex-none rotate-45 text-faint" />
          <span className="text-small text-muted">{missing}</span>
        </li>
      )}
    </>
  )
}

/** CTA de contorno de Basic y Premium: el mismo destino que StartFree, sin competir con el rojo de Fleet. */
function GhostStart({ label }: { label: string }) {
  return (
    <a href={APP_URL} className={`${btnGhost} w-full`}>
      {label}
      <ArrowRight aria-hidden="true" size={16} weight="bold" className="flex-none" />
    </a>
  )
}

function Plate({
  copy,
  perAsset,
  className,
  delay,
  chip,
  children,
}: {
  copy: PlanCopy
  perAsset: number
  className: string
  delay?: number
  /** Solo Fleet: chip "Recommended" + borde superior brand. */
  chip?: string
  children: ReactNode
}) {
  return (
    <Reveal delay={delay} className={`${PLATE} ${className}`}>
      {chip && (
        // Borde superior 2 px brand: capa propia sobre el borde de la placa; sin bordes
        // laterales, el trazo se afina siguiendo la curva de las esquinas.
        <span aria-hidden="true" className="pointer-events-none absolute -inset-px rounded-card border-t-2 border-brand" />
      )}
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className={NAME}>{copy.name}</h2>
        {chip && (
          <span className="inline-flex min-h-7 items-center rounded-full bg-brand-soft px-2.5 font-mono text-[11px] font-medium uppercase leading-none tracking-[0.06em] text-brand-deep">
            {chip}
          </span>
        )}
      </div>
      <p className={PRICE}>{fmtUSD(perAsset)}</p>
      <p className={SUB}>{copy.sub}</p>
      <p className={BLURB}>{copy.blurb}</p>
      <ul className={`${LIST} ${chip ? 'border-line' : 'border-line-strong'}`}>
        <Features items={copy.features} missing={copy.missing} />
      </ul>
      <div className="mt-8 lg:self-end">{children}</div>
    </Reveal>
  )
}

export default function Plans() {
  const t = useCopy({ en: EN, es: ES })
  const mail = contactHref()

  return (
    <section id="plans" aria-label={t.label} className={`${shell} pb-16 md:pb-24`}>
      <div className="mx-auto grid max-w-xl gap-4 lg:max-w-none lg:grid-cols-3 lg:gap-x-6 lg:gap-y-0">
        <Plate copy={t.basic} perAsset={PLANS.basic.perAsset} className={QUIET}>
          <GhostStart label={t.cta} />
        </Plate>

        <Plate
          copy={t.fleet}
          perAsset={PLANS.fleet.perAsset}
          delay={0.06}
          chip={t.chip}
          className="border-line-strong bg-surface shadow-plate"
        >
          <StartFree label={t.cta} fullWidth />
        </Plate>

        <Plate copy={t.premium} perAsset={PLANS.premium.perAsset} delay={0.12} className={QUIET}>
          <GhostStart label={t.cta} />
        </Plate>
      </div>

      <p className="mx-auto mt-6 max-w-xl text-center text-small text-muted lg:max-w-none">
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
      </p>
    </section>
  )
}
