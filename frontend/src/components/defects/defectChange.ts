// Qué se cierra o se reabre desde el diálogo (DefectChangeDialog): un grupo de
// re-reportes, todos los grupos de la app de una unidad o un cierre entero.
import type { Defect } from '../../api'
import { groupIds } from '../../appDefects'

export type DefectChange = {
  mode: 'close' | 'reopen'
  /** 'group': un grupo de re-reportes; 'unit': todos los grupos de la app de la unidad. */
  scope: 'group' | 'unit'
  unit: string
  /** Todos los ids (de todos los grupos). */
  ids: number[]
  /** Una línea por grupo: lo que se ve del defecto. */
  lines: string[]
  /** Reportes en total (la suma de los ×N). */
  reports: number
}

const line = (d: Defect) => d.detail || d.dvir_type || 'Defect'

/** "Close…" de un grupo: todos sus reportes abiertos. */
export function closeGroupChange(unit: string, d: Defect): DefectChange {
  return { mode: 'close', scope: 'group', unit, ids: groupIds(d), lines: [line(d)], reports: d.reports ?? 1 }
}

/** "Close all for this unit": todos los grupos de la app abiertos de la unidad. */
export function closeUnitChange(unit: string, groups: Defect[]): DefectChange {
  return {
    mode: 'close', scope: 'unit', unit,
    ids: groups.flatMap(groupIds),
    lines: groups.map(line),
    reports: groups.reduce((s, d) => s + (d.reports ?? 1), 0),
  }
}

/** "Reopen…" de una fila Resolved de defect-stats: sus ids ya son el cierre entero. */
export function reopenChange(d: Defect): DefectChange {
  return { mode: 'reopen', scope: 'group', unit: d.unit, ids: groupIds(d), lines: [line(d)], reports: d.reports ?? 1 }
}
