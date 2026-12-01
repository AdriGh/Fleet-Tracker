// Nav (spec §14.1): 64 px, sticky, bg-bg/85 + blur; hairline que aparece tras 8 px de
// scroll. Links centrados desde 1024 px (en ES no entran a 768). El CTA del nav es ink
// mientras haya un CTA primario de la página en vista y rojo cuando es el único primario.
// <1024: logo · LangSwitch · (≥640 CTA compacto) · menú 44×44 con hoja blanca a alto
// completo (Esc cierra y devuelve el foco, bloquea el scroll del body). Con la hoja abierta,
// lo que queda detrás (skip link, LangHint, <main>, footer) es `inert` y el CTA compacto pasa
// a ink (el primario rojo es el de la hoja). La hoja siempre está montada (`hidden` cerrada):
// aria-controls siempre apunta a un id que existe.
// Uso: <Nav />  (App lo monta una vez; el skip link y LangHint van en App)
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { List, X } from '@phosphor-icons/react'
import Logo from './Logo'
import { LangLink, LangNavLink, useCopy } from './i18n'
import { LangSwitch } from './LangSwitch'
import { useInPagePrimaryVisible } from './primaryCta'
import { APP_URL } from '../config'
import { btnPrimary, shell } from '../ui'

const EN = {
  nav: 'Primary',
  home: 'Rigsmith home',
  links: [
    { to: '/features', label: 'Features' },
    { to: '/pricing', label: 'Pricing' },
    { to: '/about', label: 'About' },
  ],
  login: 'Log in',
  cta: 'Start free',
  open: 'Open menu',
  close: 'Close menu',
}
const ES: typeof EN = {
  nav: 'Principal',
  home: 'Inicio de Rigsmith',
  links: [
    { to: '/features', label: 'Funciones' },
    { to: '/pricing', label: 'Precios' },
    { to: '/about', label: 'Nosotros' },
  ],
  login: 'Entrar',
  cta: 'Empieza gratis',
  open: 'Abrir menú',
  close: 'Cerrar menú',
}

const DESKTOP = '(min-width: 1024px)'

export default function Nav() {
  const t = useCopy({ en: EN, es: ES })
  const { pathname } = useLocation()
  const ctaInk = useInPagePrimaryVisible()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  // Hairline después de 8 px de scroll (solo cambia estado al cruzar el umbral).
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Cerrar el menú al navegar.
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // Menú abierto: Esc, bloqueo de scroll, fondo inerte y cierre al pasar a desktop.
  useEffect(() => {
    if (!open) return
    const html = document.documentElement
    const prevOverflow = html.style.overflow
    html.style.overflow = 'hidden'
    // Hermanos del <header> (skip link, LangHint, <main>, footer): fuera del árbol accesible y
    // del foco mientras la hoja los tapa. setAttribute: React 18 no tipa la prop `inert`.
    const hdr = button.current?.closest('header')
    const others = hdr?.parentElement ? [...hdr.parentElement.children].filter((el) => el !== hdr) : []
    others.forEach((el) => el.setAttribute('inert', ''))
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    const mq = window.matchMedia(DESKTOP)
    const onMq = () => mq.matches && setOpen(false)
    document.addEventListener('keydown', onKey)
    mq.addEventListener('change', onMq)
    return () => {
      html.style.overflow = prevOverflow
      others.forEach((el) => el.removeAttribute('inert'))
      document.removeEventListener('keydown', onKey)
      mq.removeEventListener('change', onMq)
    }
  }, [open])

  // Tab desde el último elemento de la hoja vuelve al botón (el foco no se pierde detrás).
  const onSheetKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || e.shiftKey) return
    const items = sheet.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
    if (items && items.length && document.activeElement === items[items.length - 1]) {
      e.preventDefault()
      button.current?.focus()
    }
  }

  // Sin clase de display acá: la pone el sitio de uso (`hidden sm:inline-flex`).
  // Ink también con la hoja abierta: su CTA a ancho completo es el primario en vista (§14.1).
  const cta =
    'min-h-10 items-center justify-center rounded-btn px-4 text-small font-semibold text-white ' +
    'transition-[background-color,box-shadow,transform] duration-300 ease-out-soft hover:-translate-y-px active:translate-y-px ' +
    (ctaInk || open ? 'bg-ink hover:bg-ink-2' : 'bg-btn shadow-cta hover:bg-btn-hover hover:shadow-cta-hover')

  return (
    <header className="sticky top-0 z-50">
      <div
        className={`border-b bg-bg/85 backdrop-blur-[14px] transition-colors duration-200 ${
          scrolled || open ? 'border-line-strong' : 'border-transparent'
        }`}
      >
        <nav
          aria-label={t.nav}
          className={`${shell} grid h-16 grid-cols-[1fr_auto] items-center gap-3 lg:grid-cols-[1fr_auto_1fr] lg:gap-6`}
        >
          <div className="flex min-w-0 items-center">
            {/* inline-flex: el lockup no se apoya en una línea de texto (quedaba ~6 px alto).
                py-1 compensa el -my-1 de la marca: el anillo de foco envuelve el SVG entero. */}
            <LangLink to="/" aria-label={t.home} className="inline-flex shrink-0 items-center rounded-[6px] py-1">
              <Logo />
            </LangLink>
          </div>

          <ul className="hidden items-center gap-8 lg:flex">
            {t.links.map((l) => (
              <li key={l.to}>
                <LangNavLink
                  to={l.to}
                  className={({ isActive }) =>
                    `inline-flex min-h-10 items-center text-small font-medium transition-colors ${
                      isActive
                        ? 'text-ink underline decoration-ink decoration-2 underline-offset-[6px]'
                        : 'text-muted hover:text-ink'
                    }`
                  }
                >
                  {l.label}
                </LangNavLink>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-end gap-2 sm:gap-3 lg:gap-5">
            <LangSwitch size="sm" />
            <a
              href={APP_URL}
              className="hidden min-h-10 items-center text-small font-semibold text-muted transition-colors hover:text-ink lg:inline-flex"
            >
              {t.login}
            </a>
            <a href={APP_URL} className={`hidden sm:inline-flex ${cta}`}>
              {t.cta}
            </a>
            <button
              ref={button}
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-btn text-ink transition-colors hover:bg-surface-2 lg:hidden"
              onClick={() => setOpen((v) => !v)}
              aria-label={open ? t.close : t.open}
              aria-expanded={open}
              aria-controls="mobile-menu"
            >
              {open ? <X size={24} aria-hidden="true" /> : <List size={24} aria-hidden="true" />}
            </button>
          </div>
        </nav>
      </div>

      <div
        id="mobile-menu"
        ref={sheet}
        hidden={!open}
        onKeyDown={onSheetKey}
        className="fixed inset-x-0 bottom-0 top-16 overflow-y-auto bg-surface lg:hidden"
      >
        <div className={`${shell} flex flex-col pb-10 pt-4`}>
          <ul>
            {t.links.map((l) => (
              <li key={l.to} className="border-b border-line">
                <LangNavLink
                  to={l.to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-14 items-center text-[20px] font-medium ${
                      isActive ? 'text-ink underline decoration-ink decoration-2 underline-offset-[6px]' : 'text-ink-2'
                    }`
                  }
                >
                  {l.label}
                </LangNavLink>
              </li>
            ))}
          </ul>
          <a href={APP_URL} className="mt-4 flex min-h-12 items-center text-[17px] font-semibold text-muted hover:text-ink">
            {t.login}
          </a>
          <a href={APP_URL} className={`${btnPrimary} mt-4 w-full`}>
            {t.cta}
          </a>
        </div>
      </div>
    </header>
  )
}
