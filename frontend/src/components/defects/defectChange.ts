// Qué se cierra o se reabre desde el diálogo (DefectChangeDialog): un grupo de
// re-reportes, todos los grupos de la app de una unidad o un cierre entero.
import type { Defect } from '../../api'
import { defectText, groupIds } from '../../appDefects'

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
  /** Las filas de los grupos: con ellas la lista cambia sin esperar la recarga. */
  groups: Defect[]
  /** Un solo grupo: lo que dijeron sus otros reportes, si no es lo mismo que la línea. */
  also?: string[]
  /** No se pudo leer el grupo entero (el detalle del DVIR sin red): el
   *  cambio va solo sobre los reportes que se conocen, y el diálogo lo dice. */
  partial?: boolean
}

/** El texto de un grupo en una línea, sin la categoría repetida. */
export const changeLine = (d: Defect) => defectText(d.detail) || d.dvir_type || 'Defect'

/** "Close…" de un grupo: todos sus reportes abiertos. */
export function closeGroupChange(unit: string, d: Defect, also: string[] = []): DefectChange {
  return {
    mode: 'close', scope: 'group', unit, ids: groupIds(d), lines: [changeLine(d)],
    reports: d.reports ?? 1, groups: [d], also,
  }
}

/** "Close all for this unit…": todos los grupos de la app abiertos de la unidad. */
export function closeUnitChange(unit: string, groups: Defect[]): DefectChange {
  return {
    mode: 'close', scope: 'unit', unit,
    ids: groups.flatMap(groupIds),
    lines: groups.map(changeLine),
    reports: groups.reduce((s, d) => s + (d.reports ?? 1), 0),
    groups,
  }
}

/** "Reopen…" de una fila Resolved: sus ids ya son el cierre entero. */
export function reopenChange(d: Defect, unit: string = d.unit, also: string[] = []): DefectChange {
  return {
    mode: 'reopen', scope: 'group', unit, ids: groupIds(d), lines: [changeLine(d)],
    reports: d.reports ?? 1, groups: [d], also,
  }
}
