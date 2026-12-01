// Selector de idioma EN | ES (spec §8.1, §14). Dos <Link> reales de react-router
// (<a href> crawleables y compartibles) que preservan ruta, query y hash; el actual
// lleva aria-current="page". Al click guardan 'rs-lang'. Sin rojo (presupuesto de rojo):
// el actual = placa blanca + label ink + tick inferior de 2 px INK (§5.5 con el tono del nav,
// §14.1; la placa sola no llega a 3:1 contra el track).
// Uso:
//   <LangSwitch size="sm" />   // nav: EN | ES (36 px)
//   <LangSwitch size="md" />   // footer: English | Español (44 px)
import { Link, useLocation } from 'react-router-dom'
import { pathForLang, useLang, type Lang } from './i18n'
import { writePref } from '../lib/storage'

const NAMES: Record<Lang, { short: string; long: string }> = {
  en: { short: 'EN', long: 'English' },
  es: { short: 'ES', long: 'Español' },
}

export function LangSwitch({ size = 'sm', className = '' }: { size?: 'sm' | 'md'; className?: string }) {
  const lang = useLang()
  const { pathname, search, hash } = useLocation()
  const md = size === 'md'
  return (
    <div
      role="group"
      aria-label={lang === 'es' ? 'Idioma' : 'Language'}
      className={`inline-flex shrink-0 items-stretch gap-[2px] rounded-btn border border-line-strong bg-surface-2 p-[3px] ${className}`}
    >
      {(['en', 'es'] as const).map((l) => {
        const current = l === lang
        return (
          <Link
            key={l}
            to={{ pathname: pathForLang(pathname, l), search, hash }}
            hrefLang={l}
            lang={l}
            aria-current={current ? 'page' : undefined}
            onClick={() => writePref('rs-lang', l)}
            className={`relative inline-flex items-center justify-center rounded-[8px] font-medium transition-colors duration-150 ${
              md ? 'min-h-[36px] min-w-[44px] px-3.5 text-small' : 'min-h-[28px] min-w-[34px] px-2 font-mono text-[12px] tracking-[0.06em]'
            } ${current ? 'bg-surface text-ink shadow-plate' : 'text-muted hover:text-ink'}`}
          >
            {md ? (
              NAMES[l].long
            ) : (
              <>
                {/* Nombre accesible "EN · English": contiene el texto visible (WCAG 2.5.3). */}
                {NAMES[l].short}
                <span className="sr-only"> · {NAMES[l].long}</span>
              </>
            )}
            {current && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[2px] left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-ink"
              />
            )}
          </Link>
        )
      })}
    </div>
  )
}

export default LangSwitch
