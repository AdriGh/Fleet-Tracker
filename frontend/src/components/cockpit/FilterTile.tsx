import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

type FilterTileProps = {
  label: string
  value: string
  context?: ReactNode
  icon?: IconName
  warn?: boolean
  state: 'loading' | 'error' | 'ready'
  pressed: boolean
  onClick: () => void
  controls?: string
  ariaLabel?: string
}

/**
 * Celda-botón de filtro (reemplaza al GaugeButton de la placa): etiqueta,
 * cifra de 48 px y contexto. Presionada = bloque de tinta (aria-pressed).
 * Cargando: esqueleto estático. Error: "—" con "Couldn't load".
 */
export function FilterTile({
  label, value, context, icon, warn, state, pressed, onClick, controls, ariaLabel,
}: FilterTileProps) {
  return (
    <button
      type="button"
      className="fx-tile fx-ftile"
      aria-pressed={pressed}
      aria-controls={controls}
      aria-label={ariaLabel}
      aria-busy={state === 'loading' || undefined}
      onClick={onClick}
    >
      <span className={'fx-metric-label' + (warn ? ' is-warn' : '')}>
        {icon && <Icon name={icon} size={18} />}
        {label}
      </span>
      {state === 'loading' ? (
        <span className="ck-skel ck-skel--value" aria-hidden="true" />
      ) : (
        <span className="fx-metric-value">{state === 'error' ? '—' : value}</span>
      )}
      {state === 'error' ? (
        <span className="fx-metric-context">Couldn’t load</span>
      ) : context != null && state === 'ready' ? (
        <span className="fx-metric-context">{context}</span>
      ) : null}
    </button>
  )
}
