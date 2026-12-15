import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

type BtnProps = {
  kind?: 'outline' | 'ink' | 'quiet' | 'danger'
  size?: 'md' | 'sm'
  icon?: ReactNode
  loading?: boolean
} & ButtonHTMLAttributes<HTMLButtonElement>

/**
 * Botón del rediseño: outline (por defecto), ink (primario de tinta), quiet y
 * danger. md 36 px · sm 32 px (44 con puntero grueso). `loading` lo deja
 * ocupado (aria-busy) sin cambiar el ancho; los clics se ignoran.
 */
export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { kind = 'outline', size = 'md', icon, loading = false, type = 'button', className, children, onClick, disabled, ...rest },
  ref,
) {
  const cls = [
    'fx-btn',
    kind !== 'outline' ? `fx-btn--${kind}` : '',
    size === 'sm' ? 'fx-btn--sm' : '',
    icon != null ? 'has-icon' : '',
    className ?? '',
  ].filter(Boolean).join(' ')
  return (
    <button
      ref={ref}
      type={type}
      className={cls}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
})
