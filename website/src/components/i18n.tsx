// Bilingüe EN/ES por ruta (spec §8.1). El idioma SALE DEL PATH: /es, /es/* = español.
// Sin auto-redirect; LangProvider pone <html lang> y expone el idioma.
// Uso (copy inline por componente, sin diccionarios centrales):
//   const EN = { title: 'Same fault. Two shops.', total: (n: string) => `${n}/mo` }
//   const ES: typeof EN = { title: 'La misma falla. Dos talleres.', total: (n: string) => `${n}/mes` }
//   const t = useCopy({ en: EN, es: ES })        // NO declarar EN `as const`
//   const lang = useLang()                        // 'en' | 'es'
//   <LangLink to="/pricing#calculator">…</LangLink>  // -> /es/pricing#calculator en ES
//   const localize = useLocalize(); navigate(localize('/features'))
// LangLink/useLocalize SIEMPRE apuntan al idioma actual. Para enlazar al OTRO idioma
// a propósito usar <Link to={pathForLang(path, otro)}> de react-router (o LangSwitch).
// Links externos (APP_URL, mailto:) con <a> simple: useLocalize los deja intactos.
import { createContext, forwardRef, useCallback, useContext, useLayoutEffect, type ReactNode } from 'react'
import { Link, NavLink, useLocation, type LinkProps, type NavLinkProps } from 'react-router-dom'

export type Lang = 'en' | 'es'
export type Bilingual<T> = { en: T; es: T }

export const LANGS: readonly Lang[] = ['en', 'es']

const ES_PREFIX = /^\/es(?=\/|$)/

/** Idioma de un pathname: /es y /es/* => 'es'; todo lo demás => 'en'. */
export function langFromPath(pathname: string): Lang {
  return ES_PREFIX.test(pathname) ? 'es' : 'en'
}

/** Quita el prefijo de idioma: '/es' -> '/', '/es/pricing' -> '/pricing', '/about' -> '/about'. */
export function stripLang(pathname: string): string {
  if (!ES_PREFIX.test(pathname)) return pathname || '/'
  const rest = pathname.replace(ES_PREFIX, '')
  return rest === '' || rest === '/' ? '/' : rest
}

/** El mismo pathname en otro idioma: ('/pricing','es') -> '/es/pricing'; ('/es','en') -> '/'. */
export function pathForLang(pathname: string, lang: Lang): string {
  const base = stripLang(pathname)
  if (lang === 'en') return base
  return base === '/' ? '/es' : `/es${base}`
}

/** El otro idioma. */
export function otherLang(lang: Lang): Lang {
  return lang === 'es' ? 'en' : 'es'
}

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

/** Localiza un destino interno absoluto ('/x?y#z'); externos, '#hash' y relativos quedan intactos. */
export function localizePath(to: string, lang: Lang): string {
  if (!to.startsWith('/') || EXTERNAL.test(to)) return to
  const cut = to.search(/[?#]/)
  const pathname = cut === -1 ? to : to.slice(0, cut)
  const suffix = cut === -1 ? '' : to.slice(cut)
  return pathForLang(pathname || '/', lang) + suffix
}

const LangContext = createContext<Lang>('en')

export function LangProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const lang = langFromPath(pathname)
  // Antes del paint: lectores de pantalla y :lang(es) ven el idioma correcto.
  useLayoutEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>
}

export function useLang(): Lang {
  return useContext(LangContext)
}

export function useCopy<T>(copy: Bilingual<T>): T {
  return copy[useLang()]
}

/** '/pricing#calculator' -> '/es/pricing#calculator' en ES; externos intactos. */
export function useLocalize(): (to: string) => string {
  const lang = useLang()
  return useCallback((to: string) => localizePath(to, lang), [lang])
}

/** <Link> de react-router que apunta al idioma actual. */
export const LangLink = forwardRef<HTMLAnchorElement, Omit<LinkProps, 'to'> & { to: string }>(
  function LangLink({ to, ...rest }, ref) {
    const localize = useLocalize()
    return <Link ref={ref} to={localize(to)} {...rest} />
  },
)

/** <NavLink> de react-router que apunta al idioma actual (isActive funciona igual). */
export const LangNavLink = forwardRef<HTMLAnchorElement, Omit<NavLinkProps, 'to'> & { to: string }>(
  function LangNavLink({ to, ...rest }, ref) {
    const localize = useLocalize()
    return <NavLink ref={ref} to={localize(to)} {...rest} />
  },
)
