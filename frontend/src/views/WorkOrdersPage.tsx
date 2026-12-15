// Work Orders (§5.2 del rediseño fusión): cabecera, fila de FilterTile,
// toolbar sticky y cuatro vistas (List, Grid, Board, History) sobre UNA query
// ['workorders',''] (tope de 200 del backend). El drawer, el modal de alta y
// las vistas viven en views/workorders/; este archivo re-exporta los
// contratos de siempre.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { listWorkOrders, type WorkOrder } from '../api'
import {
  Btn, FilterChip, FilterTile, FreshText, Icon, PageHead, PanelState, RefreshButton, SearchField,
  Segmented,
} from '../components/cockpit'
import { loopStats } from '../cockpit/bridge'
import { fmtAgo, fmtDuration, fmtInt, fmtMoney0 } from '../cockpit/format'
import { useFreshIds, useNow, useSort } from '../cockpit/hooks'
import { useNav, type NavIntent } from '../cockpit/nav'
import { ageDays } from '../cockpit/time'
import {
  LIVE_STATUSES, WO_LABEL, countsFor, isTruncated, isWaitingParts, originOf, woMatches,
  type WoOrigin,
} from '../cockpit/wo'
import { usePerms } from '../perms'
import { usePlan } from '../plan'
import { useTerminals } from '../terminal'
import { CreateWoModal } from './workorders/CreateWoModal'
import { WoBoard } from './workorders/WoBoard'
import { WoDrawer } from './workorders/WoDrawer'
import { WoGrid } from './workorders/WoGrid'
import { HistorySummary, WoHistory } from './workorders/WoHistory'
import { WoList } from './workorders/WoList'
import {
  exportWorkOrdersCsv, isStatusFilter, sortHistory, sortWos,
  type HistSortKey, type StatusFilter, type WoSortKey, type WoView,
} from './workorders/meta'
import '../styles/workorders.css'

// Contratos que importan UnitProfilePage, Dashboard y Cold Chain.
export { STATUS_META, PIPELINE, CAMPAIGN_OPTS } from './workorders/meta'
export { WoDrawer }

type OriginFilter = 'all' | WoOrigin
type ActiveStatus = Exclude<StatusFilter, ''>

const PLUS_ICON = <Icon name="plus" size={18} />

const noMechanic = (w: WorkOrder) => !(w.mechanic || '').trim()

export default function WorkOrdersPage() {
  const qc = useQueryClient()
  const { can } = usePerms()
  const plan = usePlan()
  const coldChain = plan.has('cold_chain')
  const editable = can('maint.edit')
  const canInvoice = can('wo.invoice')
  const { terminalOf, labelOf, present } = useTerminals()

  // Intent (Dashboard / Cold Chain): se lee en el inicializador y se consume
  // al montar, así un remontaje no lo vuelve a aplicar.
  const { intent, consumeIntent } = useNav()
  const [startIntent] = useState(() => (intent?.kind === 'wo-filter' ? intent : null))
  useEffect(() => {
    if (startIntent) consumeIntent()
  }, [startIntent, consumeIntent])

  const [view, setView] = useState<WoView>(() =>
    (startIntent?.status === 'invoiced' ? 'history' : 'list'))
  const [statusF, setStatusF] = useState<StatusFilter>(() => {
    const s = startIntent?.status
    return isStatusFilter(s) ? s : ''
  })
  const [origin, setOrigin] = useState<OriginFilter>(() =>
    (startIntent?.origin === 'reefer' ? 'reefer' : 'all'))
  const [waiting, setWaiting] = useState(() => !!startIntent?.waiting)
  const [unassigned, setUnassigned] = useState(false)
  const [terminal, setTerminal] = useState('')
  const [q, setQ] = useState('')
  const [openWo, setOpenWo] = useState<number | null>(() =>
    (intent?.kind === 'wo-open' ? intent.id : null))
  const [creating, setCreating] = useState(false)
  // Paleta → una WO: abre su drawer. Vale al montar y también si la página ya
  // estaba abierta (el intent cambia sin remontaje). Se aplica durante el
  // render (como en Cold Chain) y se consume en el efecto.
  const [openedFrom, setOpenedFrom] = useState<NavIntent | null>(null)
  if (intent?.kind === 'wo-open' && intent !== openedFrom) {
    setOpenedFrom(intent)
    setOpenWo(intent.id)
  }
  useEffect(() => {
    if (openedFrom && intent === openedFrom) consumeIntent()
  }, [openedFrom, intent, consumeIntent])
  const [dragging, setDragging] = useState(false)
  const { sort, onSort } = useSort<WoSortKey>({ key: 'wo', dir: 'desc' })
  const { sort: hSort, onSort: onHSort } = useSort<HistSortKey>({ key: 'invoiced', dir: 'desc' })
  const now = useNow(30_000)

  // Una sola lista; el polling se pausa con el drawer abierto o arrastrando.
  const listQ = useQuery({
    queryKey: ['workorders', ''],
    queryFn: () => listWorkOrders(''),
    placeholderData: keepPreviousData,
    refetchInterval: openWo != null || dragging ? false : 60_000,
  })
  const data = listQ.data
  const wos = useMemo(() => data?.workorders ?? [], [data])
  const stats = data?.stats
  const mechanics = useMemo(() => data?.mechanics ?? [], [data])
  const truncated = isTruncated(data)
  const fresh = useFreshIds('workorders', data?.workorders.map((w) => w.id))
  const gState: 'loading' | 'error' | 'ready' = data ? 'ready'
    : listQ.isError ? 'error' : 'loading'

  // Terminales: chips solo si hay más de una. Si la elegida ya no está, el
  // filtro quedaría aplicado e invisible: se limpia.
  const woTerminals = useMemo(
    () => present(wos.map((w) => ({ unit: w.unit, company: w.company }))),
    [wos, present])
  if (terminal && data && (woTerminals.length < 2 || !woTerminals.includes(terminal))) {
    setTerminal('')
  }
  const termWos = useMemo(
    () => (terminal ? wos.filter((w) => terminalOf(w.unit, w.company) === terminal) : wos),
    [wos, terminal, terminalOf])

  // Origen reefer solo con cold_chain (un intent viejo no lo activa en Basic).
  const originF: OriginFilter = origin === 'reefer' && !coldChain ? 'all' : origin
  const history = view === 'history'
  // El filtro de estado vive en List/Grid; los flags no aplican a History.
  const statusOn: StatusFilter = view === 'list' || view === 'grid' ? statusF : ''
  const waitingOn = !history && waiting
  const unassignedOn = !history && unassigned

  // Base de la vista (activas o facturadas) → total de "{shown} of {total}".
  const viewBase = useMemo(
    () => wos.filter((w) => (history ? w.status === 'invoiced' : w.status !== 'invoiced')),
    [wos, history])
  // Todos los filtros menos el de origen: de acá salen los conteos del
  // segmentado Origin.
  const preOrigin = useMemo(() => viewBase.filter((w) =>
    (!terminal || terminalOf(w.unit, w.company) === terminal)
    && (!statusOn || w.status === statusOn)
    && (!waitingOn || isWaitingParts(w))
    && (!unassignedOn || noMechanic(w))
    && (!q.trim() || woMatches(w, q))),
  [viewBase, terminal, terminalOf, statusOn, waitingOn, unassignedOn, q])
  const originCounts = useMemo(() => {
    const c: Record<WoOrigin, number> = { reefer: 0, defect: 0, scan: 0, manual: 0 }
    for (const w of preOrigin) c[originOf(w)]++
    return c
  }, [preOrigin])
  const filtered = useMemo(
    () => (originF === 'all' ? preOrigin : preOrigin.filter((w) => originOf(w) === originF)),
    [preOrigin, originF])
  const rows = useMemo(
    () => (history ? sortHistory(filtered, hSort.key, hSort.dir) : sortWos(filtered, sort.key, sort.dir)),
    [filtered, history, hSort, sort])

  // --- Placa -----------------------------------------------------------------
  // Sin terminal, los conteos 1-5 son las stats globales del backend; con
  // terminal, countsFor sobre la lista cargada. Lo derivado en el cliente
  // (unassigned, sumas, medidor 6) sale siempre de la lista cargada.
  const counts = terminal ? countsFor(termWos) : stats
  const plate = useMemo(() => {
    let unassignedOpen = 0
    let waitingInProgress = 0
    let completedSum = 0
    let oldestWaiting: number | null = null
    let reeferLive = 0
    const today = new Date(now)
    for (const w of termWos) {
      if (w.status === 'open' && noMechanic(w)) unassignedOpen++
      if (w.status === 'in_progress' && isWaitingParts(w)) waitingInProgress++
      if (w.status === 'completed') completedSum += w.total || 0
      if (isWaitingParts(w)) {
        const d = ageDays(w.created_at, today)
        if (d != null && (oldestWaiting == null || d > oldestWaiting)) oldestWaiting = d
      }
      if (w.source === 'reefer' && LIVE_STATUSES.has(w.status)) reeferLive++
    }
    const loop = loopStats(termWos, truncated, today)
    return { unassignedOpen, waitingInProgress, completedSum, oldestWaiting, reeferLive, loop }
  }, [termWos, truncated, now])
  const plateNote = gState !== 'ready' ? null
    : terminal
      ? `Counts for ${labelOf(terminal)}${truncated ? ' · from the latest 200 work orders' : ''}`
      : truncated ? 'Showing latest 200' : null

  function refresh() {
    qc.invalidateQueries({ queryKey: ['workorders'] })
  }

  // Abrir desde una fila o tarjeta: el botón de la fila queda enfocado, así el
  // drawer le devuelve el foco al cerrar (también si se hizo clic en la celda).
  function openRow(id: number) {
    const el = document.querySelector<HTMLElement>(`[data-wo-row="${id}"]`)
    if (el && document.activeElement !== el) el.focus({ preventScroll: true })
    setOpenWo(id)
  }

  function closeDrawer(info?: { deleted?: boolean }) {
    const id = openWo
    // Si la WO se borró, su fila desaparece con el refresh: el foco va a la
    // fila vecina (la de abajo o, si era la última, la de arriba) o, sin
    // filas, al contenedor de resultados.
    let neighbor: string | null = null
    if (info?.deleted && id != null) {
      const els = Array.from(document.querySelectorAll<HTMLElement>('#wov-results [data-wo-row]'))
      const i = els.findIndex((el) => el.dataset.woRow === String(id))
      if (i >= 0) neighbor = (els[i + 1] ?? els[i - 1])?.dataset.woRow ?? null
    }
    setOpenWo(null)
    refresh()
    // Respaldo: si nadie recibió el foco (p. ej. el drawer se abrió desde el
    // modal de alta), va a la fila de la WO.
    if (id == null) return
    const settle = (lastTry: boolean) => {
      const a = document.activeElement
      const own = document.querySelector<HTMLElement>(`[data-wo-row="${id}"]`)
      if (info?.deleted) {
        // El foco puede estar todavía en la fila borrada si el refresh tarda.
        if (a && a !== document.body && a !== own) return
        if (own && !lastTry) return
        const next = neighbor ? document.querySelector<HTMLElement>(`[data-wo-row="${neighbor}"]`) : null
        const target = next ?? document.getElementById('wov-results')
        target?.focus()
        return
      }
      if (a && a !== document.body) return
      own?.focus()
    }
    window.setTimeout(() => settle(false), 650)
    if (info?.deleted) window.setTimeout(() => settle(true), 2000)
  }

  function changeView(v: WoView) {
    setView(v)
    if (v === 'board' || v === 'history') setStatusF('')
    if (v === 'history') {
      setWaiting(false)
      setUnassigned(false)
    }
  }

  // Medidores 1-4: filtro de estado (excluyentes; un segundo clic limpia).
  // En Board o History llevan a List con ese filtro.
  function pickStatus(s: ActiveStatus) {
    if (view === 'board' || view === 'history') {
      setView('list')
      setStatusF(s)
      return
    }
    setStatusF((cur) => (cur === s ? '' : s))
  }

  function toggleWaiting() {
    if (history) {
      setView('list')
      setWaiting(true)
      return
    }
    setWaiting((v) => !v)
  }

  const anyFilter = !!statusOn || originF !== 'all' || waitingOn || unassignedOn
    || !!terminal || !!q.trim()
  function clearFilters() {
    setStatusF('')
    setOrigin('all')
    setWaiting(false)
    setUnassigned(false)
    setTerminal('')
    setQ('')
  }

  // Sin datos (cargando o error) no hay conteos: un "0" mentiría.
  const oc = data ? originCounts : null
  const originOpts: { value: OriginFilter; label: string; count?: number }[] = [
    { value: 'all', label: 'All' },
    ...(coldChain ? [{ value: 'reefer' as const, label: 'Reefer fault', count: oc?.reefer }] : []),
    { value: 'defect', label: 'Defect', count: oc?.defect },
    { value: 'scan', label: 'Scanned', count: oc?.scan },
    { value: 'manual', label: 'Manual', count: oc?.manual },
  ]

  const active = counts ? counts.open + counts.assigned + counts.in_progress : 0
  // Subtítulo: frescura · activas · listas para facturar.
  const sub = (
    <>
      <FreshText updatedAt={listQ.dataUpdatedAt} isError={listQ.isError} />
      {counts && gState === 'ready' && (
        <>
          <span className="fx-sep" aria-hidden="true" />
          <span><strong>{fmtInt(active)}</strong> active</span>
          <span className="fx-sep" aria-hidden="true" />
          <span><strong>{fmtInt(counts.completed)}</strong> ready to invoice</span>
        </>
      )}
    </>
  )

  // --- Cuerpo según estado ----------------------------------------------------
  let body: ReactNode
  if (gState === 'loading') {
    body = (
      <div className="ck-panel wov-panel">
        <PanelState status="loading" what="work orders" rows={10} />
      </div>
    )
  } else if (gState === 'error') {
    body = (
      <div className="ck-panel wov-panel">
        <PanelState status="error" what="work orders" error={listQ.error}
          onRetry={() => { void listQ.refetch() }} />
      </div>
    )
  } else if (wos.length === 0) {
    body = (
      <div className="ck-panel wov-panel">
        <PanelState
          status="empty"
          what="work orders"
          empty={{
            title: 'No work orders yet.',
            body: 'Open one here or from a defect in Fleet.'
              + (coldChain ? ' Reefer faults can open them on their own.' : ''),
            action: editable ? (
              <Btn icon={PLUS_ICON} onClick={() => setCreating(true)}>
                New work order
              </Btn>
            ) : undefined,
          }}
        />
      </div>
    )
  } else if (viewBase.length === 0) {
    body = (
      <div className="ck-panel wov-panel">
        {history ? (
          <PanelState status="empty" what="invoiced work orders"
            empty={{ title: 'No invoiced work orders yet.' }} />
        ) : (
          <PanelState
            status="empty"
            what="active work orders"
            empty={{
              title: 'No active work orders.',
              body: 'Invoiced work orders are in History.',
              action: (
                <Btn kind="quiet" size="sm" onClick={() => changeView('history')}>
                  Open History
                </Btn>
              ),
            }}
          />
        )}
      </div>
    )
  } else if (rows.length === 0) {
    body = (
      <div className="ck-panel wov-panel">
        <PanelState
          status="empty"
          what="work orders"
          empty={{
            title: 'No work orders match these filters.',
            action: <Btn kind="quiet" size="sm" onClick={clearFilters}>Clear filters</Btn>,
          }}
        />
      </div>
    )
  } else if (view === 'grid') {
    body = <WoGrid rows={rows} openId={openWo} onOpen={openRow} fresh={fresh} truncated={truncated} />
  } else if (view === 'board') {
    body = (
      <WoBoard rows={rows} editable={editable} canInvoice={canInvoice} openId={openWo}
        onOpen={openRow} fresh={fresh} truncated={truncated} onDragging={setDragging} />
    )
  } else if (history) {
    body = (
      <WoHistory rows={rows} sort={hSort} onSort={onHSort} openId={openWo} onOpen={openRow}
        truncated={truncated} />
    )
  } else {
    body = (
      <WoList rows={rows} sort={sort} onSort={onSort} openId={openWo} onOpen={openRow}
        fresh={fresh} truncated={truncated} />
    )
  }

  const g = (v: number | undefined) => fmtInt(v ?? 0)

  return (
    <div className="page page-wide fx-page wov">
      <PageHead
        title="Work Orders"
        sub={sub}
        actions={(
          <>
            <RefreshButton onRefresh={() => listQ.refetch()}
              label={listQ.isError ? 'Try again' : 'Refresh'} />
            <Btn disabled={gState !== 'ready' || rows.length === 0}
              onClick={() => exportWorkOrdersCsv(rows, history)}>
              Export CSV
            </Btn>
            {editable && (
              <Btn kind="ink" icon={PLUS_ICON} onClick={() => setCreating(true)}>
                New work order
              </Btn>
            )}
          </>
        )}
      />

      {listQ.isError && data && (
        <p className="fx-note fx-note--warn wov-warn" role="status">
          Couldn’t refresh — showing data from {fmtAgo(Math.max(0, now - listQ.dataUpdatedAt))}.
        </p>
      )}

      <div className="wov-tilewrap">
        <div className="wov-tiles" data-n={coldChain ? 6 : 5}>
          <FilterTile
            label="Open"
            icon="stOpen"
            value={g(counts?.open)}
            context={`${fmtInt(plate.unassignedOpen)} unassigned`}
            state={gState}
            pressed={statusOn === 'open'}
            onClick={() => pickStatus('open')}
            controls="wov-results"
          />
          <FilterTile
            label="Assigned"
            icon="stAssigned"
            value={g(counts?.assigned)}
            context="queued"
            state={gState}
            pressed={statusOn === 'assigned'}
            onClick={() => pickStatus('assigned')}
            controls="wov-results"
          />
          <FilterTile
            label="In progress"
            icon="stProgress"
            value={g(counts?.in_progress)}
            context={`${fmtInt(plate.waitingInProgress)} waiting on parts`}
            state={gState}
            pressed={statusOn === 'in_progress'}
            onClick={() => pickStatus('in_progress')}
            controls="wov-results"
          />
          <FilterTile
            label="Completed"
            icon="stDone"
            value={g(counts?.completed)}
            context={`ready to invoice · ${fmtMoney0(plate.completedSum)}`}
            state={gState}
            pressed={statusOn === 'completed'}
            onClick={() => pickStatus('completed')}
            controls="wov-results"
          />
          <FilterTile
            label="Waiting on parts"
            icon="stParts"
            warn={(counts?.waiting_parts ?? 0) > 0}
            value={g(counts?.waiting_parts)}
            context={(counts?.waiting_parts ?? 0) > 0 && plate.oldestWaiting != null
              ? `oldest ${fmtInt(plate.oldestWaiting)} d` : 'none waiting'}
            state={gState}
            pressed={waitingOn}
            onClick={toggleWaiting}
            controls="wov-results"
          />
          {coldChain && (
            <FilterTile
              label="From reefer faults"
              icon="snow"
              value={fmtInt(plate.reeferLive)}
              context={plate.loop.closed30d > 0
                ? `median close ${fmtDuration(plate.loop.medianCloseMs)} · 30 d`
                : 'none closed in 30 d'}
              state={gState}
              pressed={originF === 'reefer'}
              onClick={() => setOrigin((o) => (o === 'reefer' ? 'all' : 'reefer'))}
              controls="wov-results"
            />
          )}
        </div>
        {plateNote && <p className="fx-note wov-plate-note">{plateNote}</p>}
      </div>

      <div className="ck-toolbar wov-toolbar">
        <Segmented
          label="View"
          className="wov-views"
          value={view}
          onChange={changeView}
          options={[
            { value: 'list', label: 'List' },
            { value: 'grid', label: 'Grid' },
            { value: 'board', label: 'Board' },
            { value: 'history', label: 'History', count: stats?.invoiced },
          ]}
        />
        <div className="wov-search">
          <SearchField value={q} onChange={setQ} label="Search work orders" width={340}
            placeholder="Search unit, title, mechanic or WO #" />
        </div>
        <div className="wov-chips">
          <span className="ck-label wov-chips-label" aria-hidden="true">Origin</span>
          <Segmented label="Origin" size="sm" selectBelow={560} className="wov-origin-seg"
            value={originF} onChange={setOrigin} options={originOpts} />
          {!history && (
            <FilterChip label="Unassigned" pressed={unassigned}
              onClick={() => setUnassigned((v) => !v)} />
          )}
          {!history && (
            <FilterChip label="Waiting on parts" pressed={waiting} onClick={toggleWaiting} />
          )}
          {woTerminals.length > 1 && woTerminals.map((t) => (
            <FilterChip key={t} label={labelOf(t)} pressed={terminal === t}
              onClick={() => setTerminal((cur) => (cur === t ? '' : t))} />
          ))}
          {statusOn && (
            <button type="button" className="ck-chip wov-statuschip"
              aria-label={`Remove filter Status: ${WO_LABEL[statusOn]}`}
              onClick={() => setStatusF('')}>
              Status: {WO_LABEL[statusOn]}
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <div className="wov-tools-end">
          <span className="fx-count wov-count" aria-live="polite">
            {gState === 'ready' && (
              <><b>{fmtInt(rows.length)}</b> of {fmtInt(viewBase.length)}</>
            )}
          </span>
          {anyFilter && (
            <Btn kind="quiet" size="sm" onClick={clearFilters}>Clear filters</Btn>
          )}
        </div>
      </div>

      <div id="wov-results" className="wov-results" tabIndex={-1}>
        {history && gState === 'ready' && viewBase.length > 0 && <HistorySummary stats={stats} />}
        {body}
      </div>

      {creating && (
        <CreateWoModal
          mechanics={mechanics}
          onClose={() => setCreating(false)}
          onCreated={(id) => { setCreating(false); refresh(); setOpenWo(id) }}
        />
      )}

      <WoDrawer woId={openWo} mechanics={mechanics} onClose={closeDrawer} />
    </div>
  )
}
