// Hero + El Puente (spec §9.1, §10). El hero ES el moat: el H1 cuenta la falla de las 2:14 a.m.
// y el instrumento la hace pasar en el primer viewport. useBridge() vive acá UNA vez: el LED del
// H1 y el instrumento leen el mismo estado. El H1 nunca hace fade-in (es el LCP).
// Video de fondo (HeroBackdrop, spec §9.1.1): va en la franja a todo ancho del eyebrow y el H1 y
// se desvanece en la fila del lead y los CTAs, antes del instrumento (que queda sobre su grilla).
// La sección es `isolate`: el fondo (-z-10) pinta detrás de todo el texto del hero y nunca encima.
import { Fragment, useEffect, useRef, type MouseEvent } from 'react'
import { ArrowDown } from '@phosphor-icons/react'
import { LiveDot } from '../components/LiveDot'
import { StartFree } from '../components/StartFree'
import { useCopy } from '../components/i18n'
import { PROOF } from '../config'
import { PER_ASSET, TRIAL_DAYS } from '../lib/pricing'
import { btnGhost, btnLg, eyebrow, shell } from '../ui'
import { Instrument } from '../experience/bridge/Instrument'
import { ledOn } from '../experience/bridge/reducer'
import { useBridge } from '../experience/bridge/useBridge'
import HeroBackdrop from './HeroBackdrop'

const EN = {
  eyebrow: 'Fleet maintenance · Shop × cold chain',
  h1a: 'A reefer faults at',
  h1b: 'The work order opens itself.',
  lead:
    'Rigsmith is the shop software that talks to your reefers. A fault opens its own work order — unit, fault and temps attached — and your shop closes it like any other job. All on the ELD you already pay for.',
  watch: 'Watch it happen',
  micro: (days: number, price: number) => `${days} days free · no card · then $${price} per asset/mo`,
  // Sello "LIVE IN PRODUCTION · 430 UNITS · 5 TERMINALS", en dos piezas para cortar limpio.
  stampLead: 'Live in production',
  stampFacts: (units: number, terminals: number) => `${units} units · ${terminals} terminals`,
}
const ES: typeof EN = {
  eyebrow: 'Mantenimiento de flota · Taller × cadena de frío',
  // "a las" va con espacio duro (U+00A0): la línea nunca termina en la preposición ("…falla a / las").
  h1a: 'Un reefer falla a las',
  h1b: 'La orden de trabajo se abre sola.',
  lead:
    'Rigsmith es el software de taller que le habla a tus reefers. Una falla abre su propia orden de trabajo —con la unidad, la falla y las temperaturas— y tu taller la cierra como cualquier otro trabajo. Todo sobre el ELD que ya pagas.',
  watch: 'Míralo pasar',
  micro: (days: number, price: number) => `${days} días gratis · sin tarjeta · luego $${price} por unidad al mes`,
  stampLead: 'En producción',
  stampFacts: (units: number, terminals: number) => `${units} unidades · ${terminals} terminales`,
}

/** LED del H1: off (line-heavy) → alarm (brand-bright + halo que se apaga a los 1.2 s; el punto
 *  queda rojo mientras la alarma de temperatura siga activa) → cool (vuelve a acero en 360 ms). */
function Led({ on, reduced }: { on: boolean; reduced: boolean }) {
  const halo = useRef<HTMLSpanElement>(null)
  const prev = useRef(on)
  useEffect(() => {
    if (on && !prev.current && !reduced) {
      halo.current?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], {
        duration: 1200,
        easing: 'ease-out',
      })
    }
    prev.current = on
  }, [on, reduced])
  return (
    <span
      aria-hidden="true"
      className="relative mr-[0.2em] inline-block h-[0.18em] w-[0.18em] -translate-y-[0.14em] rounded-full bg-line-heavy align-middle"
    >
      <span
        className="absolute inset-0 rounded-full bg-brand-bright"
        style={{ opacity: on ? 1 : 0, transition: on ? 'none' : 'opacity 360ms cubic-bezier(0.2, 0.7, 0.2, 1)' }}
      />
      <span
        ref={halo}
        className="absolute inset-0 rounded-full opacity-0"
        style={{ boxShadow: '0 0 0.35em color-mix(in oklab, var(--color-brand-bright) 60%, transparent)' }}
      />
    </span>
  )
}

/** Texto con separadores " · " que solo corta DESPUÉS de un "·": cada tramo va en nowrap con su
 *  "·" pegado al final (nunca "CADENA / DE FRÍO" ni una línea que empiece con "·"). El texto y el
 *  nombre accesible quedan iguales. */
function Dotted({ text }: { text: string }) {
  const parts = text.split(' · ')
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="whitespace-nowrap">{i < parts.length - 1 ? `${part} ·` : part}</span>
        </Fragment>
      ))}
    </>
  )
}

export default function Hero() {
  const t = useCopy({ en: EN, es: ES })
  const bridge = useBridge()

  const onWatch = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    bridge.act.watch()
  }

  return (
    <section id="top" aria-labelledby="hero-title" className="relative isolate overflow-x-clip">
      {/* Franja a todo ancho del titular: contiene el fondo en video (y su botón de pausa). */}
      <div className="relative">
        <HeroBackdrop />
        <div className={`${shell} pt-10 md:pt-14`}>
          <p className={eyebrow}>
            <Dotted text={t.eyebrow} />
          </p>
          {/* Una oración por bloque a todo ancho (el balance de cada una no cruza la otra): 2 líneas
              desde md y 4 alineadas a las oraciones en el celular. El ' ' entre bloques deja igual el
              texto y el nombre accesible.
              El <time> mono va con line-height 0: el cambio de fuente (fallback → Geist Mono) no mueve
              las líneas del H1 (CLS); su word-spacing negativo iguala el espacio de "2:14 a.m." al de
              Space Grotesk (el espacio de Geist Mono mide 2.4 veces más). */}
          <h1 id="hero-title" className="mt-4 font-display text-h1 text-ink">
            <span className="block">
              {t.h1a}{' '}
              <span className="whitespace-nowrap">
                <Led on={ledOn(bridge.state)} reduced={bridge.reduced} />
                <time
                  dateTime="02:14"
                  className="font-mono text-[0.9em] font-semibold leading-[0] tracking-[-0.02em] [word-spacing:-0.34em] tnum"
                >
                  2:14 a.m.
                </time>
              </span>
            </span>{' '}
            <span className="block">{t.h1b}</span>
          </h1>
        </div>
      </div>
      <div className={`${shell} pb-16 md:pb-24`}>
        <div className="mt-6 grid gap-6 md:grid-cols-12 md:items-end">
          <p className="max-w-[62ch] text-lead text-muted md:col-span-7">{t.lead}</p>
          <div className="flex flex-col gap-2.5 md:col-span-5 md:items-end md:text-right">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap md:justify-end">
              <StartFree size="lg" fullWidth className="sm:w-auto" />
              <a href="#reefer-bridge" onClick={onWatch} className={`${btnLg(btnGhost)} w-full sm:w-auto`}>
                {t.watch}
                <ArrowDown aria-hidden="true" size={18} weight="bold" className="flex-none" />
              </a>
            </div>
            <p className="text-small text-muted">
              <Dotted text={t.micro(TRIAL_DAYS, PER_ASSET)} />
            </p>
            {/* Una línea desde lg; antes (390 px y la columna angosta de tablet) corta después de
                "Live in production": nunca queda un "·" colgando al final de una línea. */}
            <p className="inline-flex items-start gap-2 self-start rounded-md border border-line-strong bg-surface px-2 py-1 text-left font-mono text-label uppercase leading-[1.45] text-faint md:self-end lg:items-center lg:leading-[1.2]">
              <LiveDot tone="ok" className="mt-[0.39em] lg:mt-0" />
              <span>
                <span className="whitespace-nowrap">{t.stampLead}</span>{' '}
                <span className="hidden lg:inline">· </span>
                <br className="lg:hidden" />
                <span className="whitespace-nowrap">{t.stampFacts(PROOF.units, PROOF.terminals)}</span>
              </span>
            </p>
          </div>
        </div>
        <div className="relative isolate mt-8">
          <div
            aria-hidden="true"
            className="rs-grid pointer-events-none absolute -inset-x-4 -inset-y-8 -z-10 sm:-inset-x-6 md:-inset-x-16 md:-inset-y-14"
          />
          <Instrument bridge={bridge} />
        </div>
      </div>
    </section>
  )
}
