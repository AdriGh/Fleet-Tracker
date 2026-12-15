type TickRailProps = {
  value: number
  max: number
  ticks?: number
  tone?: 'steel' | 'ok' | 'warn' | 'info'
  label: string
}

/** Riel de ticks de 3×12 px: enciende round(value / max · ticks). */
export function TickRail({ value, max, ticks = 14, tone = 'steel', label }: TickRailProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  const on = Math.round(ratio * ticks)
  return (
    <span className={`ck-rail ck-rail--${tone}`} role="img" aria-label={`${label}: ${value} of ${max}`}>
      {Array.from({ length: ticks }, (_, i) => (
        <span key={i} className={i < on ? 'is-on' : undefined} />
      ))}
    </span>
  )
}
