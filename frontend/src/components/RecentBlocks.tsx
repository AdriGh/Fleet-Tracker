// Los reportes diarios por empresa y día (DVIR → Daily reports; antes
// "Recent DVIRs"). Tabla de la fusión: elegir un día muestra su vista previa
// (un botón por fila, así se llega con el teclado); el Excel y la papelera
// van aparte. La papelera solo con fleet.edit (el backend da 403 al resto).
import { downloadBlockUrl, type RecentBlock, type RecentSort } from '../api'
import { SortHeader } from './cockpit'

interface Props {
  blocks: RecentBlock[]
  sort: RecentSort
  onSort: (sort: RecentSort) => void
  onSelect: (id: number) => void
  onDelete: (block: RecentBlock) => void
  selectedId: number | null
  canDelete: boolean
}

const METRICS: { key: RecentSort; label: string }[] = [
  { key: 'n_reports', label: 'Reports' },
  { key: 'n_no_dvir', label: 'NO DVIR' },
  { key: 'n_unsafe', label: 'Unsafe' },
  { key: 'fleet_safe_pct', label: '% SAFE' },
]

const STROKE = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
  'aria-hidden': true, focusable: false,
}

export default function RecentBlocks({
  blocks, sort, onSort, onSelect, onDelete, selectedId, canDelete,
}: Props) {
  return (
    <div className="ck-table-wrap">
      <table className="ck-table dvx-blocks">
        <caption className="sr-only">
          Daily reports by company and day. Choose a day to see its preview.
        </caption>
        <colgroup>
          <col className="dvx-b-co" />
          <col className="dvx-b-day" />
          {METRICS.map((m) => <col key={m.key} className="dvx-b-n" />)}
          <col className={canDelete ? 'dvx-b-act2' : 'dvx-b-act1'} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col">Day</th>
            {METRICS.map((m) => (
              <SortHeader key={m.key} label={m.label} sortKey={m.key} align="right"
                sort={{ key: sort, dir: 'desc' }} onSort={onSort} />
            ))}
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {blocks.map((b) => {
            const sel = selectedId === b.id
            return (
              <tr key={b.id} className={`dvx-row${sel ? ' is-sel' : ''}`}
                onClick={() => onSelect(b.id)}>
                <td>{b.company}</td>
                <td>
                  <button type="button" className="ck-rowbtn dvx-rowbtn"
                    aria-pressed={sel}
                    aria-label={`Preview ${b.company} · ${b.date_label}`}
                    onClick={(e) => { e.stopPropagation(); onSelect(b.id) }}>
                    <b>{b.date_label}</b>
                  </button>
                </td>
                <td className="num">{b.n_reports}</td>
                <td className={`num${b.n_no_dvir > 0 ? ' dvx-warn' : ''}`}>{b.n_no_dvir}</td>
                <td className={`num${b.n_unsafe > 0 ? ' dvx-bad' : ''}`}>{b.n_unsafe}</td>
                <td className="num"><b>{b.fleet_safe_pct.toFixed(1)}%</b></td>
                <td className="dvx-b-actions">
                  <a className="ck-iconbtn dvx-iconbtn" href={downloadBlockUrl(b.id)}
                    title="Download Excel"
                    aria-label={`Download Excel: ${b.company} · ${b.date_label}`}
                    onClick={(e) => e.stopPropagation()}>
                    <svg {...STROKE}>
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <path d="M7 10l5 5 5-5" />
                      <path d="M12 15V3" />
                    </svg>
                  </a>
                  {canDelete && (
                    <button type="button" className="ck-iconbtn dvx-iconbtn dvx-del"
                      title="Delete report"
                      aria-label={`Delete report: ${b.company} · ${b.date_label}`}
                      aria-haspopup="dialog"
                      onClick={(e) => { e.stopPropagation(); onDelete(b) }}>
                      <svg {...STROKE}>
                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
