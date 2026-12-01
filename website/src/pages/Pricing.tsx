// /pricing y /es/pricing (spec §12, §17.6): cabecera · planes (#plans) · calculadora
// (#calculator, banda blanca) · primeros 30 días (#first-30-days) · FAQ (#faq, banda
// blanca) · CTA. Todo claro (placas blancas/zinc; nada oscuro). Precio SOLO desde
// lib/pricing. Las secciones viven en src/pricing/.
// Deep links (#calculator, #faq…): ScrollManager reintenta hasta 10 s; además, por si acaso,
// esta página hace el salto al montarse (respaldo inofensivo de la carga lazy en frío).
import { useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { SectionHead } from '../components/SectionHead'
import { useCopy } from '../components/i18n'
import { TRIAL_DAYS } from '../lib/pricing'
import { shell } from '../ui'
import Plans from '../pricing/Plans'
import Calculator from '../pricing/Calculator'
import FirstThirtyDays from '../pricing/FirstThirtyDays'
import Faq from '../pricing/Faq'
import PricingCta from '../pricing/PricingCta'

// H1 = tres oraciones cortas: espacio duro dentro de cada una, así los cortes caen entre
// oraciones ("Por unidad. / Tres planes. / Sin letra pequeña.") y nunca a mitad de una.
// Tres planes (Basic, Fleet, Premium; dueño 2026-12-01): ya no es "un plan con todo".
// "Sin letra pequeña." (≈293 px a 36 px) conserva un corte antes de "pequeña.": a 320 px
// el H1 tiene 288 px y, sin ese corte, desbordaría.
const NB = '\u00a0'

const EN = {
  eyebrow: 'Pricing',
  title: `Per${NB}asset. Three${NB}plans. No${NB}fine${NB}print.`,
  lead: `Unlimited users on every plan, monthly billing, cancel anytime — and your first ${TRIAL_DAYS} days are free, no card.`,
}
const ES: typeof EN = {
  eyebrow: 'Precios',
  title: `Por${NB}unidad. Tres${NB}planes. Sin${NB}letra pequeña.`,
  lead: `Usuarios ilimitados en todos los planes, cobro mensual, cancela cuando quieras, y tus primeros ${TRIAL_DAYS} días son gratis, sin tarjeta.`,
}

/** Salto al ancla del hash al montar (respaldo de ScrollManager para la carga lazy en frío). */
function useMountHashScroll() {
  const { hash } = useLocation()
  const initial = useRef(hash)
  useLayoutEffect(() => {
    const raw = initial.current.slice(1)
    if (!raw) return
    let id = raw
    try {
      id = decodeURIComponent(raw)
    } catch {
      /* hash mal formado: usar crudo */
    }
    document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])
}

export default function Pricing() {
  const t = useCopy({ en: EN, es: ES })
  useMountHashScroll()
  return (
    <>
      <header className={`${shell} pb-10 pt-12 md:pb-14 md:pt-20`}>
        {/* Centrada sobre las placas (también centradas). Lead centrado => balance; lleva `!`
            porque el `:where(p){text-wrap:pretty}` global no está en capa y le gana a utilidades. */}
        <SectionHead
          as="h1"
          align="center"
          eyebrow={t.eyebrow}
          title={t.title}
          sub={t.lead}
          className="[&>p:last-child]:text-balance!"
        />
      </header>
      <Plans />
      <Calculator />
      <FirstThirtyDays />
      <Faq />
      <PricingCta />
    </>
  )
}
