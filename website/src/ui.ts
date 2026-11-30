// Clases reutilizables del tema claro "Forjado en luz" (spec §7.4).
// Uso: import { shell, section, band, h2, lead, btnPrimary, link } from '../ui'
//   <section className={`${band} ${section}`}><div className={shell}>…</div></section>
// Reglas: rojo solo en el CTA primario (btnPrimary); el resto de botones son
// ink/ghost/quiet. Botones sin ancho fijo (el español corre 15–25 % más largo).
// Nunca construir clases dinámicas (`text-${x}`): Tailwind no las detecta.

export const shell = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6'
export const section = 'py-16 md:py-24'
export const band = 'border-y border-line-strong bg-surface'
export const eyebrow = 'font-mono text-eyebrow uppercase text-faint'
export const h2 = 'font-display text-h2 text-ink'
export const lead = 'text-lead text-muted'

const btnBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-btn px-5 text-[15px] font-semibold ' +
  'transition-[transform,background-color,border-color,box-shadow,color] duration-150 ease-spring active:translate-y-px ' +
  'disabled:pointer-events-none disabled:opacity-50'

export const btnPrimary = `${btnBase} bg-btn text-white shadow-cta hover:-translate-y-px hover:bg-btn-hover hover:shadow-cta-hover active:bg-brand-deep`
export const btnInk = `${btnBase} bg-ink text-white hover:-translate-y-px hover:bg-ink-2`
export const btnGhost = `${btnBase} border border-line-strong bg-surface text-ink hover:-translate-y-px hover:border-control hover:bg-surface-2`
export const btnQuiet =
  'inline-flex min-h-11 items-center gap-1.5 px-1 text-small font-semibold text-ink-2 underline decoration-line-heavy underline-offset-4 hover:text-ink hover:decoration-ink'
export const link =
  'font-semibold text-ink underline decoration-line-heavy decoration-1 underline-offset-4 transition-colors hover:decoration-ink'
export const plate = 'rounded-card border border-line-strong bg-surface'
export const stage = 'rounded-stage border border-line-strong bg-surface shadow-stage'
export const chip =
  'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 font-mono text-[11px] text-ink-2'
export const tag =
  'inline-flex items-center rounded-md bg-surface-2 px-2 py-0.5 font-mono text-label uppercase text-faint'

/** Versión "lg" (48 px) de cualquier botón de arriba: cambia solo los tokens de tamaño
 *  (sin clases en conflicto). Ej.: `btnLg(btnPrimary)`. */
export function btnLg(cls: string): string {
  return cls.replace('min-h-11', 'min-h-12').replace('px-5', 'px-6').replace('text-[15px]', 'text-[16px]')
}
