// Barra descartable bajo el nav para hispanohablantes (spec §8.1):
// solo en rutas EN, sin 'rs-lang' ni 'rs-lang-hint' guardados y con navigator.language es*.
// "Ver en español →" lleva a la misma ruta en /es (guarda rs-lang=es);
// "No, gracias" guarda rs-lang-hint=dismissed y deja el foco en <main> (el botón desaparece:
// sin esto el foco caía a <body>). Es un landmark <aside> "Idioma" (no texto suelto entre
// header y main). La decisión se toma en el render (sin efecto) para no mover el layout
// después del primer paint.
// Uso: <LangHint />  (App lo monta una vez, después de <Nav />)
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { pathForLang, useLang } from './i18n'
import { readPref, writePref } from '../lib/storage'
import { shell } from '../ui'

function prefersSpanish(): boolean {
  try {
    return typeof navigator !== 'undefined' && /^es\b/i.test(navigator.language || '')
  } catch {
    return false
  }
}

export function LangHint() {
  const lang = useLang()
  const { pathname, search, hash } = useLocation()
  const [hidden, setHidden] = useState(false)

  const show =
    !hidden &&
    lang === 'en' &&
    readPref('rs-lang') === null &&
    readPref('rs-lang-hint') === null &&
    prefersSpanish()
  if (!show) return null

  return (
    <aside lang="es" aria-label="Idioma" className="border-b border-line-strong bg-surface">
      <div className={`${shell} flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5`}>
        <p className="text-small text-ink-2">
          ¿Prefieres español?{' '}
          <Link
            to={{ pathname: pathForLang(pathname, 'es'), search, hash }}
            hrefLang="es"
            onClick={() => writePref('rs-lang', 'es')}
            className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-line-heavy underline-offset-4 hover:decoration-ink"
          >
            Ver en español →
          </Link>
        </p>
        <button
          type="button"
          onClick={() => {
            writePref('rs-lang-hint', 'dismissed')
            document.getElementById('main')?.focus({ preventScroll: true })
            setHidden(true)
          }}
          className="inline-flex min-h-11 items-center px-1 text-small font-medium text-muted hover:text-ink"
        >
          No, gracias
        </button>
      </div>
    </aside>
  )
}

export default LangHint
