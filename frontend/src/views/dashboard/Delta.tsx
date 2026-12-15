import { fmtInt } from '../../cockpit/format'
import { Icon } from '../../components/cockpit'

/**
 * Delta contra la semana pasada (§4.4.1): flecha + palabra + número, nunca
 * solo color. 12 px --ink-3, con lo fuerte en --ink-2. Neutro: sin verde ni rojo.
 */
export function Delta({ now, before }: { now: number; before: number }) {
  const d = now - before
  return (
    <p className="dsh-delta">
      <Icon name={d > 0 ? 'arrowUp' : d < 0 ? 'arrowDown' : 'equal'} size={16} />
      {d === 0 ? (
        <span><strong>Same</strong> as last week ({fmtInt(before)})</span>
      ) : (
        <span><strong>{d > 0 ? 'Up' : 'Down'} {fmtInt(Math.abs(d))}</strong> from {fmtInt(before)} last week</span>
      )}
    </p>
  )
}
