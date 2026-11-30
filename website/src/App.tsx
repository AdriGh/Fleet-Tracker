// App (spec §14.5): EffectsProvider > LangProvider > PrimaryCtaProvider > SparkProvider >
// [skip link, ScrollManager, Meta, Nav, LangHint, <main id="main"> (RouteBoundary + Suspense +
// Routes), Footer, SparkLayer]. Rutas EN y ES explícitas (mismos slugs).
// Desvíos de §14.5 para cumplir §16.1 (CLS ≤ 0.02; QA PF-02):
// - Fallback de Suspense = alto del viewport menos el nav (no min-h-[60vh]): mientras carga el
//   chunk de una ruta lazy, el footer ya no se pinta en el primer viewport para después saltar.
// - Home y NotFound eager (NotFound pesa ~0.7 KB gz y es más corta que un viewport: lazy, su
//   llegada movía el footer). Features, Pricing y About siguen lazy.
// RouteBoundary (QA PF-01): un chunk que no carga o un error de render muestra un panel en
// <main> con Nav y Footer montados, en vez de dejar la página en blanco.
import { lazy, Suspense, type MouseEvent } from 'react'
import { Route, Routes } from 'react-router-dom'
import { EffectsProvider } from './components/effects'
import { LangProvider, useCopy } from './components/i18n'
import { PrimaryCtaProvider } from './components/primaryCta'
import { SparkLayer, SparkProvider } from './components/sparks'
import { ScrollManager } from './components/ScrollManager'
import { Meta } from './components/Meta'
import { LangHint } from './components/LangHint'
import { RouteBoundary } from './components/ErrorBoundary'
import Nav from './components/Nav'
import Footer from './components/Footer'
import Home from './pages/Home'
import NotFound from './pages/NotFound'

const Features = lazy(() => import('./pages/Features'))
const Pricing = lazy(() => import('./pages/Pricing'))
const About = lazy(() => import('./pages/About'))

function SkipLink() {
  const label = useCopy({ en: 'Skip to content', es: 'Saltar al contenido' })
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const main = document.getElementById('main')
    if (!main) return
    e.preventDefault() // sin "#main" en la URL; el foco va al contenido
    main.focus()
  }
  return (
    <a
      href="#main"
      onClick={onClick}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-btn focus:bg-ink focus:px-4 focus:text-small focus:font-semibold focus:text-white"
    >
      {label}
    </a>
  )
}

export default function App() {
  return (
    <EffectsProvider>
      <LangProvider>
        <PrimaryCtaProvider>
          <SparkProvider>
            <div className="flex min-h-[100dvh] flex-col">
              <SkipLink />
              <ScrollManager />
              <Meta />
              <Nav />
              <LangHint />
              <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
                <RouteBoundary>
                  {/* 4rem = el nav de 64 px; dvh como el min-h-[100dvh] del contenedor. */}
                  <Suspense fallback={<div className="min-h-[calc(100dvh-4rem)]" />}>
                    <Routes>
                      <Route path="/" element={<Home />} />
                      <Route path="/features" element={<Features />} />
                      <Route path="/pricing" element={<Pricing />} />
                      <Route path="/about" element={<About />} />
                      <Route path="/es" element={<Home />} />
                      <Route path="/es/features" element={<Features />} />
                      <Route path="/es/pricing" element={<Pricing />} />
                      <Route path="/es/about" element={<About />} />
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </RouteBoundary>
              </main>
              <Footer />
            </div>
            <SparkLayer />
          </SparkProvider>
        </PrimaryCtaProvider>
      </LangProvider>
    </EffectsProvider>
  )
}
