// Cold Chain (§5.3 del rediseño fusión): lecturas de reefers, la sección
// "Faults → work orders" con tickets, la tabla con su detalle y la grilla de
// 24 h. El color aparece solo cuando una lectura sale de su banda; rojo solo
// para lo urgente.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import '../styles/coldchain.css'
import type { ReeferUnit } from '../api'
import {
  Btn, FaultTickets, FilterTile, FreshText, Icon, Led, PageHead, PanelState, Pill, RefreshButton,
  RuleChip, SearchField, Segmented, type IconName,
} from '../components/cockpit'
import { fmtAgo, fmtInt } from '../cockpit/format'
import { useNow } from '../cockpit/hooks'
import { useNav, type NavIntent } from '../cockpit/nav'
import { sourceLabel } from '../cockpit/reefer'
import { useBridge } from '../cockpit/useBridge'
import { usePerms } from '../perms'
import { WoDrawer } from './WorkOrdersPage'
import { exportColdChainCsv } from './coldchain/exportCsv'
import {
  SORT_FIRST_DIR, TABLE_ID, ccStats, faultsByUnit, matchesFilter, matchesSearch, rowBtnId,
  sortUnits, type CcFilter, type CcSort, type CcSortKey,
} from './coldchain/model'
import { ReeferTable } from './coldchain/ReeferTable'
import { SparkGrid } from './coldchain/SparkGrid'

const FEED_TITLE = 'Reefer readings from your connected feed'
const SEVERITY_ORDER: CcSort = { key: 'severity', dir: 'asc' }
const NO_FAULTS: never[] = []

export default function ReeferPage() {
  const qc = useQueryClient()
  const nav = useNav()
  const { can } = usePerms()
  const laneHeadId = useId()
  const [openWo, setOpenWo] = useState<number | null>(null)
  const bridge = useBridge({ paused: openWo != null })
  const now = useNow(10_000)

  const data = bridge.reefer.data
  const units = useMemo(() => data?.units ?? [], [data])
  const source = bridge.source

  const [filter, setFilter] = useState<CcFilter>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<CcSort>(SEVERITY_ORDER)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [allFaults, setAllFaults] = useState(false)
  const [missing, setMissing] = useState<string | null>(null)
  const [focusReq, setFocusReq] = useState<{ id: string; n: number } | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  const byUnit = faultsByUnit(bridge.faults)
  const faultsOf = (unit: string) => byUnit.get(unit) ?? NO_FAULTS
  const stats = ccStats(units, bridge.faults, now)
  const shown = sortUnits(
    units.filter((u) => matchesFilter(u, filter, faultsOf(u.unit), now) && matchesSearch(u, query)),
    sort, now)

  const focusUnit = (u: ReeferUnit) => {
    if (!shown.some((x) => x.id === u.id)) {
      setFilter('all')
      setQuery('')
    }
    setExpanded(u.id)
    setFocusReq((r) => ({ id: u.id, n: (r?.n ?? 0) + 1 }))
  }

  // Intent {kind:'reefer-unit'}: al montar o mientras la pantalla ya está
  // abierta (p. ej. desde el drawer), en cuanto hay datos.
  const intent = nav.intent?.kind === 'reefer-unit' ? nav.intent : null
  const [handled, setHandled] = useState<NavIntent | null>(null)
  if (intent && intent !== handled && data) {
    setHandled(intent)
    setOpenWo(null)
    const u = units.find((x) => x.unit === intent.unit)
    if (u) {
      setMissing(null)
      setFilter('all')
      setQuery('')
      setExpanded(u.id)
      setFocusReq((r) => ({ id: u.id, n: (r?.n ?? 0) + 1 }))
    } else {
      setMissing(intent.unit)
    }
  }
  useEffect(() => {
    if (handled && nav.intent === handled) nav.consumeIntent()
  }, [handled, nav])

  // Expandir desde la grilla, el carril o un intent: scroll y foco en la fila.
  // Si el intent llegó desde el drawer, se espera a que termine de cerrarse:
  // al desmontarse, el drawer devuelve el foco a quien lo abrió.
  useEffect(() => {
    if (!focusReq) return
    let raf = 0
    let timer = 0
    let waited = false
    const start = performance.now()
    const focusRow = () => {
      const btn = document.getElementById(rowBtnId(focusReq.id))
      if (!btn) return
      btn.focus({ preventScroll: true })
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      btn.closest('tr')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    }
    const waitDrawer = () => {
      if (document.querySelector('[role="dialog"]') && performance.now() - start < 2000) {
        waited = true
        raf = window.requestAnimationFrame(waitDrawer)
      } else if (waited) {
        timer = window.setTimeout(focusRow, 50)
      } else {
        focusRow()
      }
    }
    waitDrawer()
    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(timer)
    }
  }, [focusReq])

  const openWoFrom = (woId: number) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setOpenWo(woId)
  }
  const closeWo = () => {
    setOpenWo(null)
    void qc.invalidateQueries({ queryKey: ['workorders'] })
    const el = opener.current
    opener.current = null
    if (el) {
      window.setTimeout(() => {
        if (el.isConnected && document.activeElement !== el) el.focus({ preventScroll: true })
      }, 0)
    }
  }

  const onSort = (key: CcSortKey) => setSort((s) => {
    if (s.key !== key) return { key, dir: SORT_FIRST_DIR[key] }
    if (s.dir === SORT_FIRST_DIR[key]) return { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
    return SEVERITY_ORDER
  })
  const toggle = (id: string) => setExpanded((cur) => (cur === id ? null : id))
  const toggleFilter = (f: CcFilter) => setFilter((cur) => (cur === f ? 'all' : f))
  const showAll = () => {
    setFilter('all')
    setQuery('')
  }

  // ---- Rama conservada: el feed no está disponible ----------------------------
  if (data && !data.available) {
    return (
      <div className="page page-wide fx-page cc">
        <PageHead title="Cold Chain" />
        <section className="fx-empty cc-setup" aria-labelledby={laneHeadId}>
          <span className="cc-setup-ico" aria-hidden="true">
            {/* Gota: no está en el set de íconos compartido. */}
            <svg className="fx-ico" viewBox="0 0 24 24" width="24" height="24" fill="none"
              stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3s6 6.3 6 11a6 6 0 0 1-12 0c0-4.7 6-11 6-11z" />
            </svg>
          </span>
          <h2 id={laneHeadId} className="fx-empty-title">No reefer feed connected.</h2>
          <p className="fx-empty-body">
            Connect a reefer telematics source in Settings to see setpoint, return air and alarms here.
          </p>
          {data.missing_scopes.length > 0 && (
            <div className="cc-setup-scopes">
              {data.missing_scopes.map((s) => <code key={s} className="ck-code">{s}</code>)}
            </div>
          )}
          <Btn onClick={() => { void bridge.refetchAll() }}>Check again</Btn>
        </section>
      </div>
    )
  }

  // ---- PageHead -------------------------------------------------------------------
  const chip = source === 'live' ? (
    <Pill tone="outline" title={FEED_TITLE} className="cc-source">
      <Led tone="ok" />LIVE · {sourceLabel(data?.source)}
    </Pill>
  ) : source === 'simulator' ? (
    <Pill tone="outline" title={FEED_TITLE} className="cc-source">
      <Led tone="info" />SIMULATOR
    </Pill>
  ) : source === 'simulated' ? (
    <Pill tone="neutral" title={FEED_TITLE} className="cc-source">DEMO DATA</Pill>
  ) : undefined

  // Subtítulo: frescura · reportando · fuera de rango.
  const majorityStale = units.length > 0 && stats.stale * 2 > units.length
  const sub = (
    <>
      <FreshText
        updatedAt={bridge.reefer.dataUpdatedAt}
        isError={bridge.reefer.isError}
        staleAfterMs={majorityStale ? 0 : 180_000}
      />
      {data && (
        <>
          <span className="fx-sep" aria-hidden="true" />
          <span><strong>{fmtInt(stats.fresh)}</strong> reporting</span>
          <span className="fx-sep" aria-hidden="true" />
          <span><strong>{fmtInt(stats.out)}</strong> out of range</span>
        </>
      )}
    </>
  )

  const actions = (
    <>
      <RefreshButton onRefresh={bridge.refetchAll} label={bridge.reefer.isError ? 'Try again' : 'Refresh'} />
      <Btn disabled={units.length === 0} onClick={() => exportColdChainCsv(units)}>
        Export CSV
      </Btn>
    </>
  )

  // ---- Avisos -------------------------------------------------------------------------
  const notes: ReactNode[] = []
  if (source === 'simulated') {
    notes.push(
      <div key="simulated" className="fx-note cc-note">
        <p>Demo data — connect a reefer feed to see your units. Work orders and remote control are off in demo.</p>
        {can('settings.manage') && (
          <button type="button" className="fx-link" onClick={() => nav.navigate('settings')}>
            Open Settings <Icon name="arrowRight" size={16} />
          </button>
        )}
      </div>,
    )
  }
  if (source === 'simulator') {
    notes.push(
      <div key="simulator" className="fx-note cc-note">
        <p>Simulator on — these units are simulated. With the rule on, their faults open real work orders.</p>
      </div>,
    )
  }
  if (data && data.missing_scopes.length > 0) {
    notes.push(
      <div key="scopes" className="fx-note fx-note--warn cc-note">
        <p>The feed is missing permissions: {data.missing_scopes.join(', ')}. Some readings may be empty.</p>
      </div>,
    )
  }
  if (data && bridge.reefer.isError) {
    notes.push(
      <div key="stale" className="fx-note fx-note--warn cc-note" role="status">
        <p>
          Showing the last good reading from {fmtAgo(Math.max(0, now - bridge.reefer.dataUpdatedAt))} — couldn’t refresh.
        </p>
      </div>,
    )
  }
  if (missing) {
    notes.push(
      <div key="missing" className="fx-note fx-note--warn cc-note" role="status">
        <p>{missing} isn’t reporting right now.</p>
        <button type="button" className="ck-iconbtn" aria-label="Dismiss" onClick={() => setMissing(null)}>
          <Icon name="x" size={18} />
        </button>
      </div>,
    )
  }

  // ---- Placa ----------------------------------------------------------------------------
  const plateState = data ? 'ready' : bridge.reefer.isError ? 'error' : 'loading'
  const rule = bridge.rule
  const ruleSub = (rule.status === 'on' ? `Auto WO on · severity ≥ ${rule.minSeverity}`
    : rule.status === 'off' ? 'Auto WO off' : 'Rule status unavailable')
    + (bridge.woList.truncated ? ' · latest 200' : '')
  const minFuel = stats.minFuel
  // Tono: 'warn' pinta el ícono en ámbar; nunca rojo (no son lecturas).
  type Tone = 'warn' | 'neutral'
  const gauges: {
    f: Exclude<CcFilter, 'all'>; label: string; icon: IconName; value: string; sub: string; tone: Tone
  }[] = [
    {
      f: 'stale',
      label: 'Reporting',
      icon: 'clock',
      value: `${fmtInt(stats.fresh)}/${fmtInt(stats.total)}`,
      sub: stats.stale > 0 ? `${fmtInt(stats.stale)} stale > 15 min` : 'All fresh',
      tone: stats.stale > 0 ? 'warn' : 'neutral',
    },
    {
      f: 'out',
      label: 'Out of range',
      icon: 'coldchain',
      value: fmtInt(stats.out),
      sub: stats.out === 0 && stats.drifting === 0 ? 'All within ±2°' : `${fmtInt(stats.drifting)} drifting 2–5°`,
      tone: stats.out > 0 ? 'warn' : 'neutral',
    },
    {
      f: 'faults',
      label: 'Open faults',
      icon: 'defects',
      value: fmtInt(stats.faults),
      sub: stats.faults > 0
        ? `${fmtInt(stats.immediate)} immediate · ${fmtInt(stats.check)} check · ${fmtInt(stats.okToRun)} OK to run`
        : '—',
      tone: stats.faults > 0 ? 'warn' : 'neutral',
    },
    {
      f: 'nowo',
      label: 'Faults with WO',
      icon: 'workorders',
      value: source === 'simulated' ? '—' : `${fmtInt(stats.linked)}/${fmtInt(stats.faults)}`,
      sub: ruleSub,
      tone: stats.pending > 0 ? 'warn' : 'neutral',
    },
    {
      f: 'fuel',
      label: 'Lowest fuel',
      icon: 'arrowDown',
      value: minFuel ? `${minFuel.pct}%` : '—',
      sub: minFuel ? `${minFuel.unit} · ${fmtInt(stats.lowFuel)} below 25%` : '—',
      tone: minFuel && minFuel.pct < 25 ? 'warn' : 'neutral',
    },
  ]

  // ---- Carril -----------------------------------------------------------------------
  const laneSub = source === 'simulated' ? 'Demo data: no work orders are created.'
    : rule.status === 'on'
      ? `A fault at or above severity ${rule.minSeverity} opens its own work order within one alert cycle (≤ 60 s). No duplicates while one is open for the same unit and fault.`
      : rule.status === 'off' ? 'Auto work orders are off. Faults are logged without a work order.'
        : 'Rule status unavailable.'
  const showLane = bridge.enabled && !(data == null && bridge.reefer.isError)

  // ---- Tabla ----------------------------------------------------------------------------
  let table: ReactNode
  if (!data && !bridge.reefer.isError) {
    table = <PanelState status="loading" what="reefers" rows={8} />
  } else if (!data) {
    table = <PanelState status="error" what="reefers" onRetry={() => { void bridge.refetchAll() }} />
  } else if (units.length === 0) {
    table = (
      <PanelState
        status="empty"
        what="reefers"
        empty={{
          title: data.live_empty && !data.demo
            ? 'Your reefer feed is connected, but no units have reported yet.'
            : 'No reefers reporting.',
        }}
      />
    )
  } else if (shown.length === 0) {
    table = (
      <PanelState
        status="empty"
        what="reefers"
        empty={{
          title: 'No reefers match this filter.',
          action: <Btn kind="quiet" size="sm" onClick={showAll}>Show all</Btn>,
        }}
      />
    )
  } else {
    table = (
      <ReeferTable
        units={shown}
        data={data}
        faultsOf={faultsOf}
        sort={sort}
        onSort={onSort}
        expanded={expanded}
        onToggle={toggle}
        now={now}
        canFleetEdit={can('fleet.edit')}
        bridge={bridge}
        onOpenWo={openWoFrom}
      />
    )
  }

  return (
    <div className="page page-wide fx-page cc">
      <PageHead title="Cold Chain" titleAside={chip} sub={sub} actions={actions} />

      {notes.length > 0 && <div className="cc-notes">{notes}</div>}

      <div className="cc-tilewrap">
        <div className="cc-tiles" role="group" aria-label="Cold chain gauges">
          {gauges.map((g) => (
            <FilterTile
              key={g.f}
              label={g.label}
              icon={g.icon}
              warn={g.tone === 'warn'}
              value={g.value}
              context={g.sub}
              state={plateState}
              pressed={filter === g.f}
              onClick={() => toggleFilter(g.f)}
              controls={TABLE_ID}
              ariaLabel={plateState === 'ready'
                ? `${g.label}: ${g.value}.${g.sub !== '—' ? ` ${g.sub}.` : ''} Filters the reefer table.`
                : `${g.label}. Filters the reefer table.`}
            />
          ))}
        </div>
      </div>

      {showLane && (
        <section className="cc-lane" aria-labelledby={laneHeadId}>
          <div className="fx-section-head cc-lane-head">
            <div className="fx-section-title">
              <h2 id={laneHeadId} className="fx-h2">Faults → work orders</h2>
              <RuleChip rule={rule} tone="plain" />
              {can('alerts.manage') && (
                <button type="button" className="fx-link-quiet" onClick={() => nav.navigate('settings')}>
                  Settings
                </button>
              )}
            </div>
            <button type="button" className="fx-link"
              onClick={() => nav.navigate('workorders', { kind: 'wo-filter', origin: 'reefer' })}>
              Work orders from reefer faults <Icon name="arrowRight" size={16} />
            </button>
          </div>
          <p className="cc-lane-sub">{laneSub}</p>
          <FaultTickets
            bridge={bridge}
            tone="plain"
            max={allFaults ? undefined : 6}
            showOperatorAction
            onOpenWo={openWoFrom}
            onShowUnit={(name) => {
              const u = units.find((x) => x.unit === name)
              if (u) focusUnit(u)
            }}
            overflow={() => (
              <Btn kind="quiet" size="sm" onClick={() => setAllFaults(true)}>
                Show all {fmtInt(bridge.faults.length)} faults
              </Btn>
            )}
          />
        </section>
      )}

      {data && units.length > 0 && (
        <div className="ck-toolbar cc-toolbar">
          <Segmented<CcFilter>
            label="Reefer filter"
            selectBelow={560}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All', count: stats.total },
              { value: 'out', label: 'Out of range', count: stats.counts.out },
              { value: 'faults', label: 'Faults', count: stats.counts.faults },
              { value: 'nowo', label: 'Without WO', count: stats.counts.nowo },
              { value: 'stale', label: 'Stale', count: stats.counts.stale },
              { value: 'fuel', label: 'Low fuel', count: stats.counts.fuel },
            ]}
          />
          <SearchField label="Search reefers" placeholder="Search unit or company" value={query} onChange={setQuery} />
          <p className="fx-count cc-count" aria-live="polite">
            <b>{fmtInt(shown.length)}</b> of {fmtInt(units.length)}
          </p>
        </div>
      )}

      <div className="ck-panel cc-table-panel">{table}</div>

      {data && units.length > 0 && (
        <SparkGrid units={sortUnits(units, SEVERITY_ORDER, now)} now={now} onOpen={focusUnit} />
      )}

      <WoDrawer woId={openWo} mechanics={bridge.woList.data?.mechanics ?? []} onClose={closeWo} />
    </div>
  )
}
