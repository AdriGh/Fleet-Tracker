// Contacto (spec §13.6, id="contact"): solo si contactHref() no es null. Sin email no se
// renderiza nada que apunte a sí mismo; queda el wrapper vacío con el id para no romper
// el ancla /about#contact del footer (aterriza justo arriba del CTA).
// Gate de verdad (§3, §19.4): "— in English or Spanish" / "en inglés o en español" promete
// atención en español; solo se muestra con FLAGS.spanishSupport. Sin el flag, el título es la
// primera parte del mismo copy ("Talk to us." / "Hablemos."). Cargar CONTACT_EMAIL no
// habilita la promesa: el email y el flag son dos decisiones del dueño, independientes.
import { EnvelopeSimple } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { useCopy } from '../components/i18n'
import { CONTACT_EMAIL, FLAGS, contactHref } from '../config'
import { band, btnGhost, section, shell } from '../ui'

const EN = {
  /** Con FLAGS.spanishSupport (soporte en español confirmado por el dueño). */
  title: 'Talk to us — in English or Spanish.',
  /** Sin el flag: la misma frase sin la promesa de idioma. */
  titleNoEs: 'Talk to us.',
  body: 'Running 300+ units, migrating from a legacy suite, or just want a walkthrough? Write us.',
}
const ES: typeof EN = {
  title: 'Hablemos, en inglés o en español.',
  titleNoEs: 'Hablemos.',
  body: '¿Tienes más de 300 unidades, vienes de un sistema legacy o quieres que te lo enseñemos? Escríbenos.',
}

export default function Contact() {
  const t = useCopy({ en: EN, es: ES })
  const href = contactHref()
  if (!href) return <div id="contact" />
  return (
    <section id="contact" aria-labelledby="contact-title" className={band}>
      <Reveal className={`${shell} ${section} grid gap-8 md:grid-cols-12 md:items-end md:gap-6`}>
        <SectionHead
          id="contact-title"
          title={FLAGS.spanishSupport ? t.title : t.titleNoEs}
          sub={t.body}
          className="md:col-span-8"
        />
        <div className="md:col-span-4 md:justify-self-end">
          <a href={href} className={`${btnGhost} w-full sm:w-auto`}>
            <EnvelopeSimple aria-hidden="true" size={18} weight="bold" className="flex-none" />
            <span className="font-mono text-[14px]">{CONTACT_EMAIL.trim()}</span>
          </a>
        </div>
      </Reveal>
    </section>
  )
}
