// Footer (spec §14.2): bg-surface-2 + border-t line-strong. Marca + tagline · Producto ·
// Empresa · Idioma (LangSwitch md). Fila inferior: © año · Entrar a la app · toggle de
// Efectos (Segmented sm, persistido en 'rs-effects'); si el SO pide movimiento reducido,
// "On" queda deshabilitado y se muestra "Reduced · set by your system".
// "Contact" solo con contactHref() (§19.1): sin email, /about#contact es un ancla vacía.
// El toggle muestra la opción elegida al instante (valor local) y el cambio global de
// efectos llega en una transición (INP: el click no espera el re-render de todo el sitio).
// Uso: <Footer />
import { useEffect, useState } from 'react'
import Logo from './Logo'
import { LangLink, useCopy } from './i18n'
import { LangSwitch } from './LangSwitch'
import { Segmented } from './Segmented'
import { useEffectsSetting } from './effects'
import { APP_URL, contactHref } from '../config'
import { shell } from '../ui'

const CONTACT = '/about#contact'

const EN = {
  tagline: 'Your fleet, forged right.',
  blurb:
    'Shop software that talks to your reefers — work orders, parts, PM/DOT and AI invoice scanning on the ELD you already pay for.',
  cols: [
    {
      title: 'Product',
      links: [
        { to: '/features', label: 'Features' },
        { to: '/pricing', label: 'Pricing' },
        { to: '/features#integrations', label: 'Integrations' },
      ],
    },
    {
      title: 'Company',
      links: [
        { to: '/about', label: 'About' },
        { to: CONTACT, label: 'Contact' },
      ],
    },
  ],
  language: 'Language',
  rights: (y: number) => `© ${y} Rigsmith. All rights reserved.`,
  login: 'Log in to the app',
  effects: 'Effects',
  effectsLabel: 'Motion effects',
  on: 'On',
  reduced: 'Reduced',
  bySystem: 'Reduced · set by your system',
}
const ES: typeof EN = {
  tagline: 'Tu flota, forjada como se debe.',
  blurb:
    'Software de taller que le habla a tus reefers: órdenes de trabajo, partes, PM/DOT y escaneo de facturas con IA, sobre el ELD que ya pagas.',
  cols: [
    {
      title: 'Producto',
      links: [
        { to: '/features', label: 'Funciones' },
        { to: '/pricing', label: 'Precios' },
        { to: '/features#integrations', label: 'Integraciones' },
      ],
    },
    {
      title: 'Empresa',
      links: [
        { to: '/about', label: 'Nosotros' },
        { to: CONTACT, label: 'Contacto' },
      ],
    },
  ],
  language: 'Idioma',
  rights: (y: number) => `© ${y} Rigsmith. Todos los derechos reservados.`,
  login: 'Entrar a la app',
  effects: 'Efectos',
  effectsLabel: 'Efectos de movimiento',
  on: 'Activados',
  reduced: 'Reducidos',
  bySystem: 'Reducidos · lo pide tu sistema',
}

export default function Footer() {
  const t = useCopy({ en: EN, es: ES })
  const { mode, system, setMode } = useEffectsSetting()
  const [pending, setPending] = useState<'full' | 'reduced' | null>(null)
  const value = system ? 'reduced' : (pending ?? mode)
  useEffect(() => {
    if (pending !== null && pending === mode) setPending(null)
  }, [pending, mode])
  const hasContact = contactHref() !== null

  return (
    <footer className="border-t border-line-strong bg-surface-2">
      <div className={`${shell} grid grid-cols-2 gap-x-6 gap-y-10 py-14 md:grid-cols-[1.7fr_1fr_1fr_1fr] md:py-16`}>
        <div className="col-span-2 max-w-sm md:col-span-1">
          <Logo />
          <p className="mt-4 text-small text-muted">
            <span className="font-semibold text-ink">{t.tagline}</span> {t.blurb}
          </p>
        </div>
        {t.cols.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className="text-small font-semibold text-ink">{c.title}</p>
            <ul className="mt-3">
              {c.links
                .filter((l) => l.to !== CONTACT || hasContact)
                .map((l) => (
                  <li key={l.to}>
                    <LangLink
                      to={l.to}
                      className="inline-flex min-h-10 items-center text-small text-muted transition-colors hover:text-ink"
                    >
                      {l.label}
                    </LangLink>
                  </li>
                ))}
            </ul>
          </nav>
        ))}
        <div className="col-span-2 md:col-span-1">
          <p className="text-small font-semibold text-ink">{t.language}</p>
          <LangSwitch size="md" className="mt-4" />
        </div>
      </div>

      <div className="border-t border-line-strong">
        <div className={`${shell} flex flex-col gap-4 py-6 md:flex-row md:items-center md:justify-between`}>
          <p className="text-[13px] text-faint">{t.rights(new Date().getFullYear())}</p>
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8">
            <a
              href={APP_URL}
              className="inline-flex min-h-10 items-center text-[13px] font-semibold text-muted transition-colors hover:text-ink"
            >
              {t.login}
            </a>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-label uppercase text-faint">{t.effects}</span>
              <Segmented
                size="sm"
                label={t.effectsLabel}
                value={value}
                onChange={(v) => {
                  setPending(v)
                  setMode(v)
                }}
                options={[
                  { value: 'full', label: t.on, disabled: system },
                  { value: 'reduced', label: system ? t.bySystem : t.reduced },
                ]}
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}
