// Meta por ruta e idioma (spec §14.4): document.title, meta description,
// <link rel=canonical> y <link rel=alternate hreflang=en|es|x-default>.
// canonical = origin + pathname. En el 404: title propio, sin canonical/alternates y
// robots noindex. og:locale queda estático en index.html.
// Uso: <Meta />  (App lo monta una vez dentro del router)
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { pathForLang, stripLang, useLang, type Bilingual } from './i18n'
import { fmtUSD } from '../lib/format'
import { PLANS, TRIAL_DAYS } from '../lib/pricing'

// /pricing: "desde" = el plan más barato (Basic). El Home y el hero hablan de Fleet ($3).
const FROM = fmtUSD(PLANS.basic.perAsset)

type Entry = { title: string; description: string }
type Route = '/' | '/features' | '/pricing' | '/about'

const META: Record<Route, Bilingual<Entry>> = {
  '/': {
    en: {
      title: 'Rigsmith — Shop software that talks to your reefers',
      description:
        'Work orders, parts, PM/DOT and AI invoice scanning for trucking fleets — and reefer faults that open their own work orders. On the ELD you already pay for. $3 per asset/mo, 30 days free.',
    },
    es: {
      title: 'Rigsmith — Software de taller que le habla a tus reefers',
      description:
        'Órdenes de trabajo, partes, PM/DOT y escaneo de facturas con IA para flotas, y fallas de reefer que abren su propia orden. Sobre el ELD que ya pagas. $3 por unidad al mes, 30 días gratis.',
    },
  },
  '/features': {
    en: {
      title: 'Features — Rigsmith',
      description:
        'Reefer → work order, work orders with AI invoice scan, parts and POs, PM/DOT, unit profiles and cold chain in one dashboard.',
    },
    es: {
      title: 'Funciones — Rigsmith',
      description:
        'Reefer → orden de trabajo, órdenes con escaneo de facturas con IA, partes y OC, PM/DOT, perfiles de unidad y cadena de frío en un tablero.',
    },
  },
  '/pricing': {
    en: {
      title: 'Pricing — Rigsmith',
      description: `From ${FROM} per asset a month. Three plans, unlimited users, monthly billing. First ${TRIAL_DAYS} days free, no card.`,
    },
    es: {
      title: 'Precios — Rigsmith',
      description: `Desde ${FROM} por unidad al mes. Tres planes, usuarios ilimitados, cobro mensual. Primeros ${TRIAL_DAYS} días gratis, sin tarjeta.`,
    },
  },
  '/about': {
    en: { title: 'About — Rigsmith', description: 'Built inside a working 430-unit fleet with five terminals.' },
    es: {
      title: 'Nosotros — Rigsmith',
      description: 'Hecho dentro de una flota real de 430 unidades y cinco terminales.',
    },
  },
}

const NOT_FOUND: Bilingual<string> = { en: 'Not found — Rigsmith', es: 'No encontrada — Rigsmith' }

function upsert(selector: string, create: () => HTMLElement): HTMLElement {
  let el = document.head.querySelector<HTMLElement>(selector)
  if (!el) {
    el = create()
    document.head.appendChild(el)
  }
  return el
}
function metaTag(name: string, content: string) {
  upsert(`meta[name="${name}"]`, () => {
    const m = document.createElement('meta')
    m.setAttribute('name', name)
    return m
  }).setAttribute('content', content)
}
function linkTag(selector: string, attrs: Record<string, string>) {
  const el = upsert(selector, () => document.createElement('link'))
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
}
function remove(selector: string) {
  document.head.querySelectorAll(selector).forEach((el) => el.remove())
}

/** Ruta canónica sin idioma ni barra final; null si no existe (404). */
export function routeOf(pathname: string): Route | null {
  const base = stripLang(pathname).replace(/\/+$/, '') || '/'
  return base in META ? (base as Route) : null
}

export function Meta() {
  const { pathname } = useLocation()
  const lang = useLang()

  useEffect(() => {
    const route = routeOf(pathname)
    const ALTS = 'link[rel="alternate"][hreflang]'
    if (!route) {
      document.title = NOT_FOUND[lang]
      metaTag('description', META['/'][lang].description)
      metaTag('robots', 'noindex')
      remove('link[rel="canonical"]')
      remove(ALTS)
      return
    }
    const entry = META[route][lang]
    const origin = window.location.origin
    document.title = entry.title
    metaTag('description', entry.description)
    remove('meta[name="robots"]')
    linkTag('link[rel="canonical"]', { rel: 'canonical', href: origin + pathForLang(route, lang) })
    const en = origin + pathForLang(route, 'en')
    const es = origin + pathForLang(route, 'es')
    linkTag('link[rel="alternate"][hreflang="en"]', { rel: 'alternate', hreflang: 'en', href: en })
    linkTag('link[rel="alternate"][hreflang="es"]', { rel: 'alternate', hreflang: 'es', href: es })
    linkTag('link[rel="alternate"][hreflang="x-default"]', { rel: 'alternate', hreflang: 'x-default', href: en })
  }, [pathname, lang])

  return null
}

export default Meta
