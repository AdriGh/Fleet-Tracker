import React from 'react'

/**
 * Rigsmith primary button. Red `primary`, neutral `ghost`, green
 * `success`. Lifts on hover, springs on press; primary carries a red glow.
 * Design system core — styling is inline via CSS custom properties.
 * Cockpit (`.ck-scope`): the same variants follow the theme through
 * --ck-btn-* vars, plus `ink`, `quiet` and `danger` (ck-btn-* classes).
 */
type ButtonProps = {
  variant?: 'primary' | 'success' | 'ghost' | 'ink' | 'quiet' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
  icon?: React.ReactNode
} & React.ButtonHTMLAttributes<HTMLButtonElement>

export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  icon = null,
  children,
  className = '',
  style = {},
  ...rest
}: ButtonProps) {
  const base: React.CSSProperties = {
    border: 'none',
    borderRadius: 'var(--radius-btn)',
    fontFamily: 'var(--font)',
    fontWeight: 600,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '9px',
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    transition:
      'background .15s, transform .18s var(--ease-spring), box-shadow .2s ease, opacity .15s',
  }

  const sizes: Record<string, React.CSSProperties> = {
    sm: { fontSize: '11.5px', padding: '6px 12px' },
    md: { fontSize: '14px', padding: '10px 18px' },
    lg: { fontSize: '15px', padding: '13px 24px' },
  }

  const variants: Record<string, React.CSSProperties> = {
    primary: {
      background: 'var(--ck-btn-primary-bg, var(--btn-primary))',
      color: 'var(--ck-btn-primary-fg, #fff)',
      boxShadow: 'var(--ck-btn-primary-shadow, var(--glow-accent))',
    },
    success: {
      background: 'var(--ck-btn-success-bg, var(--btn-success))',
      color: 'var(--ck-btn-success-fg, #fff)',
    },
    ghost: {
      background: 'var(--ck-btn-ghost-bg, var(--surface-2))',
      color: 'var(--ck-btn-ghost-fg, var(--text))',
      border: '1px solid var(--ck-btn-ghost-border, var(--border))',
    },
    ink: { background: 'var(--ck-btn-ink-bg, var(--ink))', color: 'var(--surface)' },
    quiet: {
      background: 'transparent',
      color: 'var(--ink-2)',
      paddingLeft: 4,
      paddingRight: 4,
    },
    danger: {
      background: 'var(--ck-btn-danger-bg, transparent)',
      color: 'var(--danger-ink)',
      border: '1px solid var(--gauge-danger)',
    },
  }

  // Variantes nuevas del rediseño: clase ck-btn-* (no se crean clases ft-*).
  const isCockpit = variant === 'ink' || variant === 'quiet' || variant === 'danger'
  const variantClass = isCockpit ? `ck-btn-${variant}` : `ft-btn-${variant}`
  const spinner: React.CSSProperties = isCockpit
    ? {
        border: '2.4px solid color-mix(in srgb, currentColor 35%, transparent)',
        borderTopColor: 'currentColor',
      }
    : {
        border: '2.4px solid var(--ck-spin-track, rgba(255,255,255,0.4))',
        borderTopColor: 'var(--ck-spin-head, #fff)',
      }

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`ft-btn ${variantClass} ${className}`}
      style={{ ...base, ...sizes[size], ...variants[variant], ...style }}
      aria-busy={loading ? true : undefined}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          style={{
            width: 16,
            height: 16,
            ...spinner,
            borderRadius: '50%',
            animation: 'ft-spin .7s linear infinite',
          }}
        />
      )}
      {!loading && icon}
      {children}
    </button>
  )
}
