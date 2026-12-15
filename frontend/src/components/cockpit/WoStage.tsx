import type { WoStatus } from '../../api'
import { LIVE_STATUSES, WO_LABEL } from '../../cockpit/wo'
import { Icon, type IconName } from './Icon'

type WoStageProps = {
  status: WoStatus
  waitingParts?: boolean
  compact?: boolean
  showLabel?: boolean
}

const STAGE: Record<WoStatus, { icon: IconName; mod: string }> = {
  open: { icon: 'stOpen', mod: 'open' },
  assigned: { icon: 'stAssigned', mod: 'assigned' },
  in_progress: { icon: 'stProgress', mod: 'progress' },
  completed: { icon: 'stDone', mod: 'done' },
  invoiced: { icon: 'stDone', mod: 'invoiced' },
}

/**
 * Chip de etapa (32 px; 28 en compact) con ícono por etapa. In progress va en
 * bloque de tinta; Completed en verde; Invoiced en --surface-3. Esperando
 * repuestos: ámbar, "Waiting on parts" (nombre: "In progress, waiting on parts").
 */
export function WoStage({ status, waitingParts, compact, showLabel = true }: WoStageProps) {
  const label = WO_LABEL[status] ?? status
  const s = STAGE[status] ?? STAGE.open
  // Solo en las vivas: una completada que espera repuestos se ve con su etapa.
  const parts = !!waitingParts && LIVE_STATUSES.has(status)
  const text = parts ? 'Waiting on parts' : label
  const name = parts ? `${label}, waiting on parts` : label
  const cls = [
    'ck-stage',
    `ck-stage--${parts ? 'parts' : s.mod}`,
    compact ? 'ck-stage--compact' : '',
    showLabel ? '' : 'ck-stage--icon',
  ].filter(Boolean).join(' ')
  return (
    <span className={cls} role="img" aria-label={name} title={showLabel ? undefined : name}>
      <Icon name={parts ? 'stParts' : s.icon} size={16} />
      {showLabel && <span className="ck-stage-label" aria-hidden="true">{text}</span>}
    </span>
  )
}
