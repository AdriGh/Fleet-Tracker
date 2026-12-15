// Defects: los grupos de la app de una unidad dentro de su panel, cada uno con
// su chip "App", la edad desde el primer reporte, ×N, la historia y "Close…"
// (solo con maint.edit).
import { useId, useState } from 'react'
import type { Defect } from '../../api'
import { groupIds } from '../../appDefects'
import { Btn } from '../../components/cockpit'
import { AppDefectMeta } from '../../components/defects/AppDefectMeta'
import { DefectHistory } from '../../components/defects/DefectHistory'
import { DefectWhat } from '../../components/defects/DefectWhat'
import {
  closeGroupChange, closeUnitChange, type DefectChange,
} from '../../components/defects/defectChange'
import '../../styles/defects-app.css'

function AppGroupItem({ unit, defect, canEdit, onChange }: {
  unit: string
  defect: Defect
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  const [hist, setHist] = useState(false)
  const uid = useId()
  return (
    <li className="dfa-group">
      <div className="dfa-text">
        <p className="dfa-what" id={`${uid}-what`}><DefectWhat detail={defect.detail} /></p>
        <AppDefectMeta defect={defect} />
      </div>
      <div className="dfa-actions">
        <Btn size="sm" kind="quiet" aria-expanded={hist} aria-controls={`${uid}-hist`}
          aria-describedby={`${uid}-what`} onClick={() => setHist((h) => !h)}>
          History
        </Btn>
        {canEdit && (
          <Btn size="sm" aria-describedby={`${uid}-what`} aria-haspopup="dialog"
            onClick={() => onChange(closeGroupChange(unit, defect))}>
            Close…
          </Btn>
        )}
      </div>
      {hist && <DefectHistory ids={groupIds(defect)} id={`${uid}-hist`} />}
    </li>
  )
}

export function AppGroupList({ unit, groups, canEdit, onChange }: {
  unit: string
  groups: Defect[]
  canEdit: boolean
  onChange: (c: DefectChange) => void
}) {
  const uid = useId()
  if (groups.length === 0) return null
  const reports = groups.reduce((s, d) => s + (d.reports ?? 1), 0)
  return (
    <div className="dfa-block">
      <div className="dfa-block-head">
        <h4 className="dfa-block-title" id={`${uid}-t`}>From the Rigsmith app</h4>
        <span className="dfa-block-sub">
          {groups.length === 1 ? '1 defect' : `${groups.length} defects`}
          {reports > groups.length ? ` · ${reports} reports` : ''}
        </span>
        <span className="dfa-spacer" />
        {canEdit && (
          <Btn size="sm" aria-haspopup="dialog" onClick={() => onChange(closeUnitChange(unit, groups))}>
            Close all for this unit
          </Btn>
        )}
      </div>
      <ul className="dfa-groups" aria-labelledby={`${uid}-t`}>
        {groups.map((d) => (
          <AppGroupItem key={groupIds(d).join('-')} unit={unit} defect={d}
            canEdit={canEdit} onChange={onChange} />
        ))}
      </ul>
    </div>
  )
}
