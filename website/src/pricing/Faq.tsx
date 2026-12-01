// FAQ de /pricing (spec §12.1.5, §12.2): banda blanca; una sola placa con filas
// <details>/<summary> nativas (Enter/Espacio abren y cierran; buscar en la página las
// expande) separadas por hairline. Ícono "+" ink que rota 45° al abrir (con efectos
// reducidos el CSS global deja la transición en 1 ms). Filas ≥ 56 px (táctil). Anillo de
// foco hacia adentro (offset −3 px, con `!`: el :focus-visible global no está en capa).
// Respuestas honestas según los gates de §3 (sin control remoto del reefer, sin
// contabilidad integrada, la app en español se promete "en camino", no entregada).
// Keys por posición (no por texto): cambiar de idioma no cierra la respuesta abierta.
import Reveal from '../components/Reveal'
import { useCopy } from '../components/i18n'
import { contactHref } from '../config'
import { TRIAL_DAYS } from '../lib/pricing'
import { band, h2, section, shell } from '../ui'
import { PlusIcon } from './icons'

// `ask`: invitación a escribirnos al final de la respuesta. Solo se muestra si hay email
// (contactHref() no es null, §7.2/§19.1): sin canal de contacto, no se le pide nada al visitante.
type Item = { q: string; a: string; ask?: string }

// Espacio duro: "reefer → work order" / "reefer → orden" es una sola idea; la flecha nunca
// empieza ni termina una línea.
const NB = '\u00a0'

const EN = {
  title: 'The straight answers.',
  items: [
    {
      q: 'Is there a contract?',
      a: `No. Your first ${TRIAL_DAYS} days are free with no card, then every plan bills monthly and you can cancel anytime. Your data exports to CSV whenever you want it.`,
    },
    {
      q: 'How do you count assets?',
      a: 'Active trucks, trailers and chassis in your fleet. Archived units are free.',
    },
    {
      q: 'Are users really unlimited?',
      a: 'Yes. Dispatchers, mechanics, drivers, office. Per-seat pricing is how legacy suites punish you for growing; we price per asset instead.',
    },
    {
      q: 'Is the AI scanning extra?',
      a: 'Not on Fleet or Premium: invoice scanning is included, under fair use on Fleet and with no cap on Premium, during the trial too. Basic doesn’t include it.',
    },
    {
      q: 'Which ELDs do you support?',
      a: 'Rigsmith is telematics-agnostic. Major ELDs sync today and the adapter framework was built to add yours fast.',
      ask: 'Tell us what you run.',
    },
    {
      q: 'How long does setup take?',
      a: 'An afternoon, not a quarter. Connect the ELD, invite your team, scan your first invoice the same day.',
    },
    // GATE: confirmar con el dueño (§19) — suscripción OEM a cargo del cliente y cadena de frío
    // incluida en Fleet y Premium (no en Basic). Si "Cold Chain Control" pasa a add-on, cambiar
    // esta respuesta el mismo día.
    {
      q: 'Do I need anything for my reefers?',
      a: `Your reefers’ OEM telematics subscription, which many newer units ship with. Rigsmith reads it; cold chain monitoring and reefer${NB}→${NB}work${NB}order are included in Fleet and Premium (not in Basic).`,
    },
    {
      q: 'Is it in Spanish?',
      a: 'This site, yes. The app’s interface is in English today and the full Spanish app is on the way. Tech notes are stored exactly as written, in any language.',
    },
  ] as Item[],
}

const ES: typeof EN = {
  title: 'Respuestas directas.',
  items: [
    {
      q: '¿Hay contrato?',
      a: `No. Tus primeros ${TRIAL_DAYS} días son gratis y sin tarjeta; después, todos los planes se cobran mes a mes y cancelas cuando quieras. Tus datos se exportan a CSV cuando quieras.`,
    },
    {
      q: '¿Cómo cuentan las unidades?',
      a: 'Tractores, tráilers y chasis activos en tu flota. Las unidades archivadas no se cobran.',
    },
    {
      q: '¿De verdad los usuarios son ilimitados?',
      a: 'Sí. Despachadores, mecánicos, choferes, oficina. Cobrar por asiento es como los sistemas legacy te castigan por crecer; nosotros cobramos por unidad.',
    },
    {
      q: '¿El escaneo con IA se cobra aparte?',
      a: 'En Fleet y Premium, no: el escaneo de facturas está incluido, con uso razonable en Fleet y sin tope en Premium, también durante la prueba. Basic no lo incluye.',
    },
    {
      q: '¿Qué ELD soportan?',
      a: 'Rigsmith no depende de una telemática. Los ELD principales ya se sincronizan y el framework de adaptadores se hizo para sumar el tuyo rápido.',
      ask: 'Cuéntanos cuál usas.',
    },
    {
      q: '¿Cuánto tarda la instalación?',
      a: 'Una tarde, no un trimestre. Conecta el ELD, invita a tu equipo y escanea tu primera factura el mismo día.',
    },
    // GATE: confirmar con el dueño (§19) — misma respuesta que en EN; cambiar ambas juntas.
    {
      q: '¿Necesito algo para mis reefers?',
      a: `La suscripción de telemática OEM de tus reefers, que muchas unidades nuevas ya traen. Rigsmith la lee; el monitoreo de cadena de frío y reefer${NB}→${NB}orden están incluidos en Fleet y Premium (no en Basic).`,
    },
    {
      q: '¿Está en español?',
      a: 'Este sitio, sí. La interfaz de la app hoy está en inglés y la app completa en español viene en camino. Las notas del técnico se guardan tal como se escriben, en cualquier idioma.',
    },
  ],
}

const TITLE_ID = 'pricing-faq-title'

export default function Faq() {
  const t = useCopy({ en: EN, es: ES })
  const mail = contactHref()
  return (
    <section id="faq" aria-labelledby={TITLE_ID} className={`${band} ${section}`}>
      <div className={`${shell} grid gap-10 lg:grid-cols-12 lg:gap-x-16`}>
        <Reveal className="lg:sticky lg:top-28 lg:col-span-4 lg:self-start">
          <h2 id={TITLE_ID} className={`${h2} max-w-[14ch]`}>
            {t.title}
          </h2>
        </Reveal>

        <Reveal delay={0.06} className="lg:col-span-8">
          <div className="rounded-card border border-line-strong bg-surface shadow-plate">
            {t.items.map((it, i) => (
              <details key={i} className="group/item border-t border-line first:border-t-0">
                <summary className="group/q flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-[15px] px-5 py-4 focus-visible:outline-offset-[-3px]! md:px-6 [&::-webkit-details-marker]:hidden">
                  <span className="font-display text-[1.0625rem] font-semibold leading-snug tracking-[-0.01em] text-ink">
                    {it.q}
                  </span>
                  <span className="grid size-8 flex-none place-items-center rounded-full text-ink transition-colors duration-150 group-hover/q:bg-surface-2">
                    <PlusIcon className="size-4 transition-transform duration-200 ease-out-soft group-open/item:rotate-45" />
                  </span>
                </summary>
                <p className="max-w-[64ch] pb-5 pl-5 pr-14 text-body text-ink-2 md:pb-6 md:pl-6 md:pr-16">
                  {mail && it.ask ? `${it.a} ${it.ask}` : it.a}
                </p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
