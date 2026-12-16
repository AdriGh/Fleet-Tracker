// Diagrama de UNA unidad con sus datos (v2.21): layout de ejes real (el que
// fijó el taller o el default por tipo) + la última calificación de cada
// llanta del walkaround + los defectos abiertos por zona. Lo usan el perfil
// de unidad (con selector de layout), Defects y el reporte PDF.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getUnitTires, listUnitLayouts, setUnitLayout, type UnitHints,
} from '../api'
import { usePerms } from '../perms'
import { notifyErr, notifyOk } from '../toast'
import type { TireMap } from '../unitGeometry'
import Skeleton from './Skeleton'
import UnitDiagram from './UnitDiagram'

export default function UnitMap({
  unit, hints = {}, zones, editable = false, legend = true,
}: {
  unit: string
  hints?: UnitHints
  zones?: Record<string, number>
  editable?: boolean          // selector de layout (maint.edit)
  legend?: boolean
}) {
  const qc = useQueryClient()
  const { can } = usePerms()
  const q = useQuery({
    queryKey: ['unit-tires', unit, hints.kind ?? '', hints.unit_type ?? '',
      hints.subtype ?? ''],
    queryFn: () => getUnitTires(unit, hints),
  })
  const canEdit = editable && can('maint.edit')
  const layoutsQ = useQuery({
    queryKey: ['unit-layouts'], queryFn: listUnitLayouts,
    staleTime: Infinity, enabled: canEdit,
  })

  if (q.isPending) return <Skeleton h={280} />
  if (!q.data) {
    return <div className="empty mini"><p>Couldn't load the unit map.</p></div>
  }
  const { layout, tires } = q.data
  // Solo las posiciones del layout actual (si el taller cambió el layout,
  // las calificaciones viejas de otras posiciones no se pintan).
  const map: TireMap = {}
  let last = ''
  for (const p of layout.walk) {
    const t = tires[p]
    if (!t) continue
    map[p] = t
    if (t.at && t.at > last) last = t.at
  }

  async function change(id: string) {
    try {
      await setUnitLayout(unit, id)
      await qc.invalidateQueries({ queryKey: ['unit-tires', unit] })
      notifyOk('Axle layout updated', unit)
    } catch (e) {
      notifyErr("Couldn't change the layout", e)
    }
  }

  return (
    <div className="unit-map">
      <UnitDiagram layout={layout} tires={map} zones={zones} legend={legend} />
      <div className="unit-map-meta">
        {canEdit && layoutsQ.data ? (
          <label className="unit-map-layout">
            <span>Axle layout</span>
            <select value={layout.override ? layout.id : ''}
              onChange={(e) => change(e.target.value)}>
              <option value="">Auto · {layout.override ? 'by unit type' : layout.label}</option>
              {layoutsQ.data.map((l) => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
          </label>
        ) : (
          <span>{layout.label}</span>
        )}
        <span className="muted">
          {/* La calificación es la del último walkaround: cerrar un defecto
              de llanta no la cambia hasta el siguiente. */}
          {last
            ? `Tire ratings as of the last inspection, ${new Date(last).toLocaleDateString('en-US', {
              month: 'short', day: 'numeric' })}`
            : 'No tire inspection yet'}
        </span>
      </div>
    </div>
  )
}
