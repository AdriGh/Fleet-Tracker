// CTA final de /pricing (spec §12.1.6): placa blanca sobre bg; ≥ lg: título + sub a la
// izquierda y StartFree a la derecha. Debajo de lg, apilado (como AboutCta): en tablet, lado a
// lado dejaba el H2 ES en ~320 px y partía "Quédate porque / funciona.". El botón va a ancho
// completo en mobile y a su ancho desde sm (alineado a la izquierda, bajo el texto).
// StartFree rojo registra el CTA primario: mientras se ve, el CTA del nav pasa a ink (una
// sola zona roja).
// El título son dos oraciones cortas: cada una en su propia línea, así el corte cae entre
// ellas y nunca a mitad de una ("Start free. Stay / because it works."). Si la segunda no
// entra (mobile), se parte sola y balanceada. El espacio entre los spans mantiene el texto
// accesible y el textContent idénticos al copy de §12.
import Reveal from '../components/Reveal'
import { StartFree } from '../components/StartFree'
import { useCopy } from '../components/i18n'
import { section, shell } from '../ui'

const EN = {
  title: ['Start free.', 'Stay because it works.'] as [string, string],
  sub: 'Thirty days free. No card, no call, no contract.',
}
const ES: typeof EN = {
  title: ['Empieza gratis.', 'Quédate porque funciona.'],
  sub: 'Treinta días gratis. Sin tarjeta, sin llamadas, sin contrato.',
}

const TITLE_ID = 'pricing-cta-title'

export default function PricingCta() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <section aria-labelledby={TITLE_ID} className={`${shell} ${section}`}>
      <Reveal className="flex flex-col gap-8 rounded-plate border border-line-strong bg-surface px-5 py-10 shadow-plate sm:px-8 md:px-12 md:py-14 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
        <div>
          <h2 id={TITLE_ID} className="font-display text-h2 text-ink">
            <span className="block">{t.title[0]}</span> <span className="block">{t.title[1]}</span>
          </h2>
          <p className="mt-4 max-w-[48ch] text-lead text-muted">{t.sub}</p>
        </div>
        {/* En columna (flex-col) el ítem se estira aunque sea w-auto: sm:self-start lo deja a su
            ancho; en fila (lg) vuelve a centrarse en vertical (items-center). */}
        <StartFree size="lg" fullWidth className="sm:w-auto sm:self-start lg:self-auto lg:flex-none" />
      </Reveal>
    </section>
  )
}
