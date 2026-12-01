// Íconos locales de /pricing: SVG inline con currentColor (sin hex, sin dependencias).
// El color lo pone el contenedor (checks = ink, §4.4). Siempre aria-hidden.
// Uso: <CheckIcon className="size-4 text-ink" />  ·  <PlusIcon className="size-4" />

type IconProps = { className?: string }

const stroke = {
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

/** Check de lista de plan. */
export function CheckIcon({ className = '' }: IconProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" className={className}>
      <path d="M3.25 8.4 6.4 11.5l6.35-7" {...stroke} />
    </svg>
  )
}

/** "+" del FAQ: rota 45° al abrir (queda como ×). */
export function PlusIcon({ className = '' }: IconProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" className={className}>
      <path d="M8 2.75v10.5M2.75 8h10.5" {...stroke} />
    </svg>
  )
}
