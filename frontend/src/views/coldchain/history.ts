// ['reefer-history', id] → getReeferHistory(id, 24), con staleTime de 60 s y
// gateado por plan (§1.5): `enabled` y guard en cada refetch manual, porque
// refetch() ignora `enabled`.
import { useQuery } from '@tanstack/react-query'
import { getReeferHistory } from '../../api'
import { usePlan } from '../../plan'

export const HISTORY_STALE_MS = 60_000

export function useReeferHistory(id: string, want: boolean) {
  const plan = usePlan()
  const allowed = plan.has('cold_chain')
  const q = useQuery({
    queryKey: ['reefer-history', id],
    queryFn: () => getReeferHistory(id, 24),
    staleTime: HISTORY_STALE_MS,
    enabled: allowed && want,
  })
  const retry = () => {
    if (allowed) void q.refetch()
  }
  return { q, retry, allowed }
}
