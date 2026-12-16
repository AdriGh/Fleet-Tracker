import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  fetchEvidenceCounts, listDefects, listDefectStats, listFleet,
  listOpenDefects,
  type Defect, type FleetUnit,
} from '../api'
import {
  countable, displayDetail, defectText, groupIds, isAppDefect, isDemoDefect, normUnit,
} from '../appDefects'
import { usePerms } from '../perms'
import { useNav } from '../cockpit/nav'
import { Pill } from '../components/cockpit'
import { DefectChangeDialog } from '../components/defects/DefectChangeDialog'
import { SourceChip } from '../components/defects/AppDefectMeta'
import type { DefectChange } from '../components/defects/defectChange'
import { useRecentCloses } from '../components/defects/defectCache'
import { useAppDefectRows } from '../components/defects/useAppDefectRows'
import { AppGroupList } from './defects/AppGroupList'
import { AppDefectsNotice } from './defects/AppDefectsNotice'
import { ClosedAppDefects } from './defects/ClosedAppDefects'
import '../styles/defects-app.css'
import EvidenceGallery from '../components/EvidenceGallery'
import Skeleton from '../components/Skeleton'
import UnitDrawer from '../components/UnitDrawer'
import StatCard from '../components/StatCard'
import { StatCluster } from '../components/ds'
import RankBars from '../components/RankBars'
import StatusDonut from '../components/StatusDonut'
import DefectsTrendChart from '../components/DefectsTrendChart'
import UnitMap from '../components/UnitMap'
import UnitReport from '../components/UnitReport'
import SummaryReport from '../components/SummaryReport'
import Modal from '../components/Modal'
import { type Kind } from '../truckZones'
import { analyzeUnit, items, categoryOf, bodyOf } from '../defectGroups'
import { useTerminals } from '../terminal'
import { Button, Tabs } from '../components/ds'

// Color de chip por categoría de defecto (las comunes; el resto, neutro).
const CAT_TONE: Record<string, string> = {
  Brakes: 'danger', Tires: 'warn', Wheels: 'warn', Lights: 'info',
  Electrical: 'info', Doors: 'purple', Engine: 'danger',
  Coupling: 'purple', Suspension: 'warn',
}
function catTone(cat: string): string {
  return CAT_TONE[cat] ?? 'muted'
}

const STATUSES = ['Unsafe', 'Resolved', 'Safe']

// Origen de los defectos (filtro): la app de Rigsmith, o el ELD y los CSV.
type SourceFilter = '' | 'app' | 'eld'
function matchesSource(d: Defect, source: SourceFilter): boolean {
  if (!source) return true
  return source === 'app' ? d.source === 'walkaround' : d.source !== 'walkaround'
}

// --- helpers ---------------------------------------------------------------
function dayKey(l: string): number {
  const [mo, da] = l.split('.').map(Number)
  return (mo || 0) * 100 + (da || 0)
}
function topCounts(
  defs: Defect[],
  key: (d: Defect) => string,
  limit = 6,
): { label: string; value: number }[] {
  const m = new Map<string, number>()
  for (const d of defs) {
    const k = key(d)
    if (!k) continue
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
}
function statusTone(s: string) {
  return s === 'Safe' ? 'safe' : s === 'Resolved' ? 'resolved' : 'unsafe'
}
// Título de la lista que no es de la app, según de dónde vienen las filas.
function othersTitle(rows: Defect[]): string {
  const csv = rows.some((d) => d.source === 'csv')
  const eld = rows.some((d) => d.source !== 'csv')
  return csv && eld ? 'From the ELD and CSV imports' : csv ? 'From CSV imports' : 'From the ELD'
}
function statusSummary(st: Record<string, number>): string {
  if (st.Open) return `Open ${st.Open}`
  return ['Unsafe', 'Resolved', 'Safe']
    .filter((s) => st[s])
    .map((s) => `${s} ${st[s]}`)
    .join(' / ')
}

// Consolidación por unidad. La unidad se agrupa normalizada (sin espacios ni
// mayúsculas): el ELD y la app pueden escribir distinto la misma unidad. La
// fila se identifica por esa clave (estado abierto, keys, foco) y se llama
// como en Fleet; si Fleet no la tiene, como la escribe el ELD o, si no, la app.
interface UnitRow {
  /** normUnit del nombre: la identidad de la fila. */
  key: string
  unit: string
  kind: string
  company: string
  drivers: string[]
  status: Record<string, number>
  defects: string[]
  count: number
  records: Defect[]
  /** Grupos de la app abiertos (se cierran desde el panel). */
  app: Defect[]
  /** Todas sus filas son sintéticas del ELD de demo. */
  demoOnly: boolean
}
function consolidate(defs: Defect[], fleet: Map<string, FleetUnit>): UnitRow[] {
  const m = new Map<string, {
    unit: string; kind: string; company: string; fromApp: boolean
    drivers: Set<string>; status: Record<string, number>; items: Set<string>
    records: Defect[]
  }>()
  for (const d of defs) {
    const k = normUnit(d.unit) || '—'
    const app = d.source === 'walkaround'
    let e = m.get(k)
    if (!e) {
      e = { unit: d.unit || '—', kind: d.unit_kind, company: d.company, fromApp: app,
        drivers: new Set(), status: {}, items: new Set(), records: [] }
      m.set(k, e)
    } else if (e.fromApp && !app && d.unit) {
      // Sin nombre de Fleet, manda la grafía del ELD o del CSV.
      e.unit = d.unit
      e.fromApp = false
    }
    if (d.driver) e.drivers.add(d.driver)
    if (!e.company && d.company) e.company = d.company
    e.status[d.status] = (e.status[d.status] ?? 0) + 1
    for (const it of items(d.detail)) e.items.add(it)
    e.records.push(d)
  }
  return [...m.entries()].map(([key, e]) => {
    const f = fleet.get(key)
    return {
      key, unit: f?.unit || e.unit, kind: e.kind || f?.kind || '',
      // Los de la app llegan sin empresa: la de Fleet.
      company: e.company || f?.company || '',
      drivers: [...e.drivers], status: e.status,
      defects: [...e.items], count: e.items.size, records: e.records,
      app: e.records.filter(isAppDefect),
      demoOnly: e.records.every(isDemoDefect),
    }
  })
}

type SortKey = 'count' | 'unit' | 'company'

// --- export ---------------------------------------------------------------
type Cell = string | number
async function copyMatrix(m: Cell[][]) {
  const tsv = m
    .map((r) => r.map((c) => String(c).replace(/[\t\n]/g, ' ')).join('\t'))
    .join('\n')
  await navigator.clipboard.writeText(tsv)
}
function downloadCSV(m: Cell[][], name = 'defects.csv') {
  const csv = m
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const url = URL.createObjectURL(
    new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

// Panel ancho que se despliega al hacer clic en una unidad: defectos agrupados
// (con su frecuencia) a la izquierda y un diagrama del camión por zonas a la
// derecha (rojo = con defectos, verde = sin defectos). Arriba, los grupos de
// la app, con "Close…" y "Close all for this unit"; después, los del ELD o el
// CSV. Abajo, a lo ancho, la evidencia fotográfica (v2.14) de la unidad.
function UnitPanel(
  { row, dbRecords, evCounts, byId, onDownload, canEdit, onChange }: {
    row: UnitRow
    /** Registros de la tabla `defect` de esta unidad (los de la app y los de
     *  los DVIR importados): los únicos con id real, del que cuelga la
     *  evidencia fotográfica. */
    dbRecords: Defect[]
    evCounts: Record<number, number>
    /** Los reportes crudos de la app por id ("Also reported" y la historia). */
    byId: Map<number, Defect>
    onDownload: () => void
    canEdit: boolean
    onChange: (c: DefectChange) => void
  },
) {
  const kind: Kind = row.kind === 'trailer' ? 'trailer' : 'truck'
  // Las zonas del diagrama: todo lo que lista el panel. La lista de abajo:
  // lo que no es de la app (el ELD o el CSV; los sintéticos, con "Demo").
  const { zones } = useMemo(
    () => analyzeUnit(row.records, kind), [row.records, kind])
  const others = useMemo(
    () => row.records.filter((d) => !isAppDefect(d)), [row.records])
  const { groups } = useMemo(
    () => analyzeUnit(others.filter((d) => !isDemoDefect(d)), kind), [others, kind])
  const { groups: demoGroups } = useMemo(
    () => analyzeUnit(others.filter(isDemoDefect), kind), [others, kind])
  const appReports = row.app.reduce((s, d) => s + (d.reports ?? 1), 0)
  const totalRep = groups.reduce((s, g) => s + g.count, 0)
    + demoGroups.reduce((s, g) => s + g.count, 0) + appReports
  const distinct = groups.length + demoGroups.length + row.app.length

  // Registros con galería: los más recientes siempre (para poder subir la
  // primera foto) + cualquier viejo que YA tenga fotos. Cap para que un
  // historial largo no convierta el panel en una sábana.
  const evShown = useMemo(() => {
    const sorted = [...dbRecords].sort((a, b) =>
      b.block_date.localeCompare(a.block_date) || (b.id! - a.id!))
    return sorted
      .filter((d, i) => i < 3 || (evCounts[d.id!] ?? 0) > 0)
      .slice(0, 8)
  }, [dbRecords, evCounts])
  const evTotal = dbRecords.reduce(
    (s, d) => s + (evCounts[d.id!] ?? 0), 0)

  // dfa-panel-host: mide el ancho del panel (no el de la ventana) para
  // apilar la lista y el diagrama cuando no entran lado a lado.
  return (
    <div className="dfa-panel-host">
    <div className="unit-panel">
      <div className="unit-panel-defects">
        <div className="up-head">
          <h3>Reported defects</h3>
          <span className="sub">
            {distinct} distinct · {totalRep} reports
          </span>
          <span className="head-spacer" />
          <button className="btn btn-ghost up-pdf" onClick={onDownload}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="M7 10l5 5 5-5" /><path d="M12 15V3" />
            </svg>
            Download PDF
          </button>
        </div>
        <AppGroupList unit={row.unit} groups={row.app} byId={byId} canEdit={canEdit}
          onChange={onChange} />
        {groups.length === 0 && demoGroups.length === 0 ? (
          row.app.length === 0 && (
            <div className="empty mini">
              <p>No real defects (only unchanged re-inspections).</p>
            </div>
          )
        ) : (
          <>
            {row.app.length > 0 && (
              <h4 className="dfa-block-title dfa-others-title">
                {othersTitle(others)}
              </h4>
            )}
            <ul className="defect-groups">
              {[...groups.map((g) => ({ g, demo: false })),
                ...demoGroups.map((g) => ({ g, demo: true }))].map(({ g, demo }, i) => (
                <li key={i} className="defect-group">
                  <span
                    className={`dg-dot zone-${g.zone ?? 'other'}`}
                    title={g.zone ? undefined : 'No zone assigned'}
                  />
                  <span className="dg-text">
                    <span className={`cat-chip t-${catTone(g.category)}`}>
                      {g.category}
                    </span>
                    {g.body && <span className="dg-body">{g.body}</span>}
                    {demo && (
                      <Pill tone="outline" size="sm"
                        title="Sample data from the demo ELD. Not counted.">
                        Demo
                      </Pill>
                    )}
                  </span>
                  <span className={`dg-count${g.count > 1 ? ' rep' : ''}`}>
                    ×{g.count}
                  </span>
                </li>
              ))}
            </ul>
            {demoGroups.length > 0 && (
              <p className="dfa-demo-note">
                Demo: sample data from the demo ELD. It isn’t counted in the totals.
              </p>
            )}
          </>
        )}
      </div>

      <div className="unit-panel-truck">
        <UnitMap unit={row.unit} hints={{ kind }} zones={zones} />
        <span className="truck-kind-tag">
          {kind === 'trailer' ? 'Trailer' : 'Truck'} · {row.unit}
        </span>
      </div>

      {/* Evidencia fotográfica (v2.14): cuelga de los registros de la tabla
          `defect` (los de la app y los de los DVIR importados), los únicos
          con id real. Las filas live del ELD no pasan por la DB, por eso el
          estado vacío lo explica. */}
      <div className="unit-panel-evidence">
        <div className="up-head">
          <h3>Photo evidence</h3>
          <span className="sub">
            {evTotal === 1 ? '1 photo' : `${evTotal} photos`}
          </span>
        </div>
        {evShown.length === 0 ? (
          <p className="ev-hint">
            Photos attach to defects reported in the Rigsmith app and to
            imported DVIR reports. This unit has none of those yet.
          </p>
        ) : (
          <div className="ev-defect-list">
            {evShown.map((d) => (
              <div className="ev-defect" key={d.id}>
                <div className="ev-defect-meta">
                  <span className={`status-pill ${statusTone(d.status)}`}>
                    {d.status}
                  </span>
                  <span className="ev-defect-date mono">{d.block_date}</span>
                  <span className="ev-defect-detail" title={d.detail}>
                    {(d.source === 'walkaround' ? defectText(displayDetail(d.detail)) : d.detail)
                      || d.dvir_type || 'DVIR defect'}
                  </span>
                </div>
                <EvidenceGallery parent="defect" parentId={d.id!} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
    </div>
  )
}

const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
]

export default function DefectsPage() {
  const { terminalOf, labelOf, present } = useTerminals()
  // "View defects" del final de New DVIR llega con la unidad (intent); la
  // tarjeta del Dashboard, con los abiertos: 90 días y estado Open (la
  // tarjeta cuenta los abiertos de cualquier edad).
  const { intent, consumeIntent } = useNav()
  const fromCard = intent?.kind === 'defects-open'
  const [rangeDays, setRangeDays] = useState(() => (fromCard ? 90 : 7))
  const [company, setCompany] = useState('')
  const [status, setStatus] = useState(() => (fromCard ? 'Unsafe' : ''))
  const [unit, setUnit] = useState(() => (intent?.kind === 'defects-unit' ? intent.unit : ''))
  useEffect(() => {
    if (intent?.kind === 'defects-unit' || intent?.kind === 'defects-open') consumeIntent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [terminal, setTerminal] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('count')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState(false)
  const [reportRows, setReportRows] = useState<UnitRow[] | null>(null)
  const [listRows, setListRows] = useState<UnitRow[] | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [source, setSource] = useState<SourceFilter>('')
  // Cerrar y reabrir los defectos de la app: solo con maint.edit (admin,
  // dispatcher, safety y mechanic). Sin el permiso no se ven los botones.
  const { can } = usePerms()
  const canEdit = can('maint.edit')
  const [change, setChange] = useState<{ c: DefectChange; unitKey: string } | null>(null)

  // Dashboard (por rango): mantiene los datos previos al cambiar el rango
  // (sin parpadeo) mientras llega la nueva ventana.
  const statsQuery = useQuery({
    queryKey: ['defect-stats', rangeDays],
    queryFn: () => listDefectStats(rangeDays),
    placeholderData: keepPreviousData,
  })
  // Backlog abierto (tabla): independiente del rango.
  const openQuery = useQuery({
    queryKey: ['open-defects'],
    queryFn: () => listOpenDefects(),
  })

  // Evidencia fotográfica (v2.14): las fotos cuelgan del id real de la tabla
  // `defect` (la app y los DVIR importados); las filas live del ELD no lo tienen. UNA
  // llamada trae los registros DB y UNA más los conteos bulk para los chips
  // — nada de N+1 por fila visible.
  const dbDefsQuery = useQuery({
    queryKey: ['db-defects'], queryFn: () => listDefects({}),
  })
  const dbByUnit = useMemo(() => {
    const m = new Map<string, Defect[]>()
    for (const d of dbDefsQuery.data ?? []) {
      if (d.id == null) continue
      const k = normUnit(d.unit)
      const arr = m.get(k)
      if (arr) arr.push(d)
      else m.set(k, [d])
    }
    return m
  }, [dbDefsQuery.data])
  const dbIds = useMemo(
    () => (dbDefsQuery.data ?? [])
      .map((d) => d.id)
      .filter((x): x is number => x != null),
    [dbDefsQuery.data])
  const evCountsQuery = useQuery({
    queryKey: ['evidence-counts', 'defect', dbIds.join(',')],
    queryFn: () => fetchEvidenceCounts('defect', dbIds),
    enabled: dbIds.length > 0,
  })
  const evCounts = useMemo(
    () => evCountsQuery.data ?? {}, [evCountsQuery.data])

  // Los reportes sueltos de la app: "Also reported", la historia de cada
  // grupo y, cada minuto, si un chofer reportó algo nuevo (recarga la tabla).
  const { byId: reportsById } = useAppDefectRows({ withClosed: true })
  // Los cierres de esta sesión: se pueden reabrir aunque el rango no los traiga.
  const recentCloses = useRecentCloses()

  // Drawer de detalle de unidad. La ficha completa (VIN, PM, etc.) sale del
  // inventario de flota; se carga al abrir el primer drawer (caché compartida).
  const [drawerUnit, setDrawerUnit] = useState<FleetUnit | null>(null)
  const fleetQuery = useQuery({ queryKey: ['fleet'], queryFn: listFleet })
  // Las unidades de Fleet por nombre normalizado: dan el nombre que se muestra
  // (el ELD y la app pueden escribirlo distinto) y la empresa.
  const fleetByKey = useMemo(() => {
    const m = new Map<string, FleetUnit>()
    for (const u of fleetQuery.data ?? []) {
      const k = normUnit(u.unit)
      if (k && !m.has(k)) m.set(k, u)
    }
    return m
  }, [fleetQuery.data])
  const nameOf = useCallback(
    (u: string) => fleetByKey.get(normUnit(u))?.unit || u, [fleetByKey])
  function openUnit(r: UnitRow) {
    const found = fleetByKey.get(r.key)
    setDrawerUnit(found ?? {
      id: r.unit, unit: r.unit, kind: r.kind,
      unit_type: r.kind === 'trailer' ? 'trailer' : 'truck',
      asset_type: r.kind === 'trailer' ? 'trailer' : 'vehicle',
      company: r.company, make: '', model: '', year: '', vin: '', plate: '',
      open_defects: r.count, last_dvir: null, archived: false,
      archive_reason: null,
    })
  }

  const stats = useMemo(() => statsQuery.data ?? [], [statsQuery.data])
  const openDefs = openQuery.data ?? []
  const err = statsQuery.error ?? openQuery.error
  const error = err ? (err instanceof Error ? err.message : 'Error') : null
  const dashLoading = statsQuery.isPending           // primera carga, sin datos
  const boardLoading = openQuery.isPending
  const fetching = statsQuery.isFetching || openQuery.isFetching

  function refresh() {
    statsQuery.refetch()
    openQuery.refetch()
  }

  // KPIs y gráficos: los del ELD y los de la app (agrupados); las filas
  // sintéticas del ELD de demo no cuentan.
  // El filtro Unit compara sin espacios ni mayúsculas: '421' encuentra '4 21'.
  const unitQuery = normUnit(unit)
  const passes = useCallback((d: Defect) =>
    countable(d) &&
    matchesSource(d, source) &&
    (!company || d.company === company) &&
    (!status || d.status === status) &&
    (!unitQuery || normUnit(d.unit).includes(unitQuery)),
  [company, status, unitQuery, source])
  const filtered = useMemo(() => stats.filter(passes), [stats, passes])

  // Cerrados de la app en el rango (filas Resolved de defect-stats): desde
  // ahí se reabren.
  const closedApp = useMemo(
    () => filtered.filter((d) => d.source === 'walkaround' && d.status === 'Resolved'),
    [filtered])
  // Y los cerrados en esta sesión que el rango no trae (reportados antes),
  // salvo los que ya volvieron a estar abiertos.
  const closedEarlier = useMemo(() => {
    const inStats = new Set(stats.filter(isAppDefect).flatMap(groupIds))
    const openNow = new Set((openQuery.data ?? []).filter(isAppDefect).flatMap(groupIds))
    return recentCloses.filter((d) => {
      const ids = groupIds(d)
      return passes(d) && !ids.some((i) => inStats.has(i) || openNow.has(i))
    })
  }, [recentCloses, stats, openQuery.data, passes])
  // Aviso V5: los grupos de la app abiertos, en todo el taller.
  const appOpenCount = useMemo(
    () => (openQuery.data ?? []).filter((d) => isAppDefect(d) && countable(d)).length,
    [openQuery.data])

  const issues = useMemo(
    () => filtered.filter((d) => d.status !== 'Safe'), [filtered])

  // Top units y "Most affected unit": una barra por unidad, aunque el ELD y la
  // app la escriban distinto, con el nombre de Fleet (o el primero que llegue).
  const topUnits = useMemo(() => {
    const names = new Map<string, string>()
    for (const d of issues) {
      const k = normUnit(d.unit)
      if (k && !names.has(k)) names.set(k, nameOf(d.unit))
    }
    return topCounts(issues, (d) => normUnit(d.unit))
      .map((x) => ({ ...x, label: names.get(x.label) ?? x.label }))
  }, [issues, nameOf])

  const kpis = useMemo(() => {
    const unsafe = filtered.filter((d) => d.status === 'Unsafe').length
    const resolved = filtered.filter((d) => d.status === 'Resolved').length
    const denom = unsafe + resolved
    const top = topUnits[0]
    return {
      total: filtered.length,
      unsafe,
      resolved,
      pct: denom ? Math.round((resolved / denom) * 100) : null,
      topUnit: top,
    }
  }, [filtered, topUnits])

  const byDay = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of issues) m.set(d.date_label, (m.get(d.date_label) ?? 0) + 1)
    return [...m.entries()]
      .sort((a, b) => dayKey(a[0]) - dayKey(b[0]))
      .map(([label, count]) => ({ label, count }))
  }, [issues])

  const byCategory = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of issues)
      for (const it of items(d.detail)) {
        const c = categoryOf(it)
        if (c === 'Other') continue
        m.set(c, (m.get(c) ?? 0) + 1)
      }
    return [...m.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 7)
  }, [issues])

  const statusSegments = useMemo(() => [
    { label: 'Unsafe', value: filtered.filter((d) => d.status === 'Unsafe').length, tone: 'danger' as const },
    { label: 'Resolved', value: filtered.filter((d) => d.status === 'Resolved').length, tone: 'info' as const },
  ], [filtered])

  // La API de defectos no trae conductor → en su lugar, camión vs trailer.
  const byKind = useMemo(() => {
    const trailers = issues.filter((d) => d.unit_kind === 'trailer').length
    const trucks = issues.length - trailers
    return [
      { label: 'Trailers', value: trailers },
      { label: 'Trucks', value: trucks },
    ].filter((x) => x.value > 0)
  }, [issues])

  // Tabla "Summary by unit": backlog de defectos ABIERTOS en vivo (ELD +
  // CSV de empresas fuera del org). Independiente del rango del dashboard.
  const board = openDefs
  // La terminal se resuelve con el nombre de Fleet: la asignación es por nombre.
  const boardTerminals = useMemo(
    () => present(board.filter((d) => !company || d.company === company)
      .map((d) => ({ unit: nameOf(d.unit), company: d.company }))),
    [board, company, present, nameOf])
  const boardFiltered = useMemo(() => board.filter((d) =>
    matchesSource(d, source) &&
    (!company || d.company === company) &&
    (!terminal || terminalOf(nameOf(d.unit), d.company) === terminal) &&
    (!unitQuery || normUnit(d.unit).includes(unitQuery))),
  [board, company, terminal, unitQuery, terminalOf, source, nameOf])
  const unitRows = useMemo(
    () => consolidate(boardFiltered, fleetByKey), [boardFiltered, fleetByKey])

  const sortedRows = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1
    return [...unitRows].sort((a, b) => {
      if (sortKey === 'count') return (a.count - b.count) * dir || a.unit.localeCompare(b.unit)
      const av = sortKey === 'unit' ? a.unit : a.company
      const bv = sortKey === 'unit' ? b.unit : b.company
      return av.localeCompare(bv) * dir
    })
  }, [unitRows, sortKey, sortDir])

  const tableMatrix = useMemo((): Cell[][] => {
    const header = ['Unit', 'Type', 'Company', 'Status', 'Defects', 'Detail']
    const rows = sortedRows.map((r) => [
      r.unit, r.kind === 'trailer' ? 'trailer' : 'truck', r.company,
      statusSummary(r.status), r.count, r.defects.join(' | '),
    ])
    return [header, ...rows]
  }, [sortedRows])

  function setSort(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(key); setSortDir(key === 'count' ? 'desc' : 'asc') }
  }
  function arrow(key: SortKey) {
    if (key !== sortKey) return ''
    return sortDir === 'asc' ? ' ▲' : ' ▼'
  }
  function toggle(unitKey: string) {
    setExpanded((prev) => {
      const n = new Set(prev)
      if (n.has(unitKey)) n.delete(unitKey)
      else n.add(unitKey)
      return n
    })
  }
  async function handleCopy() {
    await copyMatrix(tableMatrix)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  function clearFilters() {
    setCompany(''); setStatus(''); setUnit(''); setTerminal(''); setSource('')
  }
  const hasFilter = company || status || unit || terminal || source

  // "Show them" del aviso: la tabla solo con los de la app (sin los demás
  // filtros, que podían dejarla vacía) y, si son pocas unidades, abiertas
  // (ahí está "Close all for this unit").
  const showAppDefects = useCallback(() => {
    setSource('app')
    setUnit(''); setStatus(''); setTerminal(''); setCompany('')
    const keys = [...new Set((openQuery.data ?? [])
      .filter((d) => isAppDefect(d) && countable(d)).map((d) => normUnit(d.unit) || '—'))]
    if (keys.length <= 5) setExpanded((prev) => new Set([...prev, ...keys]))
    requestAnimationFrame(() => {
      const h = document.getElementById('dfa-summary-title')
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      h?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
      h?.focus({ preventScroll: true })
    })
  }, [openQuery.data])

  return (
    <div className="page page-wide">
      {fetching && <div className="loadbar" aria-hidden="true" />}
      <div className="page-head">
        <div>
          <h1 id="dfa-page-title" tabIndex={-1}>Defects</h1>
          <p className="page-sub">
            Defects reported in DVIRs, from the Rigsmith app and your ELD:
            incidents, trend and types over the selected range.
          </p>
        </div>
        <div className="head-actions">
          <Button variant="ghost" onClick={refresh} loading={fetching}
            disabled={fetching} title="Refresh from the ELD"
            icon={
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16" />
              </svg>
            }>
            {fetching ? 'Refreshing…' : 'Refresh'}
          </Button>
          <Button variant="ghost" onClick={handleCopy}>
            {copied ? 'Copied ✓' : 'Copy'}
          </Button>
          <Button variant="primary" onClick={() => downloadCSV(tableMatrix)}>
            Export CSV
          </Button>
        </div>
      </div>

      {error && <div className="banner error"><span>{error}</span></div>}

      <AppDefectsNotice count={appOpenCount} canEdit={canEdit} onShow={showAppDefects}
        onDismissed={() => document.getElementById('dfa-page-title')?.focus()} />

      {/* Rango + filtros */}
      <div className="card">
        <div className="card-body filters-row">
          <Tabs
            aria-label="Date range"
            tabs={RANGES.map((r) => ({ id: String(r.days), label: r.label }))}
            value={String(rangeDays)}
            onChange={(id) => setRangeDays(Number(id))}
          />
          <span className="head-spacer" />
          <select aria-label="Source" value={source}
            onChange={(e) => setSource(e.target.value as SourceFilter)}>
            <option value="">All sources</option>
            <option value="app">Rigsmith app</option>
            <option value="eld">ELD and imports</option>
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Unsafe">Open</option>
            <option value="Resolved">Resolved</option>
          </select>
          <input className="cell-input" placeholder="Unit…" aria-label="Unit"
            value={unit} onChange={(e) => setUnit(e.target.value)} />
          {hasFilter && (
            <Button variant="ghost" onClick={clearFilters}>Clear</Button>
          )}
        </div>
      </div>

      {/* KPIs */}
      {dashLoading ? (
        <StatCluster className="kpi-row">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="skel-kpi" h={86} />
          ))}
        </StatCluster>
      ) : (
        <StatCluster className="kpi-row">
          <StatCard label="Records" value={kpis.total} tone="accent"
            sub={hasFilter ? 'filtered' : 'total'} />
          <StatCard label="Unsafe (open)" value={kpis.unsafe} tone="danger" />
          <StatCard label="Resolved" value={kpis.resolved} tone="info" />
          <StatCard label="% resolved"
            value={kpis.pct === null ? '—' : `${kpis.pct}%`} tone="warn"
            sub="of incidents"
            progress={kpis.pct === null ? undefined : kpis.pct / 100} />
          <StatCard label="Most affected unit"
            value={kpis.topUnit?.label ?? '—'} tone="default"
            sub={kpis.topUnit ? `${kpis.topUnit.value} incidents` : ''} />
        </StatCluster>
      )}

      {/* Gráficos */}
      {dashLoading ? (
        <div className="defects-stack">
          <Skeleton className="skel-chart" h={150} />
          <Skeleton className="skel-chart" h={220} />
          <div className="defects-grid-3">
            <Skeleton className="skel-chart" h={200} />
            <Skeleton className="skel-chart" h={200} />
            <Skeleton className="skel-chart" h={200} />
          </div>
        </div>
      ) : (
      <div className="defects-stack">
        <section className="card">
          <div className="card-head"><h2>By status</h2></div>
          <div className="card-body">
            <StatusDonut segments={statusSegments} centerValue={kpis.total}
              centerLabel="records" />
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Daily trend</h2></div>
          <div className="card-body">
            <DefectsTrendChart days={byDay} />
          </div>
        </section>

        <div className="defects-grid-3">
          <section className="card">
            <div className="card-head"><h2>By defect type</h2></div>
            <div className="card-body">
              <RankBars items={byCategory} tone="mix"
                emptyText="No classified types (excludes 'Other')." />
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Top units</h2>
              <span className="sub">click to filter</span>
            </div>
            <div className="card-body">
              <RankBars items={topUnits} tone="danger" onClick={setUnit}
                emptyText="No incidents." />
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>By unit type</h2>
            </div>
            <div className="card-body">
              <RankBars items={byKind} tone="accent"
                emptyText="No incidents." />
            </div>
          </section>
        </div>
      </div>
      )}

      {/* Resumen por unidad */}
      <section className="card">
        <div className="card-head">
          <h2 id="dfa-summary-title" tabIndex={-1}>Summary by unit</h2>
          <span className="sub">{sortedRows.length} units</span>
          <span className="head-spacer" />
          {boardTerminals.length > 1 && (
            <Tabs
              tabs={[{ id: '', label: 'All terminals' },
                ...boardTerminals.map((t) => ({ id: t, label: labelOf(t) }))]}
              value={terminal}
              onChange={setTerminal}
            />
          )}
          <button className="btn btn-ghost export-btn"
            disabled={sortedRows.length === 0}
            onClick={() => setListRows(sortedRows)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
            </svg>
            Export list
          </button>
          <button className="btn btn-ghost export-btn"
            disabled={sortedRows.length === 0}
            onClick={() => { setPicked(new Set()); setExportOpen(true) }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="M7 10l5 5 5-5" /><path d="M12 15V3" />
            </svg>
            Export report
          </button>
        </div>
        <div className="card-body">
          {boardLoading ? (
            <div className="skel-rows">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} h={34} />
              ))}
            </div>
          ) : sortedRows.length === 0 ? (
            <div className="empty mini"><p>No defects for these filters.</p></div>
          ) : (
            <div className="table-wrap">
              <table className="defects-table">
                <thead>
                  <tr>
                    <th className="sortable" onClick={() => setSort('unit')}>
                      Unit{arrow('unit')}
                    </th>
                    <th className="sortable" onClick={() => setSort('company')}>
                      Company{arrow('company')}
                    </th>
                    <th>Status</th>
                    <th className="num sortable" onClick={() => setSort('count')}>
                      Defects{arrow('count')}
                    </th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((r) => {
                    const open = expanded.has(r.key)
                    const shown = r.defects.slice(0, 3)
                    const unitKey = r.key
                    const unitDbDefs = dbByUnit.get(unitKey) ?? []
                    const evCount = unitDbDefs.reduce(
                      (s, d) => s + (evCounts[d.id!] ?? 0), 0)
                    const panelId = `dfa-panel-${unitKey || 'none'}`
                    return (
                      <Fragment key={r.key}>
                        <tr
                          className={`unit-row${open ? ' open' : ''}`}
                          onClick={() => toggle(r.key)}
                        >
                          <td>
                            <span className="unit-cell">
                              {/* El clic en la fila sigue abriendo; el botón
                                  lo deja al teclado y al lector de pantalla. */}
                              <button type="button" className="dfa-expand"
                                aria-expanded={open} aria-controls={open ? panelId : undefined}
                                aria-label={`Defects of ${r.unit}`}
                                data-dfa-unit={unitKey}
                                onClick={(e) => { e.stopPropagation(); toggle(r.key) }}>
                                <svg className="row-chevron" viewBox="0 0 24 24"
                                  fill="none" stroke="currentColor" strokeWidth="2.4"
                                  strokeLinecap="round" strokeLinejoin="round"
                                  aria-hidden="true">
                                  <path d="m9 18 6-6-6-6" />
                                </svg>
                              </button>
                              <span>
                                <button className="unit-link"
                                  title="View unit details"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    openUnit(r)
                                  }}>
                                  {r.unit}
                                </button>
                                <span className="unit-kind">
                                  {r.kind === 'trailer' ? 'trailer' : 'truck'}
                                </span>
                                {(r.app.length > 0 || r.demoOnly) && (
                                  <span className="dfa-unit-chips">
                                    {r.app.length > 0 && (
                                      <Pill tone="outline" size="sm"
                                        title={r.app.length === 1 ? '1 reported in a DVIR in the Rigsmith app'
                                          : `${r.app.length} reported in DVIRs in the Rigsmith app`}>
                                        <span aria-hidden="true">App {r.app.length}</span>
                                        <span className="sr-only">
                                          {r.app.length === 1
                                            ? '1 defect from the Rigsmith app'
                                            : `${r.app.length} defects from the Rigsmith app`}
                                        </span>
                                      </Pill>
                                    )}
                                    {r.demoOnly && r.records[0] && <SourceChip defect={r.records[0]} />}
                                  </span>
                                )}
                                {evCount > 0 && (
                                  <span className="ev-chip" title={
                                    `${evCount} photo${evCount > 1 ? 's' : ''}`
                                    + ' attached'}>
                                    <svg viewBox="0 0 24 24" fill="none"
                                      stroke="currentColor" strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round" width="11"
                                      height="11" aria-hidden="true">
                                      <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
                                      <circle cx="12" cy="13" r="3.2" />
                                    </svg>
                                    {evCount}
                                  </span>
                                )}
                              </span>
                            </span>
                          </td>
                          <td>{r.company}</td>
                          <td>
                            <span className="status-cell">
                              {r.status.Open ? (
                                <span className="status-pill open">
                                  Open <em>{r.status.Open}</em>
                                </span>
                              ) : (
                                STATUSES.map((s) => (r.status[s] ? (
                                  <span key={s}
                                    className={`status-pill ${statusTone(s)}`}>
                                    {s} <em>{r.status[s]}</em>
                                  </span>
                                ) : null))
                              )}
                            </span>
                          </td>
                          <td className="num strong">{r.count}</td>
                          <td className="defect-detail">
                            <ul className="defect-items">
                              {shown.map((it, k) => (
                                <li key={k}>
                                  <span className={`cat-chip t-${catTone(categoryOf(it))}`}>
                                    {categoryOf(it)}
                                  </span>
                                  <span className="cat-body">{bodyOf(it)}</span>
                                </li>
                              ))}
                            </ul>
                            {r.defects.length > 3 && (
                              <span className="more-hint">
                                +{r.defects.length - 3} more · click to view
                              </span>
                            )}
                          </td>
                        </tr>
                        {open && (
                          <tr className="unit-detail-row" id={panelId}>
                            <td colSpan={5}>
                              <UnitPanel row={r} dbRecords={unitDbDefs}
                                evCounts={evCounts} byId={reportsById}
                                onDownload={() => setReportRows([r])}
                                canEdit={canEdit}
                                onChange={(c) => setChange({ c, unitKey })} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <ClosedAppDefects rows={closedApp} earlier={closedEarlier}
        rangeLabel={RANGES.find((x) => x.days === rangeDays)?.label ?? `${rangeDays} days`}
        nameOf={nameOf} byId={reportsById}
        canEdit={canEdit}
        onChange={(c) => setChange({ c, unitKey: normUnit(c.unit) })} />

      {change && (
        <DefectChangeDialog change={change.c} onClose={() => setChange(null)}
          fallbackFocus={() =>
            document.querySelector<HTMLElement>(`[data-dfa-unit="${CSS.escape(change.unitKey)}"]`)
            ?? document.getElementById('dfa-closed-title')
            ?? document.getElementById('dfa-summary-title')} />
      )}

      {exportOpen && (
        <Modal title="Export defect reports (PDF)"
          width={560} onClose={() => setExportOpen(false)}>
          <ExportPicker
            rows={sortedRows}
            picked={picked}
            setPicked={setPicked}
            onExport={(rows) => {
              setExportOpen(false)
              setReportRows(rows)
            }}
          />
        </Modal>
      )}

      {reportRows && (
        <UnitReport rows={reportRows} onClose={() => setReportRows(null)} />
      )}

      {listRows && (
        <SummaryReport
          rows={listRows}
          scope={company === 'MCC' ? 'Company B'
            : company === 'CHASER' ? 'Company A' : 'All companies'}
          onClose={() => setListRows(null)}
        />
      )}

      <UnitDrawer unit={drawerUnit} onClose={() => setDrawerUnit(null)} />
    </div>
  )
}

function ExportPicker({ rows, picked, setPicked, onExport }: {
  rows: UnitRow[]
  picked: Set<string>
  setPicked: (s: Set<string>) => void
  onExport: (rows: UnitRow[]) => void
}) {
  const allOn = rows.length > 0 && rows.every((r) => picked.has(r.key))
  function toggle(key: string) {
    const n = new Set(picked)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    setPicked(n)
  }
  function toggleAll() {
    setPicked(allOn ? new Set() : new Set(rows.map((r) => r.key)))
  }
  const chosen = rows.filter((r) => picked.has(r.key))

  return (
    <div className="export-picker">
      <div className="ep-head">
        <label className="ep-all">
          <input type="checkbox" checked={allOn} onChange={toggleAll} />
          <span>{allOn ? 'Deselect all' : 'Select all'}</span>
        </label>
        <span className="ep-count">{chosen.length} selected</span>
      </div>
      <ul className="ep-list">
        {rows.map((r) => (
          <li key={r.key}>
            <label className="ep-item">
              <input type="checkbox" checked={picked.has(r.key)}
                onChange={() => toggle(r.key)} />
              <span className="ep-unit">{r.unit}</span>
              <span className="ep-kind">
                {r.kind === 'trailer' ? 'trailer' : 'truck'}
              </span>
              <span className="ep-co">{r.company}</span>
              <span className="ep-defs">{r.count} defects</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="ep-foot">
        <button className="btn btn-primary" disabled={chosen.length === 0}
          onClick={() => onExport(chosen)}>
          Download PDF ({chosen.length})
        </button>
      </div>
    </div>
  )
}
