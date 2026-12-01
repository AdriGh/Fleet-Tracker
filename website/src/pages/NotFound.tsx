// 404 (spec §14.3): "This unit isn't on the map." Un punto `control` quieto sobre la
// grilla de plano .rs-grid (sin animación). Se renderiza en el idioma del path.
// El "→" del link es el ícono ArrowRight (como los demás links terciarios: fuera del subrayado
// y sin leerse en voz alta).
import { ArrowRight } from '@phosphor-icons/react'
import { LangLink, useCopy } from '../components/i18n'
import { link, shell } from '../ui'

const EN = {
  title: 'This unit isn’t on the map.',
  body: 'The page you’re looking for moved or never existed.',
  back: 'Back to home',
}
const ES: typeof EN = {
  title: 'Esta unidad no está en el mapa.',
  body: 'La página que buscas se movió o nunca existió.',
  back: 'Volver al inicio',
}

export default function NotFound() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <section className="py-16 md:py-24">
      <div className={`${shell} grid items-center gap-10 md:grid-cols-12 md:gap-6`}>
        <div className="md:col-span-6">
          <h1 className="max-w-[16ch] font-display text-[clamp(2.25rem,1.4rem+2.6vw,3.5rem)] font-bold leading-none tracking-[-0.035em] text-ink">
            {t.title}
          </h1>
          <p className="mt-5 max-w-[46ch] text-lead text-muted">{t.body}</p>
          <p className="mt-8">
            <LangLink to="/" className={`${link} inline-flex min-h-11 items-center gap-1.5 text-[15px]`}>
              {t.back}
              <ArrowRight aria-hidden="true" size={14} weight="bold" />
            </LangLink>
          </p>
        </div>
        <div aria-hidden="true" className="relative h-56 md:col-span-6 md:h-[360px]">
          <div className="rs-grid absolute inset-0" />
          <span className="absolute left-1/2 top-[40%] h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-control" />
        </div>
      </div>
    </section>
  )
}
