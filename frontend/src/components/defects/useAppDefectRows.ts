// Los reportes sueltos de la app (/dvir/defects: solo la base, no toca el
// ELD). Sirven para "Also reported" y la historia de cada grupo, y para darse
// cuenta de los cambios sin recargar a mano: se piden cada minuto y al volver
// a la pestaña, y si cambió qué reportes están abiertos (un chofer reportó
// algo, otra persona cerró o reabrió) se recargan las listas que sí pasan por
// el ELD (open-defects, defect-stats, la tarjeta del Dashboard).
import { useEffect, useMemo, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listDefects, type Defect } from '../../api'

const POLL_MS = 60_000

const appRows = (rows: Defect[] | undefined) =>
  (rows ?? []).filter((d) => d.source === 'walkaround' && typeof d.id === 'number')

export function useAppDefectRows({ withClosed = false }: { withClosed?: boolean } = {}) {
  const qc = useQueryClient()
  const openQ = useQuery({
    queryKey: ['db-defects', 'app-open'],
    queryFn: () => listDefects({ status: 'open' }),
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
  })
  const closedQ = useQuery({
    queryKey: ['db-defects', 'app-resolved'],
    queryFn: () => listDefects({ status: 'resolved' }),
    enabled: withClosed,
  })

  // Qué reportes de la app están abiertos: si cambia, se recarga lo del ELD.
  const openSig = useMemo(
    () => (openQ.data ? appRows(openQ.data).map((d) => d.id!).sort((a, b) => a - b).join(',') : null),
    [openQ.data])
  const lastSig = useRef<string | null>(null)
  useEffect(() => {
    if (openSig === null) return
    if (lastSig.current !== null && lastSig.current !== openSig) {
      // Sin cortar una recarga que ya está en curso (la de un cierre, por ejemplo).
      const opts = { cancelRefetch: false }
      void qc.invalidateQueries({ queryKey: ['open-defects'] }, opts)
      void qc.invalidateQueries({ queryKey: ['defect-stats'] }, opts)
      void qc.invalidateQueries({ queryKey: ['defect-intake'] }, opts)
      void qc.invalidateQueries({ queryKey: ['unit-open-defects'] }, opts)
    }
    lastSig.current = openSig
  }, [openSig, qc])

  const byId = useMemo(() => {
    const m = new Map<number, Defect>()
    for (const d of [...appRows(openQ.data), ...appRows(closedQ.data)]) m.set(d.id!, d)
    return m
  }, [openQ.data, closedQ.data])

  return { byId }
}
