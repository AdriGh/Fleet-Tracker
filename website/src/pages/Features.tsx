// Features (spec §11): cabecera → índice sticky con scrollspy (columna de 220 px en desktop,
// barra de chips sticky en mobile) → 6 áreas núcleo (texto | mock, alternando) → soporte
// (4 tarjetas compactas con su mini-dato) → "A day on Rigsmith" (scrubber) → integraciones
// honestas → CTA. Copy EN/ES exacto en features/copy.ts. Mocks compartidos con el Home.
// Sin scroll horizontal a 390 px: todo hijo de grid con min-w-0 y mocks con container queries.
// Anclas: las secciones leen --fx-anchor (nav 64 + barra de chips en mobile) como
// scroll-margin-top inline (el [id] global de styles.css no deja que una utilidad lo pise).
import type { ReactNode } from 'react'
import { ArrowRight, Check } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { StartFree } from '../components/StartFree'
import { LangLink, useCopy, useLang } from '../components/i18n'
import { btnGhost, btnLg, chip, eyebrow, link, plate, shell } from '../ui'
import {
  BrowserFrame,
  ColdChainMock,
  PartsMock,
  PmMock,
  UnitProfileMock,
  WorkOrdersMock,
} from '../home/mocks'
import { BridgeMini } from '../features/BridgeMini'
import { DayReplay } from '../features/DayReplay'
import { FeatureChips, FeatureIndex, useScrollSpy, type IndexGroup } from '../features/FeatureIndex'
import { Integrations } from '../features/Integrations'
import { Sentences } from '../features/Sentences'
import { FEATURES_EN, FEATURES_ES, type AreaCopy, type AreaId } from '../features/copy'

const CORE_IDS: AreaId[] = ['reefer-wo', 'work-orders', 'parts', 'pm', 'units', 'cold-chain']
const SUPPORT_IDS = ['supporting', 'day', 'integrations'] as const
const SPY_IDS: readonly string[] = [...CORE_IDS, ...SUPPORT_IDS]

// Visual de cada área: BridgeMini (estático) o la mock de la app en su frame.
const VISUAL: Record<AreaId, () => ReactNode> = {
  'reefer-wo': () => <BridgeMini />,
  'work-orders': () => (
    <BrowserFrame path="work-orders">
      <WorkOrdersMock />
    </BrowserFrame>
  ),
  parts: () => (
    <BrowserFrame path="parts">
      <PartsMock />
    </BrowserFrame>
  ),
  pm: () => (
    <BrowserFrame path="pm">
      <PmMock />
    </BrowserFrame>
  ),
  units: () => (
    <BrowserFrame path="units/402">
      <UnitProfileMock />
    </BrowserFrame>
  ),
  'cold-chain': () => (
    <BrowserFrame path="cold-chain">
      <ColdChainMock />
    </BrowserFrame>
  ),
}

const KICKER = 'font-mono text-eyebrow text-faint' // copy ya en mayúsculas ("POs" intacto)

// Desktop ≥1280 (columna de contenido de 884 px junto al índice): texto 4/11 | mock 7/11 con
// 40 px de aire → frame de ~537 px, por encima del corte de 520 px de las mocks (columnas,
// cabeceras y rieles completos). Debajo de xl el texto va arriba y la mock abajo, a lo ancho.
const AREA_GRID = 'grid gap-y-10 xl:items-center xl:gap-x-10'
const AREA_COLS = 'xl:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]'
const AREA_COLS_FLIP = 'xl:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]'

/** Mini-dato de soporte: solo parte después de un "·" ("today 128 ·" / "3 open defects"),
 *  nunca dentro de un segmento ("3 / open defects"). Mismo texto, espacios duros. */
function datumText(s: string) {
  return s
    .split(' · ')
    .map((seg) => seg.replace(/ /g, '\u00a0'))
    .join('\u00a0· ')
}

/** Columna de un área: con Reveal o, en la primera (primer viewport: su cuerpo es el LCP en
 *  mobile y su visual entra en el de desktop), un <div> estático con las mismas clases. */
function Col({ reveal, delay, className, children }: { reveal: boolean; delay?: number; className: string; children: ReactNode }) {
  return reveal ? (
    <Reveal delay={delay} className={className}>
      {children}
    </Reveal>
  ) : (
    <div className={className}>{children}</div>
  )
}

function Area({ a, flip, extra, reveal = true }: { a: AreaCopy; flip: boolean; extra?: ReactNode; reveal?: boolean }) {
  return (
    <section
      id={a.id}
      aria-labelledby={`${a.id}-title`}
      className="border-t border-line-strong py-12 first:border-t-0 first:pt-8 md:py-16 lg:first:pt-0"
      style={{ scrollMarginTop: 'var(--fx-anchor, 88px)' }}
    >
      <div className={`${AREA_GRID} ${flip ? AREA_COLS_FLIP : AREA_COLS}`}>
        <Col reveal={reveal} className={`min-w-0 ${flip ? 'xl:order-2' : ''}`}>
          <p className={KICKER}>{a.kicker}</p>
          <h2
            id={`${a.id}-title`}
            tabIndex={-1}
            className="mt-4 max-w-[22ch] font-display text-[clamp(1.625rem,1.25rem+1.1vw,2.125rem)] font-bold leading-[1.08] tracking-[-0.028em] text-ink"
          >
            <Sentences text={a.title} />
          </h2>
          <p className="mt-4 max-w-[60ch] text-body text-ink-2">{a.body}</p>
          <ul className="mt-6 space-y-2.5">
            {a.bullets.map((b) => (
              <li key={b} className="flex gap-3 text-[15px] leading-relaxed text-ink">
                <Check aria-hidden="true" size={16} weight="bold" className="mt-[5px] flex-none text-ink" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
          {(a.chip || extra) && (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              {a.chip && <span className={chip}>{a.chip}</span>}
              {extra}
            </div>
          )}
        </Col>
        <Col reveal={reveal} delay={0.08} className={`min-w-0 ${flip ? 'xl:order-1' : ''}`}>
          {VISUAL[a.id]()}
        </Col>
      </div>
    </section>
  )
}

export default function Features() {
  const t = useCopy({ en: FEATURES_EN, es: FEATURES_ES })
  const lang = useLang()
  const { active, pin } = useScrollSpy(SPY_IDS)

  const label = (id: keyof typeof t.index.items) => t.index.items[id]
  const groups: IndexGroup[] = [
    { title: t.index.core, items: CORE_IDS.map((id) => ({ id, label: label(id) })) },
    { title: t.index.supporting, items: SUPPORT_IDS.map((id) => ({ id, label: label(id) })) },
  ]
  const allItems = groups.flatMap((g) => g.items)

  return (
    <>
      {/* 1 · Cabecera */}
      <header className={`${shell} py-16`}>
        <SectionHead as="h1" eyebrow={t.eyebrow} title={t.h1} sub={t.lead} />
        {lang === 'es' && <p className="mt-4 max-w-[62ch] text-small text-faint">{t.uiNote}</p>}
      </header>

      {/* 2–6 · Índice + contenido. --fx-anchor: nav 64 + barra de chips (mobile). */}
      <div className="relative [--fx-anchor:132px] lg:[--fx-anchor:96px]">
        <FeatureChips label={t.index.label} items={allItems} active={active} pin={pin} className="lg:hidden" />

        <div className={`${shell} lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-x-12`}>
          <aside className="hidden lg:block">
            <FeatureIndex label={t.index.label} groups={groups} active={active} pin={pin} />
          </aside>

          <div className="min-w-0">
            {t.areas.map((a, i) => (
              <Area
                key={a.id}
                a={a}
                flip={i % 2 === 1}
                // §6.2: sin Reveal en el primer viewport (el cuerpo de la 1.ª área es el LCP a 390).
                reveal={i > 0}
                extra={
                  a.id === 'reefer-wo' ? (
                    <LangLink
                      to="/#reefer-bridge"
                      className={`${link} inline-flex min-h-11 items-center gap-1.5 text-[15px]`}
                    >
                      {t.runIt}
                      <ArrowRight aria-hidden="true" size={15} weight="bold" />
                    </LangLink>
                  ) : undefined
                }
              />
            ))}

            {/* 4 · Soporte: una fila densa de 4 tarjetas, cada una con su mini-dato mono. */}
            <section
              id="supporting"
              aria-labelledby="supporting-title"
              className="border-t border-line-strong py-12 md:py-16"
              style={{ scrollMarginTop: 'var(--fx-anchor, 88px)' }}
            >
              <h2 id="supporting-title" tabIndex={-1} className={eyebrow}>
                {t.supporting.title}
              </h2>
              <Reveal className="mt-5">
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {t.supporting.cards.map((s) => (
                    <li key={s.title} className={`${plate} flex min-w-0 flex-col p-5`}>
                      <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">{s.title}</h3>
                      <p className="mb-4 mt-2 text-small text-muted">{s.body}</p>
                      {/* En xl (4 tarjetas de ~212 px) algunos datos van en 2 líneas: todos
                          reservan 2 (1 + 12 + 2×18 px) para que las 4 hairlines alineen. */}
                      <p className="mt-auto border-t border-line pt-3 font-mono text-[12px] leading-[18px] text-ink-2 tnum xl:min-h-[49px]">
                        {datumText(s.datum)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </section>

            {/* 5 · Un día en Rigsmith */}
            <div className="border-t border-line-strong">
              <DayReplay id="day" titleId="day-title" />
            </div>

            {/* 6 · Integraciones */}
            <Integrations id="integrations" copy={t.integrations} />
          </div>
        </div>
      </div>

      {/* 7 · CTA (placa blanca, como las de Pricing y About). Texto y botones lado a lado
          solo desde lg: en tablet el H2 quedaba en ~190 px ("Míralo con / tu propia / flota.");
          debajo de lg el texto va a todo el ancho y los botones en fila debajo (sm). */}
      <section className={`${shell} pb-16 md:pb-24`}>
        <Reveal>
          <div className="flex flex-col gap-8 rounded-plate border border-line-strong bg-surface px-5 py-10 shadow-plate sm:px-8 md:px-12 md:py-14 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            <div className="min-w-0">
              <h2 className="max-w-[22ch] font-display text-h2 text-ink">{t.cta.title}</h2>
              <p className="mt-4 max-w-[52ch] text-lead text-muted">{t.cta.sub}</p>
            </div>
            <div className="flex flex-none flex-col gap-3 sm:flex-row sm:items-center">
              <StartFree size="lg" fullWidth className="sm:w-auto" />
              <LangLink to="/pricing" className={`${btnLg(btnGhost)} w-full sm:w-auto`}>
                {t.cta.pricing}
              </LangLink>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  )
}
