// Configuración del sitio de marketing (spec §7.2).
// Uso:
//   import { APP_URL, PROOF, FLAGS, contactHref } from '../config'
//   <a href={APP_URL}>…</a>                       // links externos: <a> simple
//   const mail = contactHref(); mail && <a href={mail}>Talk to us</a>  // sin email: no se renderiza
//   PROOF.units, PROOF.asOf[lang]                 // números de prueba con fecha
//   FLAGS.productUiEs ? copyEs : copyEn           // usar por verdad (as const: no comparar con ===)

// URL de la app autenticada (a futuro: dominio propio). Hoy apunta al deploy
// vivo en el VPS. El CTA "Start free" y "Log in" mandan acá.
// VITE_APP_URL la reemplaza al compilar, p. ej. para una demo con la app local
// (`VITE_APP_URL=http://127.0.0.1:8765 npm run build`, la dirección que abre launch-dev.bat).
// `?.`: fuera de Vite (node --test) import.meta.env no existe.
export const APP_URL =
  import.meta.env?.VITE_APP_URL || 'https://fleet-tracker-fleettracker-pov0zh-95b032-187-77-255-150.sslip.io'

/** @deprecated El rediseño no carga fotos externas. No importar (queda por compatibilidad del Hero viejo). */
export const PHOTOS = {
  // El hero la renderiza al 16% de opacidad como fondo: no hace falta 1600px/q80
  highway:
    'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=1200&q=60',
  terminal:
    'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=1600&q=80',
  cab:
    'https://images.unsplash.com/photo-1586191582151-f73872dfd183?auto=format&fit=crop&w=1600&q=80',
  fleet:
    'https://images.unsplash.com/photo-1591768793355-74d04bb6608f?auto=format&fit=crop&w=1600&q=80',
}

/** DUEÑO: completar (§19.1). Vacío => no se renderiza ningún "Talk to us". */
export const CONTACT_EMAIL: string = ''

/** `mailto:${CONTACT_EMAIL}` o null si no hay email. */
export function contactHref(): string | null {
  const email = CONTACT_EMAIL.trim()
  return email ? `mailto:${email}` : null
}

/** Números de trabajo de la flota real (confirmar con el dueño, §19.2). Mostrar siempre con fecha. */
export const PROOF = {
  units: 430,
  trucks: 140,
  trailers: 290,
  terminals: 5,
  scanSeconds: 3,
  fleetSafePct: 94.2,
  fleetSafeDeltaPts: 1.8,
  asOf: { en: 'Nov 2026', es: 'nov 2026' },
} as const

export const FLAGS = {
  productUiEs: false, // UI del producto en ES dentro de demos/mocks (G7.2). Hasta entonces: inglés + lang="en"
  esInvoiceSample: false, // muestra "Factura (ES)" en La Forja (requiere validar ≥3 facturas reales)
  spanishSupport: false, // permite decir "onboarding y soporte en español"
  namedReeferOems: false, // permite nombrar OEMs de reefer en copy público
} as const
