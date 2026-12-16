// Defects (fase 3 de la fusión DVIR + walkaround): cada grupo de la app
// enlaza al DVIR donde se reportó por última vez. Los reportes crudos de
// /api/dvir/defects traen dvir_id; mientras no llegan (o si un reporte viejo
// no tiene DVIR), no se muestra el enlace.
import type { Defect } from '../../api'
import { reportsOf } from '../../appDefects'
import { Btn } from '../../components/cockpit'
import { useNav } from '../../cockpit/nav'

/** El DVIR del reporte más nuevo del grupo y cuántos DVIR distintos lo reportaron. */
export function dvirsOf(d: Defect, byId: Map<number, Defect>): { last: number | null; count: number } {
  let best: Defect | null = null
  const all = new Set<number>()
  for (const r of reportsOf(d, byId)) {
    if (r.dvir_id == null) continue
    all.add(r.dvir_id)
    if (!best || (r.id ?? 0) > (best.id ?? 0)) best = r
  }
  return { last: best?.dvir_id ?? null, count: all.size }
}

export function DvirLink({ defect, byId, describedBy }: {
  defect: Defect
  byId: Map<number, Defect>
  /** El id del texto del defecto (para el lector de pantalla). */
  describedBy?: string
}) {
  const { openDvir } = useNav()
  const { last, count } = dvirsOf(defect, byId)
  if (last == null) return null
  return (
    <Btn size="sm" kind="quiet" aria-describedby={describedBy} aria-haspopup="dialog"
      title={count > 1
        ? `Open DVIR #${last}, the last of ${count} DVIRs that reported it`
        : `Open DVIR #${last}, where it was reported`}
      onClick={() => openDvir(last)}>
      DVIR #{last}
    </Btn>
  )
}
