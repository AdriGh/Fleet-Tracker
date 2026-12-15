export type LedTone = 'off' | 'ok' | 'warn' | 'info' | 'danger'

type LedProps = {
  tone: LedTone
  /** @deprecated Sin pulso en el rediseño: se ignora. */
  pulse?: boolean
  label?: string
}

/**
 * Punto de 8 px, sin brillo ni pulso; `off` es hueco (forma, no solo color).
 * Decorativo (aria-hidden) salvo que reciba `label`. Siempre junto a texto.
 */
export function Led({ tone, label }: LedProps) {
  const className = `ck-led ck-led--${tone}`
  return label
    ? <span className={className} role="img" aria-label={label} />
    : <span className={className} aria-hidden="true" />
}
