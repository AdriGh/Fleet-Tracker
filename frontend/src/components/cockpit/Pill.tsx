import type { ReactNode } from 'react'

export type PillTone = 'neutral' | 'ok' | 'warn' | 'info' | 'danger' | 'outline'

type PillProps = {
  tone?: PillTone
  size?: 'sm' | 'md'
  title?: string
  className?: string
  children?: ReactNode
}

/** Pill de estado: 24 px (20 en sm), 12/600, radio 6. El texto siempre va: nunca solo color. */
export function Pill({ tone = 'neutral', size = 'md', title, className, children }: PillProps) {
  return (
    <span
      className={`ck-pill ck-pill--${tone}${size === 'sm' ? ' ck-pill--sm' : ''}${className ? ' ' + className : ''}`}
      title={title}
    >
      {children}
    </span>
  )
}
