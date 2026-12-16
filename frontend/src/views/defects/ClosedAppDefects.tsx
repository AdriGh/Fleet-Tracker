// Defects: los defectos de la app cerrados, con su resolución, cuándo se
// cerraron, la historia y "Reopen…" (solo con maint.edit) para deshacer un
// cierre por error. Reabrir manda los ids de la fila, que ya son el cierre
// entero.
//
// Salen de las filas Resolved de defect-stats del rango elegido (el rango se
// mide por el reporte más nuevo del grupo) y, aparte, de los cierres hechos en
// esta sesión: un defecto reportado antes del rango también se puede reabrir
// apenas se cerró.
import { useId, useState } from 'react'
import type { Defect } from '../../api'
import { eventWhen, groupIds, reportsOf, resolutionLabel } from '../../appDefects'
import { Btn, Pill } from '../../components/cockpit'
import { AppDefectMeta, ReportedBy } from '../../components/defects/AppDefectMeta'
import { DefectHistory } from '../../components/defects/DefectHistory'
import { DefectWhat } from '../../components/defects/DefectWhat'
import { reopenChange, type DefectChange } from '../../components/defects/defectChange'
import { DvirLink } from './DvirLink'
import '../../styles/defects-app.css'

function ClosedRow({ defect, unit, byId, canEdit, onChange }: {
  defect: Defect
  /** El nombre de la unidad como se ve en la tabla. */
  unit: string
  byId: Map<number, Defect>
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  const [hist, setHist] = useState(false)
  const uid = useId()
  const res = defect.resolution || ''
  return (
    <li className="dfa-closed-row">
      <div className="dfa-closed-unit">
        <b>{unit}</b>
        <span>{defect.unit_kind === 'trailer' ? 'Trailer' : 'Truck'}</span>
      </div>
      <div className="dfa-text">
        <p className="dfa-what" id={`${uid}-what`}><DefectWhat detail={defect.detail} /></p>
        <span className="dfa-meta">
          <Pill tone={res === 'repaired' ? 'ok' : 'outline'} size="sm">{resolutionLabel(res)}</Pill>
          {defect.resolved_at && <span className="dfa-when">Closed {eventWhen(defect.resolved_at)}</span>}
          <AppDefectMeta defect={defect} showAge={false} />
        </span>
        <ReportedBy defect={defect} />
      </div>
      <div className="dfa-actions">
        <DvirLink defect={defect} byId={byId} describedBy={`${uid}-what`} />
        <Btn size="sm" kind="quiet" aria-expanded={hist} aria-controls={`${uid}-hist`}
          aria-describedby={`${uid}-what`} onClick={() => setHist((h) => !h)}>
          History
        </Btn>
        {canEdit && (
          <Btn size="sm" aria-describedby={`${uid}-what`} aria-haspopup="dialog"
            onClick={() => onChange(reopenChange(defect, unit))}>
            Reopen…
          </Btn>
        )}
      </div>
      {hist && (
        <DefectHistory ids={groupIds(defect)} id={`${uid}-hist`} reports={reportsOf(defect, byId)} />
      )}
    </li>
  )
}

const byClose = (a: Defect, b: Defect) =>
  (b.resolved_at ?? '').localeCompare(a.resolved_at ?? '') || a.unit.localeCompare(b.unit)

/** Key estable: el reporte más viejo del cierre y la hora del cierre. */
const closedKey = (d: Defect) => `${Math.min(...groupIds(d))}|${d.resolved_at ?? ''}`

export function ClosedAppDefects({ rows, earlier, rangeLabel, nameOf, byId, canEdit, onChange }: {
  /** Filas Resolved de la app en el rango (sin demo), ya filtradas. */
  rows: Defect[]
  /** Cerrados en esta sesión que el rango no trae (reportados antes). */
  earlier: Defect[]
  rangeLabel: string
  /** El nombre con que la tabla muestra la unidad. */
  nameOf: (unit: string) => string
  byId: Map<number, Defect>
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  if (rows.length === 0 && earlier.length === 0) return null
  const list = (items: Defect[], label?: string) => (
    <ul className="dfa-closed" aria-label={label}>
      {[...items].sort(byClose).map((d) => (
        <ClosedRow key={closedKey(d)} defect={d} unit={nameOf(d.unit)} byId={byId}
          canEdit={canEdit} onChange={onChange} />
      ))}
    </ul>
  )
  const total = rows.length + earlier.length
  const inRange = `Reported in the last ${rangeLabel}`
  const before = 'Reported earlier, closed in this session'
  return (
    <section className="card" aria-labelledby="dfa-closed-title">
      <div className="card-head">
        <h2 id="dfa-closed-title" tabIndex={-1}>Closed app defects</h2>
        <span className="sub">
          {earlier.length === 0 ? `${total} · reported in the last ${rangeLabel}` : total}
          {canEdit ? ' · reopen one if it was closed by mistake' : ''}
        </span>
      </div>
      <div className="card-body">
        {earlier.length === 0 ? list(rows) : (
          <div className="dfa-closed-parts">
            {rows.length > 0 && (
              <div>
                <h3 className="dfa-closed-sub">{inRange}</h3>
                {list(rows, inRange)}
              </div>
            )}
            <div>
              <h3 className="dfa-closed-sub">{before}</h3>
              {list(earlier, before)}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
