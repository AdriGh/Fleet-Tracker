import type { WoStatus } from '../../api'
import { originOf } from '../../cockpit/wo'
import { Icon, type IconName } from './Icon'
import { NewChip } from './NewChip'

// Texto visible (las mayúsculas las pone el CSS) y nombre accesible.
const ORIGIN: Record<'reefer' | 'defect' | 'scan', { text: string; name: string; icon: IconName }> = {
  reefer: { text: 'Reefer fault', name: 'From reefer fault', icon: 'coldchain' },
  defect: { text: 'Defect', name: 'From defect', icon: 'defects' },
  scan: { text: 'Scanned', name: 'From scanned invoice', icon: 'scan' },
}

type SourceBadgeProps = {
  source: string
  status: WoStatus
  /** @deprecated El rediseño no distingue tonos por estado: se ignora. */
  quiet?: boolean
  compact?: boolean
  fresh?: boolean
}

/**
 * Línea de origen de una WO: mono de 12 px en mayúsculas, con ícono de 16 px
 * (REEFER FAULT, DEFECT, SCANNED). Manual (y cualquier otro origen) no
 * renderiza nada. `fresh` suma el chip "New", estático.
 */
export function SourceBadge({ source, compact, fresh }: SourceBadgeProps) {
  const origin = originOf({ source })
  if (origin === 'manual') return null
  const o = ORIGIN[origin]
  return (
    <>
      <span className={`ck-src ck-src--${origin}${compact ? ' ck-src--compact' : ''}`}>
        <Icon name={o.icon} size={16} />
        <span aria-hidden="true">{o.text}</span>
        <span className="sr-only">{o.name}</span>
      </span>
      {fresh && <NewChip />}
    </>
  )
}
