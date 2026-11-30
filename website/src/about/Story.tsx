// Cabecera + historia (spec §13.1, id="story"): eyebrow ABOUT / NOSOTROS, H1 de página
// interna (§5.1) y 3 párrafos text-lead text-ink-2 (máx 62ch). EN = texto actual del sitio.
// Desktop (≥ lg): H1 a la izquierda (5 col) y la historia a la derecha (7 col); mobile: una
// columna. Sin Reveal: es el primer viewport (el H1 es el LCP y nunca hace fade-in).
import { SectionHead } from '../components/SectionHead'
import { useCopy } from '../components/i18n'
import { shell } from '../ui'

const EN = {
  eyebrow: 'About',
  title: 'Forged inside a working fleet.',
  paras: [
    'Rigsmith was not designed in a pitch deck. It started inside a real operation: 430 units across five terminals, a shop paying over $500 a month for a legacy suite, and a compliance workflow held together by spreadsheets.',
    'So it got built beside the shop, one working feature at a time. First the daily DVIR boards, because that was the morning fire. Then preventive maintenance on real synced mileage. Then work orders, and the AI scan that writes them from the shop’s own invoices in about three seconds. Piece by piece, the old suite had nothing left to do.',
    'That fleet runs on Rigsmith in production today. The numbers on this site are not projections; they are its working numbers.',
  ],
}
const ES: typeof EN = {
  eyebrow: 'Nosotros',
  title: 'Forjado dentro de una flota que trabaja.',
  paras: [
    'Rigsmith no se diseñó en una presentación. Empezó dentro de una operación real: 430 unidades en cinco terminales, un taller que pagaba más de $500 al mes por un sistema legacy y un flujo de cumplimiento sostenido con hojas de cálculo.',
    'Así que se construyó al lado del taller, una función que sirve a la vez. Primero los tableros diarios de DVIR, porque ese era el incendio de cada mañana. Después el mantenimiento preventivo con millaje real sincronizado. Luego las órdenes de trabajo y el escaneo con IA que las escribe desde las propias facturas del taller en unos tres segundos. Pieza por pieza, al sistema viejo no le quedó nada por hacer.',
    'Esa flota corre hoy en producción con Rigsmith. Los números de este sitio no son proyecciones: son sus números de trabajo.',
  ],
}

export default function Story() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <section id="story" aria-labelledby="story-title" className={`${shell} pb-16 pt-12 md:pb-24 md:pt-20`}>
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-6">
        <SectionHead as="h1" id="story-title" eyebrow={t.eyebrow} title={t.title} className="lg:col-span-5" />
        {/* lg: la historia arranca a la altura del H1 (debajo del eyebrow de la izquierda). */}
        <div className="space-y-5 lg:col-span-7 lg:pt-[1.95rem]">
          {t.paras.map((p) => (
            <p key={p.slice(0, 24)} className="max-w-[62ch] text-lead text-ink-2">
              {p}
            </p>
          ))}
        </div>
      </div>
    </section>
  )
}
