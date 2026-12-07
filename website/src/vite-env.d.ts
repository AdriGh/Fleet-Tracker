/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL de la app para "Log in" y "Start free" (por defecto, el deploy del VPS; ver config.ts). */
  readonly VITE_APP_URL?: string
}
