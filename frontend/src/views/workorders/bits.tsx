// Piezas chicas compartidas por List, Grid, Board, History, el drawer y el
// detalle de Cold Chain. Envuelven las primitivas del rediseño fusión
// (PriorityBars, MechAvatar, fx-dev).
import type { ReeferUnit, WoPriority } from '../../api'
import { Icon, MechAvatar, PriorityBars } from '../../components/cockpit'
import { fmtDelta } from '../../cockpit/format'
import { devTone } from '../../cockpit/reefer'

/**
 * Prioridad: tres barras + texto (High en tinta y 700). `glyph`: solo las
 * barras de las altas, sin texto visible (cuando la columna Priority no
 * entra); el nombre accesible sigue diciendo "High priority".
 */
export function PriorityMark({ priority, glyph }: { priority: WoPriority; glyph?: boolean }) {
  if (glyph) {
    if (priority !== 'high') return null
    return <PriorityBars priority="high" showLabel={false} />
  }
  return <PriorityBars priority={priority} />
}

/** Mecánico con avatar de iniciales, o "?" punteado y "Unassigned" en cursiva. */
export function MechanicName({ name, compact }: { name: string; compact?: boolean }) {
  return <MechAvatar name={name} compact={compact} />
}

/**
 * Chip de desvío contra el setpoint (fx-dev): flecha + fmtDelta, con el tono
 * de devTone (≤2 ok, ≤5 warn, si no danger), sin escala gráfica.
 * Sin lectura o sin setpoint no pinta nada. Lo usan el origen de la WO y el
 * detalle de unidad de Cold Chain.
 */
export function DevChip({ setpoint, value }: { setpoint: number | null; value: number | null }) {
  if (setpoint == null || value == null) return null
  const tone = devTone({ setpoint_f: setpoint, return_f: value } as ReeferUnit)
  const dev = value - setpoint
  const rounded = Number(Math.abs(dev).toFixed(1))
  const icon = rounded === 0 ? 'equal' : dev > 0 ? 'arrowUp' : 'arrowDown'
  return (
    <span className={'fx-dev' + (tone ? ` fx-dev--${tone}` : '')}>
      <Icon name={icon} size={16} />
      {fmtDelta(dev)}
      <span className="sr-only">
        {rounded === 0 ? ' on setpoint' : dev > 0 ? ' over setpoint' : ' under setpoint'}
      </span>
    </span>
  )
}
