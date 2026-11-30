// CTA de About (spec §13.7): placa blanca sobre bg. "Put it on your fleet." + sub, StartFree
// (rojo: registra el CTA primario, el del nav pasa a ink mientras se ve) + "See the features".
// Mobile: CTAs apilados a ancho completo. 640–1023: texto a todo el ancho y los dos botones en
// fila debajo (en tablet, texto y botones lado a lado dejaban el H2 ES en ~130 px). ≥ lg: lado a lado.
import Reveal from '../components/Reveal'
import { StartFree } from '../components/StartFree'
import { LangLink, useCopy } from '../components/i18n'
import { btnGhost, btnLg, section, shell } from '../ui'

const EN = {
  title: 'Put it on your fleet.',
  sub: 'Free to start. If it does not earn its keep, export your data and walk.',
  features: 'See the features',
}
const ES: typeof EN = {
  title: 'Ponlo a trabajar en tu flota.',
  sub: 'Empezar es gratis. Si no se gana su lugar, exporta tus datos y listo.',
  features: 'Ver las funciones',
}

/** `afterBand`: la sección anterior es una banda (Contacto con email): necesita su propio aire arriba. */
export default function AboutCta({ afterBand = false }: { afterBand?: boolean }) {
  const t = useCopy({ en: EN, es: ES })
  return (
    // Sin padding superior detrás de Valores (que ya cierra con su py-16/24); con aire si viene
    // detrás de la banda de Contacto.
    <section aria-labelledby="about-cta-title" className={`${shell} ${afterBand ? section : 'pb-16 md:pb-24'}`}>
      <Reveal className="flex flex-col gap-8 rounded-plate border border-line-strong bg-surface px-5 py-10 shadow-plate sm:px-8 md:px-12 md:py-14 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
        <div>
          <h2 id="about-cta-title" className="max-w-[20ch] font-display text-h2 text-ink">
            {t.title}
          </h2>
          <p className="mt-4 max-w-[48ch] text-lead text-muted">{t.sub}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:flex-none">
          <StartFree size="lg" fullWidth className="sm:w-auto" />
          <LangLink to="/features" className={`${btnLg(btnGhost)} w-full sm:w-auto`}>
            {t.features}
          </LangLink>
        </div>
      </Reveal>
    </section>
  )
}
