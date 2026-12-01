// Comparación (spec §9.7): "Same fault. Two shops." Lo que pasa después de una alarma
// de reefer a las 2 a.m. con un sistema legacy y con Rigsmith. Sin nombrar competidores
// ("legacy suite", "$550+/mo legacy suites"). Estático, reveal único, SIN ROJO.
// Rigsmith va primero en el DOM (primero en mobile, como pide el spec); en desktop la
// grilla lo pone a la derecha y el legacy a la izquierda.
import { Fragment } from 'react'
import { Check, X, ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { LangLink, useCopy } from '../components/i18n'
import { PROOF } from '../config'
import { PER_ASSET } from '../lib/pricing'
import { fmtUSD } from '../lib/format'
import { link, section, shell } from '../ui'

/** "a · b · c" → segmentos que no se parten; el "·" queda al final de la línea, nunca al inicio. */
function Ledger({ text }: { text: string }) {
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

const EN = {
  eyebrow: 'WHY FLEETS SWITCH',
  title: 'Same fault. Two shops.',
  sub: 'What happens after a reefer alarm at 2 a.m., with a legacy suite and with Rigsmith.',
  legacyTitle: 'With a legacy suite',
  legacy: [
    'The alarm shows up in a separate reefer portal — if someone’s awake to see it.',
    'Someone calls the driver, then the shop.',
    'A work order gets typed by hand.',
    'The shop’s invoice gets typed again, line by line.',
    'The cost gets keyed a third time for the books.',
  ],
  legacyPrice: '$550+/mo · user limits · typically annual contracts',
  oursTitle: 'With Rigsmith',
  ours: [
    'The fault opens the work order — unit, fault and temps attached.',
    `The shop’s invoice fills it in about ${PROOF.scanSeconds} seconds.`,
    'Close it. The cost lands on the unit, ready for your books.',
  ],
  oursPrice: `${fmtUSD(PER_ASSET)} per asset/mo · unlimited users · monthly`,
  footer: 'Your data exports to CSV any day you want it.',
  link: 'See pricing',
}
const ES: typeof EN = {
  eyebrow: 'POR QUÉ SE CAMBIAN LAS FLOTAS',
  title: 'La misma falla. Dos talleres.',
  sub: 'Lo que pasa después de una alarma de reefer a las 2 a.m., con un sistema legacy y con Rigsmith.',
  legacyTitle: 'Con un sistema legacy',
  legacy: [
    'La alarma aparece en otro portal de reefers, si alguien está despierto para verla.',
    'Alguien llama al chofer y luego al taller.',
    'Alguien escribe la orden de trabajo a mano.',
    'La factura del taller se vuelve a capturar, línea por línea.',
    'El costo se captura por tercera vez para contabilidad.',
  ],
  legacyPrice: '$550+/mes · límite de usuarios · contratos normalmente anuales',
  oursTitle: 'Con Rigsmith',
  ours: [
    'La falla abre la orden de trabajo, con la unidad, la falla y las temperaturas.',
    `La factura del taller la llena en unos ${PROOF.scanSeconds} segundos.`,
    'Ciérrala. El costo queda en la unidad, listo para tu contabilidad.',
  ],
  oursPrice: `${fmtUSD(PER_ASSET)} por unidad al mes · usuarios ilimitados · mensual`,
  footer: 'Tus datos se exportan a CSV el día que quieras.',
  link: 'Ver precios',
}

function Steps({ items, tone }: { items: string[]; tone: 'legacy' | 'ours' }) {
  const ours = tone === 'ours'
  return (
    <ol role="list" className="mt-5">
      {items.map((s, i) => (
        <li
          key={s}
          className={`grid grid-cols-[1.75rem_1rem_1fr] items-start gap-x-3 border-t py-3.5 ${ours ? 'border-line' : 'border-line-strong'}`}
        >
          <span aria-hidden="true" className="pt-[5px] font-mono text-label text-faint tnum">
            {String(i + 1).padStart(2, '0')}
          </span>
          {ours ? (
            <Check aria-hidden="true" size={16} weight="bold" className="mt-[4px] text-ink" />
          ) : (
            <X aria-hidden="true" size={16} weight="bold" className="mt-[4px] text-control" />
          )}
          <span className={`text-body ${ours ? 'text-ink' : 'text-muted'}`}>{s}</span>
        </li>
      ))}
    </ol>
  )
}

export default function Compare() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <section id="compare" aria-labelledby="compare-title" className={`${shell} ${section}`}>
      <Reveal>
        <SectionHead id="compare-title" eyebrow={t.eyebrow} title={t.title} sub={t.sub} />
      </Reveal>

      <Reveal delay={0.08} className="mt-10 grid gap-4 md:mt-12 md:grid-cols-2">
        {/* Rigsmith: placa blanca, borde ink 1.5 px, pasos en ink. */}
        <article
          aria-labelledby="compare-ours"
          className="flex flex-col rounded-card border-[1.5px] border-ink bg-surface p-5 md:col-start-2 md:row-start-1 md:p-6"
        >
          <h3 id="compare-ours" className="font-display text-h3 text-ink">
            {t.oursTitle}
          </h3>
          <Steps items={t.ours} tone="ours" />
          <p className="mt-auto border-t border-line pt-4 font-mono text-[12.5px] font-medium text-ink tnum">
            <Ledger text={t.oursPrice} />
          </p>
        </article>

        {/* Legacy: surface-2, borde line, texto muted, ✕ en control. */}
        <article
          aria-labelledby="compare-legacy"
          className="flex flex-col rounded-card border border-line bg-surface-2 p-5 md:col-start-1 md:row-start-1 md:p-6"
        >
          <h3 id="compare-legacy" className="font-display text-h3 text-ink-2">
            {t.legacyTitle}
          </h3>
          <Steps items={t.legacy} tone="legacy" />
          <p className="mt-auto border-t border-line-strong pt-4 font-mono text-[12.5px] text-muted tnum">
            <Ledger text={t.legacyPrice} />
          </p>
        </article>
      </Reveal>

      <Reveal
        delay={0.12}
        className="mt-6 flex flex-col gap-1 md:mt-8 md:flex-row md:items-center md:justify-between md:gap-6"
      >
        <p className="text-small text-muted">{t.footer}</p>
        <LangLink to="/pricing" className={`${link} inline-flex min-h-11 flex-none items-center gap-1.5 self-start text-small md:self-auto`}>
          {t.link}
          <ArrowRight aria-hidden="true" size={14} weight="bold" />
        </LangLink>
      </Reveal>
    </section>
  )
}
