// Datos de un grupo de defectos: de dónde vino (chip "App" o "Demo"), cuánto
// lleva abierto desde el primer reporte y cuántas veces se reportó (×N).
import type { Defect } from '../../api'
import {
  ageLabel, firstReported, isAppDefect, isDemoDefect, longDate, walkType,
} from '../../appDefects'
import { Icon, Pill } from '../cockpit'
import '../../styles/defects-app.css'

/**
 * "App" para los reportados en la app de Rigsmith; "Demo" para los sintéticos
 * del ELD de demo. La explicación va también como texto para el lector de
 * pantalla (el title no llega con teclado ni con el dedo).
 */
export function SourceChip({ defect }: { defect: Defect }) {
  if (isDemoDefect(defect)) {
    return (
      <Pill tone="outline" size="sm" title="Sample data from the demo ELD. Not counted.">
        Demo<span className="sr-only">: sample data from the demo ELD, not counted</span>
      </Pill>
    )
  }
  if (defect.source === 'walkaround') {
    return (
      <Pill tone="outline" size="sm" title="Reported in a walkaround in the Rigsmith app">
        App<span className="sr-only">: reported in a walkaround in the Rigsmith app</span>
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

/** Quién y cuándo hizo el reporte más nuevo: "Pre-trip walkaround · L. Cordero · Dec 15, 2026". */
export function ReportedBy({ defect }: { defect: Defect }) {
  const bits = [walkType(defect.dvir_type), defect.driver, defect.block_date ? longDate(defect.block_date) : '']
    .filter(Boolean)
  if (!bits.length) return null
  return (
    <span className="dfa-by">
      {(defect.reports ?? 1) > 1 ? 'Last report: ' : <span className="sr-only">Reported: </span>}
      {bits.join(' · ')}
    </span>
  )
}
