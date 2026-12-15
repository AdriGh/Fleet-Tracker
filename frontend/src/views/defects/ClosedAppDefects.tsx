// Defects: los defectos de la app cerrados (filas Resolved de defect-stats en
// el rango elegido), con su resolución, cuándo se cerraron, la historia y
// "Reopen…" (solo con maint.edit) para deshacer un cierre por error. Reabrir
// manda los ids de la fila, que ya son el cierre entero.
import { useId, useState } from 'react'
import type { Defect } from '../../api'
import { eventWhen, groupIds, resolutionLabel } from '../../appDefects'
import { Btn, Pill } from '../../components/cockpit'
import { AppDefectMeta } from '../../components/defects/AppDefectMeta'
import { DefectHistory } from '../../components/defects/DefectHistory'
import { DefectWhat } from '../../components/defects/DefectWhat'
import { reopenChange, type DefectChange } from '../../components/defects/defectChange'
import '../../styles/defects-app.css'

function ClosedRow({ defect, canEdit, onChange }: {
  defect: Defect
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  const [hist, setHist] = useState(false)
  const uid = useId()
  const res = defect.resolution || ''
  return (
    <li className="dfa-closed-row">
      <div className="dfa-closed-unit">
        <b>{defect.unit}</b>
        <span>{defect.unit_kind === 'trailer' ? 'Trailer' : 'Truck'}</span>
      </div>
      <div className="dfa-text">
        <p className="dfa-what" id={`${uid}-what`}><DefectWhat detail={defect.detail} /></p>
        <span className="dfa-meta">
          <Pill tone={res === 'repaired' ? 'ok' : 'outline'} size="sm">{resolutionLabel(res)}</Pill>
          {defect.resolved_at && <span className="dfa-when">Closed {eventWhen(defect.resolved_at)}</span>}
          <AppDefectMeta defect={defect} showAge={false} />
        </span>
      </div>
      <div className="dfa-actions">
        <Btn size="sm" kind="quiet" aria-expanded={hist} aria-controls={`${uid}-hist`}
          aria-describedby={`${uid}-what`} onClick={() => setHist((h) => !h)}>
          History
        </Btn>
        {canEdit && (
          <Btn size="sm" aria-describedby={`${uid}-what`} aria-haspopup="dialog"
            onClick={() => onChange(reopenChange(defect))}>
            Reopen…
          </Btn>
        )}
      </div>
      {hist && <DefectHistory ids={groupIds(defect)} id={`${uid}-hist`} />}
    </li>
  )
}

export function ClosedAppDefects({ rows, rangeLabel, canEdit, onChange }: {
  /** Filas Resolved de la app (sin demo), ya filtradas. */
  rows: Defect[]
  rangeLabel: string
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  if (rows.length === 0) return null
  const sorted = [...rows].sort((a, b) =>
    (b.resolved_at ?? '').localeCompare(a.resolved_at ?? '') || a.unit.localeCompare(b.unit))
  return (
    <section className="card" aria-labelledby="dfa-closed-title">
      <div className="card-head">
        <h2 id="dfa-closed-title" tabIndex={-1}>Closed app defects</h2>
        <span className="sub">
          {rows.length} · reported in the last {rangeLabel}
          {canEdit ? ' · reopen one if it was closed by mistake' : ''}
        </span>
      </div>
      <div className="card-body">
        <ul className="dfa-closed">
          {sorted.map((d) => (
            <ClosedRow key={`${groupIds(d).join('-')}|${d.resolved_at ?? ''}`} defect={d}
              canEdit={canEdit} onChange={onChange} />
          ))}
        </ul>
      </div>
    </section>
  )
}
