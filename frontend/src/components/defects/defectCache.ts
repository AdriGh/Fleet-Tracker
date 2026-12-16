// Después de cerrar o reabrir defectos de la app: la lista cambia apenas
// responde el servidor, sin esperar las recargas (Fleet puede tardar), y los
// cierres de esta sesión quedan a mano para deshacerlos aunque el defecto se
// haya reportado antes del rango elegido en Defects.
import { useMemo } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { Defect, DefectCloseResult, DefectReopenResult } from '../../api'
import { groupIds, isAppDefect } from '../../appDefects'

// Vive en la caché de consultas: se borra al salir de la cuenta
// (removeQueries) y al recargar la página. Nunca pide nada al servidor.
const RECENT = ['defect-recent-closes'] as const
const KEEP_MS = 24 * 3_600_000

type Recent = { at: number; row: Defect }

const recentOf = (qc: QueryClient): Recent[] => qc.getQueryData<Recent[]>(RECENT) ?? []

/** Los cierres hechos en esta sesión (filas Resolved), del más nuevo al más viejo. */
export function useRecentCloses(): Defect[] {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: RECENT,
    queryFn: () => recentOf(qc),
    staleTime: Infinity,
    gcTime: Infinity,
  })
  return useMemo(() => (q.data ?? []).map((r) => r.row), [q.data])
}

/** Las filas Resolved que deja un cierre: una por grupo, con los ids que cerró esta persona. */
export function closedRows(groups: Defect[], r: DefectCloseResult): Defect[] {
  const done = new Set(r.closed)
  const out: Defect[] = []
  for (const g of groups) {
    const ids = groupIds(g).filter((i) => done.has(i))
    if (!ids.length) continue
    out.push({
      ...g, id: ids[0], ids, reports: ids.length, status: 'Resolved',
      resolution: r.resolution, resolved_at: r.resolved_at,
    })
  }
  return out
}

const every = (d: Defect, set: Set<number>) => {
  const ids = groupIds(d)
  return ids.length > 0 && ids.every((i) => set.has(i))
}

async function hold(qc: QueryClient) {
  // Una recarga que salió antes del cambio no debe pisar la lista nueva.
  await Promise.all([
    qc.cancelQueries({ queryKey: ['open-defects'] }),
    qc.cancelQueries({ queryKey: ['defect-stats'] }),
  ])
}

/** Cierre: los grupos salen de la lista de abiertos y pasan a Resolved en las estadísticas. */
export async function applyClosed(qc: QueryClient, groups: Defect[], r: DefectCloseResult) {
  await hold(qc)
  // En un cierre, lo saltado ya estaba cerrado (otra persona o un intento anterior).
  const gone = new Set([...r.closed, ...r.skipped])
  const mine = new Set(r.closed)
  qc.setQueryData<Defect[]>(['open-defects'], (rows) =>
    rows?.filter((d) => !(isAppDefect(d) && every(d, gone))))
  qc.setQueriesData<Defect[]>({ queryKey: ['defect-stats'] }, (rows) =>
    rows?.map((d) => (isAppDefect(d) && d.status !== 'Resolved' && every(d, mine)
      ? { ...d, status: 'Resolved', resolution: r.resolution, resolved_at: r.resolved_at }
      : d)))
  const rows = closedRows(groups, r)
  if (rows.length) {
    // Los de más de un día se descartan al guardar uno nuevo.
    const at = Date.now()
    qc.setQueryData<Recent[]>(RECENT, (prev) => [
      ...rows.map((row) => ({ at, row })),
      ...(prev ?? []).filter((x) => x.at >= at - KEEP_MS),
    ])
  }
}

/** Reapertura: el cierre sale de "Closed app defects"; la recarga lo trae de vuelta a los abiertos. */
export async function applyReopened(qc: QueryClient, r: DefectReopenResult) {
  await hold(qc)
  // En una reapertura, lo saltado ya estaba abierto.
  const back = new Set([...r.reopened, ...r.skipped])
  qc.setQueriesData<Defect[]>({ queryKey: ['defect-stats'] }, (rows) =>
    rows?.map((d) => (isAppDefect(d) && d.status === 'Resolved' && every(d, back)
      ? { ...d, status: 'Unsafe', resolution: '', resolved_at: null }
      : d)))
  qc.setQueryData<Recent[]>(RECENT, (prev) =>
    prev?.filter((x) => !groupIds(x.row).some((i) => back.has(i))))
}
