// Pestaña DVIRs (4.1): un renglón por DVIR de la app, el más nuevo primero,
// con filtros de fecha, unidad, chofer y resultado, y paginada. Un clic (o
// Enter en la fecha) abre el detalle en el cajón ancho.
//
// Los filtros de unidad y chofer son exactos en el backend: las opciones
// salen de Fleet y del roster, más las que trae la página (un chofer que ya
// no está en el roster igual se puede elegir).
import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listDvirRoster, listFleet } from '../../api'
import { listDvirs, type DvirResult, type DvirRow } from '../../dvirApi'
import { Btn, PanelState, Pill } from '../../components/cockpit'
import { useNav } from '../../cockpit/nav'
import { usePerms } from '../../perms'
import {
  daysAgo, defectsState, fmtSigned, kindLabel, plural, resultLabel,
} from './format'

const PAGE = 25

type Range = '7' | '30' | '90' | 'all'
const RANGES: { value: Range; label: string }[] = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
]
const DEFAULT_RANGE: Range = '7'

const byName = (a: string, b: string) => a.localeCompare(b, 'en-US', { numeric: true })

export function ResultCell({ r }: { r: DvirRow }) {
  const safe = r.result === 'safe' || r.defects_count === 0
  return <Pill tone={safe ? 'ok' : 'neutral'} size="sm">{resultLabel(r)}</Pill>
}

export function DefectsCell({ r }: { r: DvirRow }) {
  const state = defectsState(r)
  if (!state) return <span className="ck-faint" aria-label="No defects">—</span>
  return r.open_defects > 0
    ? <Pill tone="warn" size="sm">{state}</Pill>
    : <Pill tone="outline" size="sm">{state}</Pill>
}

export function DvirList({ eldLine, onShowDaily, onNew, initialUnit }: {
  /** La org importa reportes diarios: se dice dónde están los del ELD. */
  eldLine: boolean
  /** Llega desde el perfil de la unidad: la lista nace filtrada, sin límite de fecha. */
  initialUnit?: string
  onShowDaily: () => void
  /** "New DVIR" del estado vacío (solo con dvir.inspect). */
  onNew?: () => void
}) {
  const { openDvir } = useNav()
  const { can } = usePerms()
  const [range, setRange] = useState<Range>(initialUnit ? 'all' : DEFAULT_RANGE)
  const [unit, setUnit] = useState(initialUnit ?? '')
  const [driver, setDriver] = useState('')
  const [result, setResult] = useState<'' | DvirResult>('')
  const [page, setPage] = useState(0)

  const since = range === 'all' ? undefined : daysAgo(Number(range) - 1)
  const filters = { unit, driver, result: result || undefined, since }
  const listQ = useQuery({
    queryKey: ['dvirs', 'list', filters, page],
    queryFn: () => listDvirs({ ...filters, limit: PAGE, offset: page * PAGE }),
    placeholderData: keepPreviousData,
  })
  const fleetQ = useQuery({ queryKey: ['fleet'], queryFn: listFleet })
  const rosterQ = useQuery({ queryKey: ['dvir-roster'], queryFn: listDvirRoster })

  const data = listQ.data
  const rows = useMemo(() => data?.dvirs ?? [], [data])
  const total = data?.total ?? 0
  // Con otro filtro o página, la lista anterior queda a la vista hasta que
  // llega la nueva: atenuada y marcada como ocupada, y sin su total.
  const stale = listQ.isPlaceholderData
  const filtered = range !== DEFAULT_RANGE || !!unit || !!driver || !!result

  const unitOptions = useMemo(() => {
    const s = new Set<string>()
    for (const u of fleetQ.data ?? []) if (!u.archived && u.unit) s.add(u.unit)
    for (const r of rows) if (r.unit) s.add(r.unit)
    if (unit) s.add(unit)
    return [...s].sort(byName)
  }, [fleetQ.data, rows, unit])
  const driverOptions = useMemo(() => {
    const s = new Set<string>()
    for (const d of rosterQ.data ?? []) if (d.name) s.add(d.name)
    for (const r of rows) if (r.driver) s.add(r.driver)
    if (driver) s.add(driver)
    return [...s].sort(byName)
  }, [rosterQ.data, rows, driver])

  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0) }
  const clear = () => {
    setRange(DEFAULT_RANGE); setUnit(''); setDriver(''); setResult(''); setPage(0)
  }

  const status = listQ.isPending ? 'loading'
    : listQ.isError && !data ? 'error'
      : rows.length === 0 ? 'empty' : 'ready'
  const rangeLabel = RANGES.find((r) => r.value === range)?.label.toLowerCase() ?? ''
  const empty = filtered
    ? {
        title: 'No DVIRs match these filters',
        body: range !== 'all' && !unit && !driver && !result
          ? `No DVIR was signed in the ${rangeLabel}.`
          : 'Try another unit, driver or result, or a longer date range.',
        action: <Btn size="sm" onClick={clear}>Clear filters</Btn>,
      }
    : {
        title: 'No DVIRs yet',
        body: 'A DVIR shows up here when a driver signs one in the Rigsmith app, or when someone in the shop does one with New DVIR.',
        action: onNew && can('dvir.inspect')
          ? <Btn size="sm" kind="ink" onClick={onNew}>New DVIR</Btn> : undefined,
      }
  // El rango sale de la página que se ve: mientras carga otra, la de antes
  // (si no, decía "26–50 of 30").
  const shownFrom = data?.offset ?? page * PAGE
  const first = shownFrom + 1
  const last = shownFrom + rows.length

  return (
    <div className="dvx-list">
      {eldLine && (
        <p className="fx-note dvx-eld">
          DVIRs from your ELD are listed by day in{' '}
          <button type="button" className="ck-link dvx-inline-link" onClick={onShowDaily}>
            Daily reports
          </button>.
        </p>
      )}

      <div className="dvx-filters" role="group" aria-label="Filter DVIRs">
        <label className="dvx-filter">
          <span className="sr-only">Date range</span>
          <select className="fx-select" value={range}
            onChange={(e) => change(setRange)(e.target.value as Range)}>
            {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className="dvx-filter">
          <span className="sr-only">Unit</span>
          <select className="fx-select" value={unit}
            onChange={(e) => change(setUnit)(e.target.value)}>
            <option value="">All units</option>
            {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="dvx-filter">
          <span className="sr-only">Driver</span>
          <select className="fx-select" value={driver}
            onChange={(e) => change(setDriver)(e.target.value)}>
            <option value="">All drivers</option>
            {driverOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label className="dvx-filter">
          <span className="sr-only">Result</span>
          <select className="fx-select" value={result}
            onChange={(e) => change(setResult)(e.target.value as '' | DvirResult)}>
            <option value="">Any result</option>
            <option value="defects">With defects</option>
            <option value="safe">Safe</option>
          </select>
        </label>
        {filtered && (
          <Btn kind="quiet" onClick={clear}>Clear filters</Btn>
        )}
        <span className="fx-count dvx-total" aria-live="polite">
          {data && !stale ? <><b>{total.toLocaleString('en-US')}</b> {total === 1 ? 'DVIR' : 'DVIRs'}</> : null}
        </span>
      </div>

      {listQ.isError && data && (
        <p className="fx-note fx-note--warn" role="status">
          Couldn’t refresh the list. Showing what was loaded before.
        </p>
      )}

      <section className={`ck-panel dvx-panel${stale ? ' is-stale' : ''}`} aria-label="DVIRs"
        aria-busy={stale || undefined}>
        {stale && <div className="loadbar" aria-hidden="true" />}
        <PanelState status={status} what="DVIRs" rows={6} error={listQ.error}
          onRetry={() => { void listQ.refetch() }} empty={empty}>
          <div className="ck-table-wrap">
            <table className="ck-table dvx-table">
              <caption className="sr-only">
                DVIRs, newest first{total > PAGE ? `, ${first} to ${last} of ${total}` : ''}
              </caption>
              <colgroup>
                <col className="dvx-c-signed" />
                <col className="dvx-c-unit" />
                <col className="dvx-c-driver" />
                <col className="dvx-c-result" />
                <col className="dvx-c-defects" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Signed</th>
                  <th scope="col">Unit</th>
                  <th scope="col">Driver</th>
                  <th scope="col">Result</th>
                  <th scope="col">Defects</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const when = fmtSigned(r.signed_at)
                  return (
                    <tr key={r.id} className="dvx-row" onClick={(e) => {
                      e.currentTarget.querySelector<HTMLButtonElement>('.dvx-rowbtn')?.focus()
                      openDvir(r.id)
                    }}>
                      <td>
                        <button type="button" className="ck-rowbtn dvx-rowbtn"
                          aria-label={`Open DVIR #${r.id}, ${kindLabel(r.unit_kind)} ${r.unit}, ${when}`}
                          onClick={(e) => { e.stopPropagation(); openDvir(r.id) }}>
                          <span className="dvx-when">{when}</span>
                          <span className="dvx-no">#{r.id}</span>
                        </button>
                      </td>
                      <td>
                        <span className="dvx-unit">{r.unit}</span>
                        <span className="dvx-sub">{kindLabel(r.unit_kind)}</span>
                      </td>
                      <td>
                        <span className="dvx-driver">{r.driver || '—'}</span>
                        {r.entered_by && (
                          <span className="dvx-by">Entered by {r.entered_by}</span>
                        )}
                      </td>
                      <td><ResultCell r={r} /></td>
                      <td><DefectsCell r={r} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {total > PAGE && (
            <div className="ck-panel-foot dvx-pager">
              <span>
                {first.toLocaleString('en-US')}–{last.toLocaleString('en-US')} of{' '}
                {plural(total, 'DVIR')}
              </span>
              <span className="dvx-pager-btns">
                <Btn disabled={page === 0 || listQ.isFetching}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}>
                  Previous
                </Btn>
                <Btn disabled={last >= total || listQ.isFetching}
                  onClick={() => setPage((p) => p + 1)}>
                  Next
                </Btn>
              </span>
            </div>
          )}
        </PanelState>
      </section>
    </div>
  )
}
