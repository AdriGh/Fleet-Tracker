// Detección de plataforma (PWA ahora, Electron después; spec §15.2). Todas las
// funciones son seguras fuera del navegador (Node/tests/SSR futuro): devuelven false.
// Uso:
//   import { isElectron, isStandalone, finePointer, canUseServiceWorker } from '../lib/platform'
//   if (finePointer()) { /* habilitar arrastre (mejora progresiva) */ }
//   if (canUseServiceWorker()) navigator.serviceWorker.register('/sw.js')
// Leer en eventos/efectos, no en el top-level de un módulo.

function nav(): Navigator | null {
  return typeof navigator !== 'undefined' ? navigator : null
}

function media(query: string): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false
  } catch {
    return false
  }
}

/** /Electron/i en el userAgent. */
export function isElectron(): boolean {
  return /Electron/i.test(nav()?.userAgent ?? '')
}

/** App instalada: display-mode standalone (PWA, iOS incluido) o Electron. */
export function isStandalone(): boolean {
  const iosStandalone = (nav() as (Navigator & { standalone?: boolean }) | null)?.standalone === true
  return media('(display-mode: standalone)') || iosStandalone || isElectron()
}

/** Puntero preciso (mouse/trackpad). En táctil puro es false. */
export function finePointer(): boolean {
  return media('(pointer: fine)')
}

/** Solo en build de producción, https, con soporte y fuera de Electron. Nunca en dev ni http:. */
export function canUseServiceWorker(): boolean {
  const prod = import.meta.env?.PROD === true
  const n = nav()
  return (
    prod &&
    !!n &&
    'serviceWorker' in n &&
    typeof location !== 'undefined' &&
    location.protocol === 'https:' &&
    !isElectron()
  )
}
