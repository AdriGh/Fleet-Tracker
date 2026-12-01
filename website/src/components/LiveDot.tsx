// LED de 7 px (.rs-led, spec §7.3). pulse = 3 pulsos y queda fijo (WCAG 2.2.2).
// Uso:
//   <LiveDot tone="steel" pulse />    // cabecera del demo
//   <LiveDot tone="brand" />          // alarma real (brand-bright, solo no-texto)
//   <LiveDot tone="ok" />
// Para repetir los 3 pulsos, cambiar la `key`. Siempre aria-hidden: el estado va en texto al lado.
import type { CSSProperties } from 'react'

const TONE: Record<'brand' | 'ok' | 'steel', CSSProperties> = {
  brand: { color: 'var(--color-brand-bright)' },
  ok: { color: 'var(--color-gauge-ok)' },
  steel: { color: 'var(--color-control)' },
}

export function LiveDot({
  tone = 'steel',
  pulse = false,
  className = '',
}: {
  tone?: 'brand' | 'ok' | 'steel'
  pulse?: boolean
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-pulse={pulse ? 'true' : undefined}
      className={`rs-led flex-none ${className}`}
      style={TONE[tone]}
    />
  )
}

export default LiveDot
