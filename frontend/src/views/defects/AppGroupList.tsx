// Defects: los grupos de la app de una unidad dentro de su panel, cada uno con
// su chip "App", la edad desde el primer reporte, ×N, quién y cuándo hizo el
// último reporte, lo que dijeron los anteriores, la historia, el enlace a su
// DVIR (fase 3) y "Close…" (solo con maint.edit).
import { useId, useState } from 'react'
import type { Defect } from '../../api'
import { alsoReported, groupIds, reportsOf } from '../../appDefects'
import { Btn } from '../../components/cockpit'
import { AppDefectMeta, ReportedBy } from '../../components/defects/AppDefectMeta'
import { DefectHistory } from '../../components/defects/DefectHistory'
import { DefectWhat } from '../../components/defects/DefectWhat'
import {
  closeGroupChange, closeUnitChange, type DefectChange,
} from '../../components/defects/defectChange'
import { DvirLink } from './DvirLink'
import '../../styles/defects-app.css'

const SHOWN_ALSO = 2

/** Key estable de un grupo: su reporte más viejo (un re-reporte suma ids más nuevos). */
const groupKey = (d: Defect) => String(Math.min(...groupIds(d)))

function AppGroupItem({ unit, defect, byId, canEdit, onChange }: {
  unit: string
  defect: Defect
  byId: Map<number, Defect>
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  const [hist, setHist] = useState(false)
  const uid = useId()
  const reports = reportsOf(defect, byId)
  const also = alsoReported(defect, reports)
  return (
    <li className="dfa-group">
      <div className="dfa-text">
        <p className="dfa-what" id={`${uid}-what`}><DefectWhat detail={defect.detail} /></p>
        {also.length > 0 && (
          <p className="dfa-also">
            Also reported: {also.slice(0, SHOWN_ALSO).join('; ')}
            {also.length > SHOWN_ALSO ? `; and ${also.length - SHOWN_ALSO} more in History` : ''}
          </p>
        )}
        <AppDefectMeta defect={defect} />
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
            onClick={() => onChange(closeGroupChange(unit, defect, also))}>
            Close…
          </Btn>
        )}
      </div>
      {hist && <DefectHistory ids={groupIds(defect)} id={`${uid}-hist`} reports={reports} />}
    </li>
  )
}

export function AppGroupList({ unit, groups, byId, canEdit, onChange }: {
  unit: string
  groups: Defect[]
  /** Los reportes crudos de la app por id (para "Also reported" y la historia). */
  byId: Map<number, Defect>
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  const uid = useId()
  if (groups.length === 0) return null
  const reports = groups.reduce((s, d) => s + (d.reports ?? 1), 0)
  return (
    <div className="dfa-block">
      <div className="dfa-block-head">
        <h4 className="dfa-block-title" id={`${uid}-t`}>From DVIRs in the Rigsmith app</h4>
        <span className="dfa-block-sub">
          {groups.length === 1 ? '1 defect' : `${groups.length} defects`}
          {reports > groups.length ? ` · ${reports} reports` : ''}
        </span>
        <span className="dfa-spacer" />
        {canEdit && (
          <Btn size="sm" aria-haspopup="dialog" onClick={() => onChange(closeUnitChange(unit, groups))}>
            Close all for this unit…
          </Btn>
        )}
      </div>
      <ul className="dfa-groups" aria-labelledby={`${uid}-t`}>
        {groups.map((d) => (
          <AppGroupItem key={groupKey(d)} unit={unit} defect={d} byId={byId}
            canEdit={canEdit} onChange={onChange} />
        ))}
      </ul>
    </div>
  )
}
