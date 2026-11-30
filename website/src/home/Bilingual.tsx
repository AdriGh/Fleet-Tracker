// Bilingüe (spec §9.6): "English in the office. Spanish on the shop floor."
// Izquierda: cabecera + 3 hechos (lista numerada mono, no cards). Derecha: switch LOCAL
// English | Español (Segmented = radiogroup; no cambia el idioma del sitio) sobre una WO
// de vista previa (ForgeCard fría, tag "Preview"). Al cambiar, la card rueda campo por
// campo (roll vertical 260 ms, stagger 30 ms; reducido: instantáneo) y su contenedor
// lleva `lang` según la opción. La nota del técnico NUNCA cambia (lang="es").
// Cada texto que rueda reserva el tamaño de sus DOS versiones (fantasmas invisibles):
// la card no cambia de alto ni de columnas al alternar.
// Debajo, link real para cambiar TODO el sitio al otro idioma.
import { Fragment, useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, m, useIsPresent } from 'motion/react'
import { ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { Segmented } from '../components/Segmented'
import { ForgeCard } from '../components/forge'
import { useReducedEffects } from '../components/effects'
import { otherLang, pathForLang, useCopy, useLang, type Lang } from '../components/i18n'
import { writePref } from '../lib/storage'
import { EASE } from '../lib/motion'
import { FLAGS } from '../config'
import { link, shell, tag } from '../ui'
import { Pill } from './instrument'

const EN = {
  eyebrow: 'BILINGUAL',
  title: 'English in the office. Spanish on the shop floor.',
  sub: "Rigsmith is built for bilingual shops. This site is in English and Spanish today, and the full Spanish app — work orders, statuses and printouts — is on the way. Here’s a preview." as ReactNode,
  facts: [
    'Every page of this site, in English or Spanish. Switch any time in the top bar.',
    'Tech notes stay exactly as the tech wrote them.',
    'Spanish work orders and printouts arrive with the bilingual app.',
  ],
  support: 'Onboarding and support in Spanish.',
  switchLabel: 'Preview language',
  preview: 'Preview',
  // Link escrito en el idioma de DESTINO (lleva lang/hrefLang de ese idioma).
  siteLink: 'Ver todo el sitio en español',
}
const ES: typeof EN = {
  eyebrow: 'BILINGÜE',
  title: 'Inglés en la oficina. Español en el taller.',
  // La raya del inciso va pegada a su palabra (nunca queda sola al final o al inicio de línea).
  sub: (
    <>
      Rigsmith está hecho para talleres bilingües. Este sitio ya está en inglés y español, y la app completa en
      español <span className="whitespace-nowrap">—órdenes,</span> estados e{' '}
      <span className="whitespace-nowrap">impresiones—</span> viene en camino. Aquí una vista previa.
    </>
  ),
  facts: [
    'Cada página de este sitio, en inglés o en español. Cámbialo cuando quieras arriba.',
    'Las notas del técnico se quedan tal como las escribió.',
    'Las órdenes y las impresiones en español llegan con la app bilingüe.',
  ],
  support: 'Onboarding y soporte en español.',
  switchLabel: 'Idioma de la vista previa',
  preview: 'Vista previa',
  siteLink: 'See the whole site in English',
}

// Card de vista previa: UI de producto en el idioma ELEGIDO en el switch (no el del sitio).
const CARD: Record<Lang, {
  kind: string
  unit: string
  complaint: string
  complaintText: string
  status: string
  statusPill: string
  parts: string
  partsText: string
  labor: string
  laborText: string
  note: string
  caption: string
}> = {
  en: {
    kind: 'Work order',
    unit: 'Unit',
    complaint: 'Complaint',
    complaintText: 'Air leak at brake chamber, driver side.',
    status: 'Status',
    statusPill: 'IN PROGRESS',
    parts: 'Parts',
    partsText: 'Brake chamber T30 ×2',
    labor: 'Labor',
    laborText: 'Shop labor 6.5 h',
    note: 'Tech note',
    caption: '(as written by the tech)',
  },
  es: {
    kind: 'Orden de trabajo',
    unit: 'Unidad',
    complaint: 'Falla reportada',
    complaintText: 'Fuga de aire en la cámara de freno, lado del chofer.',
    status: 'Estado',
    statusPill: 'EN PROCESO',
    parts: 'Partes',
    partsText: 'Cámara de freno T30 ×2',
    labor: 'Mano de obra',
    laborText: 'Mano de obra 6.5 h',
    note: 'Nota del técnico',
    caption: '(tal como la escribió el técnico)',
  },
}
// Siempre así, tal como la escribió el técnico (spec §8.1, §9.6).
const TECH_NOTE = 'Se cambiaron las dos cámaras de freno y se ajustó la matraca. Sin fugas.'

const ROLL_S = 0.26
const STAGGER_S = 0.03
const ROLL = {
  enter: (dir: number) => ({ y: dir > 0 ? '100%' : '-100%', opacity: 0 }),
  center: { y: '0%', opacity: 1 },
  exit: (dir: number) => ({ y: dir > 0 ? '-100%' : '100%', opacity: 0 }),
}

function RollLayer({ dir, delay, children }: { dir: number; delay: number; children: ReactNode }) {
  // La capa que sale queda fuera del árbol de accesibilidad mientras termina de rodar.
  const present = useIsPresent()
  return (
    <m.span
      custom={dir}
      variants={ROLL}
      initial="enter"
      animate="center"
      exit="exit"
      transition={{ duration: ROLL_S, delay, ease: EASE.outSoft }}
      aria-hidden={present ? undefined : true}
      className="col-start-1 row-start-1 block"
    >
      {children}
    </m.span>
  )
}

/** Texto que rueda al cambiar de idioma. Reserva el tamaño de ambas versiones. */
function Roll({
  lang,
  en,
  es,
  step,
  dir,
  className = '',
}: {
  lang: Lang
  en: ReactNode
  es: ReactNode
  step: number
  dir: number
  className?: string
}) {
  const reduced = useReducedEffects()
  const value = lang === 'es' ? es : en
  return (
    <span className={`grid overflow-hidden ${className}`}>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 block">
        {en}
      </span>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 block">
        {es}
      </span>
      {reduced ? (
        <span className="col-start-1 row-start-1 block">{value}</span>
      ) : (
        <AnimatePresence initial={false} custom={dir}>
          <RollLayer key={lang} dir={dir} delay={step * STAGGER_S}>
            {value}
          </RollLayer>
        </AnimatePresence>
      )}
    </span>
  )
}

/** Una oración por línea, en todos los anchos: el título nunca se parte a mitad de frase
 *  ("…is / simulated. These / numbers aren’t."); si una oración no entra en una línea, se
 *  parte sola (text-wrap: balance global de h1–h3, heredado por cada bloque). El espacio entre
 *  oraciones queda en el texto (nombre accesible y textContent = copy del spec).
 *  Compartido por los H2 de dos oraciones del Home de WP4 (Proof, Bilingual, Price).
 *  Solo para títulos: corta en ". ", así que no sirve para textos con abreviaturas ("vs. el"). */
export function Sentences({ text }: { text: string }) {
  // Sin lookbehind en la regex (Safari < 16.4 no la parsea): se corta en ". " y se repone el punto.
  const parts = text.split('. ').map((p, i, all) => (i < all.length - 1 ? `${p}.` : p))
  if (parts.length < 2) return <>{text}</>
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="block">{p}</span>
        </Fragment>
      ))}
    </>
  )
}

const DT = 'font-mono text-label uppercase text-faint sm:pt-[3px]'
const ROW = 'col-span-full grid grid-cols-subgrid gap-y-1 border-b border-line py-3 last:border-b-0'

function PreviewCard({ lang, dir, siteLang, previewLabel }: { lang: Lang; dir: number; siteLang: Lang; previewLabel: string }) {
  const uid = useId()
  const en = CARD.en
  const es = CARD.es
  const R = (k: keyof typeof en, step: number, className?: string) => (
    <Roll lang={lang} en={en[k]} es={es[k]} step={step} dir={dir} className={className} />
  )
  return (
    <ForgeCard as="article" lang={lang} aria-labelledby={`${uid}-wo`} className="p-5 shadow-plate md:p-6">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {R('kind', 0, 'font-mono text-label uppercase text-faint')}
          <h3 id={`${uid}-wo`} className="mt-1 font-mono text-[1.375rem] font-semibold leading-tight tracking-[-0.01em] text-ink tnum">
            WO-1201
          </h3>
        </div>
        {/* Anotación del SITIO (idioma del visitante), no UI de producto. */}
        <span lang={siteLang} className={`${tag} flex-none`}>
          {previewLabel}
        </span>
      </header>

      <dl className="mt-4 grid grid-cols-1 border-t border-line sm:grid-cols-[auto_1fr] sm:gap-x-6">
        <div className={ROW}>
          <dt className={DT}>{R('unit', 1)}</dt>
          <dd className="font-mono text-small font-medium text-ink tnum">402</dd>
        </div>
        <div className={ROW}>
          <dt className={DT}>{R('complaint', 2)}</dt>
          <dd className="text-small text-ink">{R('complaintText', 2)}</dd>
        </div>
        <div className={ROW}>
          <dt className={DT}>{R('status', 3)}</dt>
          <dd className="text-small">
            <Roll
              lang={lang}
              en={<Pill kind="progress">{en.statusPill}</Pill>}
              es={<Pill kind="progress">{es.statusPill}</Pill>}
              step={3}
              dir={dir}
              className="justify-items-start"
            />
          </dd>
        </div>
        <div className={ROW}>
          <dt className={DT}>{R('parts', 4)}</dt>
          <dd className="text-small text-ink">{R('partsText', 4)}</dd>
        </div>
        <div className={ROW}>
          <dt className={DT}>{R('labor', 5)}</dt>
          <dd className="text-small text-ink">{R('laborText', 5)}</dd>
        </div>
      </dl>

      <div className="mt-3 rounded-[12px] bg-surface-2 px-4 py-3.5">
        {R('note', 6, 'font-mono text-label uppercase text-faint')}
        <p lang="es" className="mt-2 border-l-2 border-line-heavy pl-3 text-small text-ink-2">
          {TECH_NOTE}
        </p>
        {R('caption', 6, 'mt-2 text-ui text-faint')}
      </div>
    </ForgeCard>
  )
}

export default function Bilingual() {
  const t = useCopy({ en: EN, es: ES })
  const siteLang = useLang()
  const target = otherLang(siteLang)
  const [card, setCard] = useState<Lang>(siteLang)
  const [dir, setDir] = useState(1)

  // Si el visitante cambia el idioma del sitio, la vista previa arranca en ese idioma.
  useEffect(() => {
    setCard(siteLang)
  }, [siteLang])

  const choose = (v: Lang) => {
    setDir(v === 'es' ? 1 : -1) // English es la 1.ª opción, Español la 2.ª: rueda hacia ese lado
    setCard(v)
  }

  const facts = FLAGS.spanishSupport ? [...t.facts, t.support] : t.facts

  return (
    <section id="bilingual" aria-labelledby="bilingual-title" className={`${shell} py-16 md:py-20`}>
      {/* Desde lg la columna de texto es apenas más ancha (1.1fr) para que "Spanish on the
          shop floor." entre en una línea en todo el rango 1024–1600 (el H2 crece con vw y el
          shell no); la card queda ≥ 440 px. */}
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-12">
        <Reveal>
          <SectionHead id="bilingual-title" eyebrow={t.eyebrow} title={<Sentences text={t.title} />} sub={t.sub} />
          <ol role="list" className="mt-8 max-w-[62ch] border-t border-line-strong">
            {facts.map((f, i) => (
              <li key={f} className="grid grid-cols-[2.25rem_1fr] gap-3 border-b border-line-strong py-4">
                <span aria-hidden="true" className="pt-[5px] font-mono text-label text-faint tnum">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="text-body text-ink-2">{f}</span>
              </li>
            ))}
          </ol>
        </Reveal>

        <Reveal delay={0.08} className="w-full max-w-[560px] lg:justify-self-end">
          <Segmented
            value={card}
            onChange={choose}
            label={t.switchLabel}
            size="md"
            options={[
              { value: 'en', label: 'English', lang: 'en' },
              { value: 'es', label: 'Español', lang: 'es' },
            ]}
          />
          <div className="mt-4">
            <PreviewCard lang={card} dir={dir} siteLang={siteLang} previewLabel={t.preview} />
          </div>
          <Link
            to={pathForLang('/', target)}
            hrefLang={target}
            lang={target}
            onClick={() => writePref('rs-lang', target)}
            className={`${link} mt-4 inline-flex min-h-11 items-center gap-1.5 text-small`}
          >
            {t.siteLink}
            <ArrowRight aria-hidden="true" size={14} weight="bold" />
          </Link>
        </Reveal>
      </div>
    </section>
  )
}
