type MechAvatarProps = {
  name?: string | null
  /** Solo el avatar, sin el nombre al lado (el nombre queda como texto accesible). */
  compact?: boolean
}

/** Iniciales de 2 letras: "M. Ortiz" → "MO". */
function initials(name: string): string {
  return name.replace(/\./g, ' ').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}

/**
 * Mecánico: avatar de 28 px con iniciales mono + nombre. Sin mecánico:
 * avatar punteado "?" y "Unassigned" en cursiva (punteado = falta algo).
 */
export function MechAvatar({ name, compact }: MechAvatarProps) {
  const n = (name ?? '').trim()
  const label = n || 'Unassigned'
  return (
    <span className={'fx-mech' + (n ? '' : ' fx-mech--none')} title={compact ? label : undefined}>
      <span className="fx-mech-av" aria-hidden="true">{n ? initials(n) : '?'}</span>
      {compact ? <span className="sr-only">{label}</span> : <span className="fx-mech-name">{label}</span>}
    </span>
  )
}
