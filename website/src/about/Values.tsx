// Valores (spec §13.5, id="values"): UNA placa tipo hoja técnica con 3 filas numeradas
// (01/02/03 mono · título · cuerpo) separadas por hairlines; no tres cards idénticas.
// Desktop: columnas fijas de hoja (n.º | regla | qué significa). Mobile: una columna.
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { useCopy } from '../components/i18n'
import { plate, section, shell } from '../ui'

const EN = {
  title: 'Three rules the product lives by.',
  rules: [
    {
      title: 'Blue-collar first',
      body: 'Built beside the mechanics who use it, for hands that wear gloves. If a feature slows the shop down, it does not ship.',
    },
    {
      title: 'Transparent',
      body: 'Public pricing, monthly billing, and your data exports to CSV any day you want it. No quote calls, no hostage data.',
    },
    {
      title: 'Fast',
      body: 'A three-second invoice scan set the bar. Every screen is expected to keep up with the person using it.',
    },
  ],
}
const ES: typeof EN = {
  title: 'Tres reglas que sigue el producto.',
  rules: [
    {
      title: 'Primero el taller',
      body: 'Hecho al lado de los mecánicos que lo usan, para manos con guantes. Si una función frena al taller, no sale.',
    },
    {
      title: 'Transparente',
      body: 'Precios públicos, cobro mensual y tus datos se exportan a CSV el día que quieras. Sin llamadas para cotizar, sin datos secuestrados.',
    },
    {
      title: 'Rápido',
      body: 'Un escaneo de factura de tres segundos puso la vara. Cada pantalla tiene que seguirle el ritmo a quien la usa.',
    },
  ],
}

export default function Values() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <section id="values" aria-labelledby="values-title" className={section}>
      <div className={shell}>
        <Reveal>
          <SectionHead id="values-title" title={t.title} />
        </Reveal>
        <Reveal delay={0.06} className="mt-10 md:mt-12">
          <ol role="list" className={`${plate} divide-y divide-line shadow-plate`}>
            {t.rules.map((r, i) => (
              <li
                key={r.title}
                className="grid gap-x-6 gap-y-2 px-5 py-6 md:grid-cols-12 md:items-baseline md:px-8 md:py-8"
              >
                <span aria-hidden="true" className="font-mono text-ui font-medium text-muted tnum md:col-span-1">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="font-display text-h3 text-ink md:col-span-3">{r.title}</h3>
                <p className="max-w-[60ch] text-body text-ink-2 md:col-span-8">{r.body}</p>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  )
}
