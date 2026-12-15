import type { WoPriority } from '../../api'

// Mismas etiquetas que PRIORITY_TEXT de views/workorders/meta.ts (las primitivas no importan de views).
const TEXT: Record<WoPriority, string> = { high: 'High', normal: 'Normal', low: 'Low' }
const LEVEL: Record<WoPriority, number> = { high: 3, normal: 2, low: 1 }

type PriorityBarsProps = {
  priority: WoPriority
  showLabel?: boolean
}

/** Prioridad: tres barras de 4 px (6/10/14 px de alto) + el texto. High va en tinta y 700. */
export function PriorityBars({ priority, showLabel = true }: PriorityBarsProps) {
  const lvl = LEVEL[priority] ?? 1
  const text = TEXT[priority] ?? priority
  return (
    <span
      className={'fx-prio' + (lvl === 3 ? ' fx-prio--high' : '')}
      role={showLabel ? undefined : 'img'}
      aria-label={showLabel ? undefined : `${text} priority`}
      title={showLabel ? undefined : `${text} priority`}
    >
      <span className="fx-prio-bars" aria-hidden="true">
        <i className={lvl >= 1 ? 'is-on' : undefined} />
        <i className={lvl >= 2 ? 'is-on' : undefined} />
        <i className={lvl >= 3 ? 'is-on' : undefined} />
      </span>
      {showLabel && text}
    </span>
  )
}
