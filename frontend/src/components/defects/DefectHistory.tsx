// Historia de un grupo de defectos de la app: primero sus reportes (quién,
// cuándo y qué dijo, en qué walkaround) y después los cierres y reaperturas,
// con quién, cuándo y la nota. Los cambios se piden al abrirla.
import { useQuery } from '@tanstack/react-query'
import { defectEvents, type Defect, type DefectEvent } from '../../api'
import {
  defectText, displayDetail, eventWhen, longDate, resolutionLabel, walkType,
} from '../../appDefects'
import { Btn } from '../cockpit'
import '../../styles/defects-app.css'

// Un cierre deja un evento por reporte, todos con la misma nota y la misma
// hora: se muestran como uno. Se piden los 50 reportes más nuevos del grupo,
// de a 6 a la vez.
const MAX_IDS = 50
const PARALLEL = 6
const SHOWN_REPORTS = 8

type Entry = DefectEvent & { reports: number }

async function groupEvents(ids: number[]): Promise<Entry[]> {
  const wanted = ids.slice(0, MAX_IDS)
  const all: DefectEvent[] = []
  for (let i = 0; i < wanted.length; i += PARALLEL) {
    const chunk = await Promise.all(wanted.slice(i, i + PARALLEL).map((id) => defectEvents(id)))
    for (const list of chunk) all.push(...list)
  }
  const byKey = new Map<string, Entry>()
  for (const e of all) {
    const key = [e.kind, e.resolution ?? '', e.note, e.user_id ?? '', e.at].join('|')
    const prev = byKey.get(key)
    if (prev) prev.reports += 1
    else byKey.set(key, { ...e, reports: 1 })
  }
  return [...byKey.values()].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)
}

/** Los reportes del grupo, del más nuevo al más viejo (los crudos de /dvir/defects que haya). */
function Reports({ reports, total }: { reports: Defect[]; total: number }) {
  const shown = reports.slice(0, SHOWN_REPORTS)
  const rest = total - shown.length
  return (
    <div className="dfa-hist-part" role="group" aria-label="Reports, newest first">
      <p className="dfa-hist-sub" aria-hidden="true">Reports</p>
      <ol className="dfa-hist">
        {shown.map((r) => (
          <li key={r.id ?? r.block_date} className="dfa-hist-item">
            <div className="dfa-hist-head">
              <span className="dfa-hist-kind">Reported</span>
              {r.driver && <span className="dfa-hist-by">by {r.driver}</span>}
              <span className="dfa-when">{longDate(r.block_date)}</span>
              {r.dvir_type && <span className="dfa-when">· {walkType(r.dvir_type)}</span>}
            </div>
            <p className="dfa-hist-note">{defectText(displayDetail(r.detail)) || '—'}</p>
          </li>
        ))}
      </ol>
      {rest > 0 && (
        <p className="dfa-hist-msg">{rest === 1 ? '1 older report.' : `${rest} older reports.`}</p>
      )}
    </div>
  )
}

export function DefectHistory({ ids, id, reports = [] }: {
  ids: number[]
  id?: string
  /** Los reportes del grupo que trajo /dvir/defects (puede faltar alguno). */
  reports?: Defect[]
}) {
  const q = useQuery({
    queryKey: ['defect-events', ids.join(',')],
    queryFn: () => groupEvents(ids),
    staleTime: 0,
  })

  let body
  if (q.isPending) {
    body = <p className="dfa-hist-msg" role="status">Loading the history…</p>
  } else if (q.isError) {
    body = (
      <div className="dfa-hist-err" role="alert">
        <p className="dfa-hist-msg">
          Couldn’t load the history{q.error instanceof Error ? `: ${q.error.message}` : '.'}
        </p>
        <Btn size="sm" kind="quiet" onClick={() => void q.refetch()}>Try again</Btn>
      </div>
    )
  } else if (q.data.length === 0) {
    body = <p className="dfa-hist-msg">Not closed or reopened yet.</p>
  } else {
    body = (
      <ol className="dfa-hist" aria-label="Closed and reopened, newest first">
        {q.data.map((e) => (
          <li key={e.id} className="dfa-hist-item">
            <div className="dfa-hist-head">
              <span className="dfa-hist-kind">
                {e.kind === 'closed' ? `Closed as ${resolutionLabel(e.resolution)}` : 'Reopened'}
              </span>
              <span className="dfa-hist-by">by {e.user_name || e.mechanic || 'a former user'}</span>
              <span className="dfa-when">{eventWhen(e.at)}</span>
              {e.reports > 1 && <span className="dfa-when">· {e.reports} reports</span>}
            </div>
            {e.note && <p className="dfa-hist-note">{e.note}</p>}
          </li>
        ))}
      </ol>
    )
  }
  return (
    <div className="dfa-hist-wrap" id={id}>
      {reports.length > 0 && <Reports reports={reports} total={ids.length} />}
      <div className="dfa-hist-part" role="group" aria-label="Closed and reopened">
        {reports.length > 0 && <p className="dfa-hist-sub" aria-hidden="true">Closed and reopened</p>}
        {body}
        {ids.length > MAX_IDS && (
          <p className="dfa-hist-msg">Showing the history of the {MAX_IDS} newest reports.</p>
        )}
      </div>
    </div>
  )
}
