// Datos de un grupo de defectos: de dónde vino (chip "App" o "Demo"), cuánto
// lleva abierto desde el primer reporte y cuántas veces se reportó (×N).
import type { Defect } from '../../api'
import { ageLabel, firstReported, isAppDefect, isDemoDefect, longDate } from '../../appDefects'
import { Icon, Pill } from '../cockpit'
import '../../styles/defects-app.css'

/** "App" para los reportados en la app de Rigsmith; "Demo" para los sintéticos del ELD de demo. */
export function SourceChip({ defect }: { defect: Defect }) {
  if (isDemoDefect(defect)) {
    return (
      <Pill tone="outline" size="sm" title="Sample data from the demo ELD. Not counted.">
        Demo
      </Pill>
    )
  }
  if (defect.source === 'walkaround') {
    return (
      <Pill tone="outline" size="sm" title="Reported in the Rigsmith app">
        App
      </Pill>
    )
  }
  return null
}

/**
 * La fila de datos de un grupo de la app: chip, edad desde el primer reporte y
 * ×N si se reportó más de una vez. `showAge` en false para los cerrados.
 */
export function AppDefectMeta({ defect, showAge = true, className }: {
  defect: Defect
  showAge?: boolean
  className?: string
}) {
  const first = firstReported(defect)
  const age = isAppDefect(defect) && showAge && first ? ageLabel(first) : ''
  const reps = defect.reports ?? 1
  return (
    <span className={'dfa-meta' + (className ? ' ' + className : '')}>
      <SourceChip defect={defect} />
      {age && (
        <span className="dfa-age" title={`First reported ${longDate(first)}`}>
          <Icon name="clock" size={16} />
          {age === 'Today' ? 'Reported today' : <><span className="sr-only">Open for </span>{age}</>}
        </span>
      )}
      {reps > 1 && (
        <Pill tone="neutral" size="sm" className="dfa-reps" title={`Reported ${reps} times`}>
          <span aria-hidden="true">×{reps}</span>
          <span className="sr-only">Reported {reps} times</span>
        </Pill>
      )}
    </span>
  )
}
