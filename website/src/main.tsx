// Entrada (spec §15.1, §16.2): LazyMotion + domAnimation (sin drag/layout). Todos los
// componentes animan con `m.*`; `strict` hace que un `motion.*` suelto falle en dev (en
// producción no pesa nada). El SW solo se registra en producción, https y fuera de Electron
// (canUseServiceWorker); nunca en dev.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { LazyMotion, domAnimation } from 'motion/react'
import App from './App'
import { canUseServiceWorker } from './lib/platform'
import { readPref, writePref } from './lib/storage'
import './styles.css'

// Pestaña abierta durante un deploy (QA PF-01): el chunk lazy con el hash viejo ya no existe y
// el import() falla. Una recarga trae el index nuevo. Como mucho una cada 30 s; si el storage
// no guarda la marca (bloqueado), ninguna: así nunca hay bucle. Offline tampoco (no arreglaría
// nada). Si no se recarga, el error llega a RouteBoundary, que ofrece "Recargar".
// (El evento solo existe en el build: en dev Vite no envuelve los import().)
window.addEventListener('vite:preloadError', () => {
  if (!navigator.onLine) return
  const last = Number(readPref('rs-reload')) || 0
  if (Date.now() - last < 30_000) return
  const now = String(Date.now())
  writePref('rs-reload', now)
  if (readPref('rs-reload') !== now) return
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={domAnimation} strict>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>
    </LazyMotion>
  </StrictMode>,
)

if (canUseServiceWorker()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
