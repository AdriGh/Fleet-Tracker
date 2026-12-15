import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

type MetricLabelProps = {
  icon?: IconName
  /** Ícono ámbar: la métrica espera algo (p. ej. repuestos). */
  warn?: boolean
  id?: string
  as?: 'h2' | 'h3'
  children: ReactNode
}

/** Etiqueta de la métrica: 16/500 --ink-2 con ícono de 18 px (--ink-3; ámbar con `warn`). */
export function MetricLabel({ icon, warn, id, as = 'h3', children }: MetricLabelProps) {
  const Tag = as
  return (
    <Tag className={'fx-metric-label' + (warn ? ' is-warn' : '')} id={id}>
      {icon && <Icon name={icon} size={18} />}
      {children}
    </Tag>
  )
}
