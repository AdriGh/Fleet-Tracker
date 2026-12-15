// Cold Chain: modelo puro de la pantalla (§3.3). Filtros de la tabla, orden
// por severidad, conteos de la placa y del readout. Sin React.
import type { ReeferAlarm, ReeferResponse, ReeferUnit } from '../../api'
import type { FaultLink, FaultState } from '../../cockpit/bridge'
import { fmtTemp } from '../../cockpit/format'
import { WO_SKIP_CODES, devOf, isStale, maxSev, sevOf } from '../../cockpit/reefer'
import { tzAgoMs } from '../../cockpit/time'

export type CcFilter = 'all' | 'out' | 'faults' | 'nowo' | 'stale' | 'fuel'

/** Fallas que todavía no tienen WO (el readout y el filtro "Without WO"). */
export const NO_WO_STATES: ReadonlySet<FaultState> = new Set<FaultState>(['pending', 'below_min', 'rule_off', 'unknown'])

export const OUT_LIMIT_F = 5     // |return − setpoint| > 5 → fuera de rango (devTone danger)
export const DRIFT_LIMIT_F = 2   // > 2 y ≤ 5 → deriva (devTone warn)
export const LOW_FUEL_PCT = 25   // fuelTone warn (< 15 danger)

/**
 * Alarma del tracker (sin código, no_data o low_battery): no es una falla del
 * reefer. Se mira el código además del estado porque en demo todas las
 * fallas quedan en 'simulated'.
 */
export function isTrackerFault(f: FaultLink): boolean {
  return f.state === 'tracker' || !f.code || WO_SKIP_CODES.has(f.code)
}

export function isOut(u: ReeferUnit): boolean {
  const d = devOf(u)
  return d != null && Math.abs(d) > OUT_LIMIT_F
}

export function isDrifting(u: ReeferUnit): boolean {
  const d = devOf(u)
  return d != null && Math.abs(d) > DRIFT_LIMIT_F && Math.abs(d) <= OUT_LIMIT_F
}

export function isLowFuel(u: ReeferUnit): boolean {
  return u.fuel_pct != null && u.fuel_pct < LOW_FUEL_PCT
}

/** Fallas del carril agrupadas por unidad (ya vienen ordenadas por severidad). */
export function faultsByUnit(faults: FaultLink[]): Map<string, FaultLink[]> {
  const m = new Map<string, FaultLink[]>()
  for (const f of faults) {
    const list = m.get(f.unit.unit)
    if (list) list.push(f)
    else m.set(f.unit.unit, [f])
  }
  return m
}

export function matchesFilter(u: ReeferUnit, filter: CcFilter, own: FaultLink[], now: number): boolean {
  switch (filter) {
    case 'all': return true
    case 'out': return isOut(u)
    case 'faults': return own.some((f) => !isTrackerFault(f))
    case 'nowo': return own.some((f) => NO_WO_STATES.has(f.state))
    case 'stale': return isStale(u, now)
    case 'fuel': return isLowFuel(u)
  }
}

export function matchesSearch(u: ReeferUnit, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (u.unit || '').toLowerCase().includes(q) || (u.company || '').toLowerCase().includes(q)
}

// ---- Conteos ------------------------------------------------------------------

export interface CcStats {
  total: number
  stale: number
  fresh: number
  out: number
  drifting: number
  /** Fallas del reefer (sin tracker) y su desglose por severidad. */
  faults: number
  immediate: number
  check: number
  okToRun: number
  linked: number
  /** Fallas en pending, below_min, rule_off o unknown. */
  noWo: number
  pending: number
  lowFuel: number
  minFuel: { pct: number; unit: string } | null
  /** Unidades que muestra cada filtro (los números del Segmented). */
  counts: Record<CcFilter, number>
}

export function ccStats(units: ReeferUnit[], faults: FaultLink[], now: number): CcStats {
  const byUnit = faultsByUnit(faults)
  const reeferFaults = faults.filter((f) => !isTrackerFault(f))
  const counts: Record<CcFilter, number> = { all: units.length, out: 0, faults: 0, nowo: 0, stale: 0, fuel: 0 }
  let minFuel: CcStats['minFuel'] = null
  let drifting = 0
  for (const u of units) {
    const own = byUnit.get(u.unit) ?? []
    for (const f of ['out', 'faults', 'nowo', 'stale', 'fuel'] as const) {
      if (matchesFilter(u, f, own, now)) counts[f] += 1
    }
    if (isDrifting(u)) drifting += 1
    if (u.fuel_pct != null && (minFuel == null || u.fuel_pct < minFuel.pct
      || (u.fuel_pct === minFuel.pct && unitCmp(u.unit, minFuel.unit) < 0))) {
      minFuel = { pct: u.fuel_pct, unit: u.unit }
    }
  }
  return {
    total: units.length,
    stale: counts.stale,
    fresh: units.length - counts.stale,
    out: counts.out,
    drifting,
    faults: reeferFaults.length,
    immediate: reeferFaults.filter((f) => f.sev >= 3).length,
    check: reeferFaults.filter((f) => f.sev === 2).length,
    okToRun: reeferFaults.filter((f) => f.sev <= 1).length,
    linked: reeferFaults.filter((f) => f.state === 'linked').length,
    noWo: faults.filter((f) => NO_WO_STATES.has(f.state)).length,
    pending: faults.filter((f) => f.state === 'pending').length,
    lowFuel: counts.fuel,
    minFuel,
    counts,
  }
}

// ---- Orden ----------------------------------------------------------------------

export type CcSortKey = 'severity' | 'unit' | 'return' | 'fuel' | 'updated'
export type CcSort = { key: CcSortKey; dir: 'asc' | 'desc' }

/** Dirección con la que entra cada columna al primer clic (lo peor primero). */
export const SORT_FIRST_DIR: Record<CcSortKey, 'asc' | 'desc'> = {
  severity: 'asc', unit: 'asc', return: 'desc', fuel: 'asc', updated: 'desc',
}

export const unitCmp = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })

/** 0: maxSev 3 · 1: |dev| > 5 · 2: sev 2 · 3: el resto (§3.3). */
export function severityRank(u: ReeferUnit): number {
  const sev = maxSev(u)
  if (sev >= 3) return 0
  if (isOut(u)) return 1
  if (sev === 2) return 2
  return 3
}

function sortValue(u: ReeferUnit, key: CcSortKey, now: number): number | null {
  switch (key) {
    case 'return': {
      const d = devOf(u)
      return d == null ? null : Math.abs(d)
    }
    case 'fuel': return u.fuel_pct
    case 'updated': return tzAgoMs(u.updated, now)
    default: return null
  }
}

export function sortUnits(units: ReeferUnit[], sort: CcSort, now: number): ReeferUnit[] {
  const out = [...units]
  if (sort.key === 'severity') {
    return out.sort((a, b) => (severityRank(a) - severityRank(b)) || unitCmp(a.unit, b.unit))
  }
  if (sort.key === 'unit') {
    const k = sort.dir === 'asc' ? 1 : -1
    return out.sort((a, b) => k * unitCmp(a.unit, b.unit))
  }
  const k = sort.dir === 'asc' ? 1 : -1
  return out.sort((a, b) => {
    const va = sortValue(a, sort.key, now)
    const vb = sortValue(b, sort.key, now)
    if (va == null && vb == null) return unitCmp(a.unit, b.unit)
    if (va == null) return 1      // sin dato, siempre al final
    if (vb == null) return -1
    return (k * (va - vb)) || unitCmp(a.unit, b.unit)
  })
}

const SORT_NAME: Record<Exclude<CcSortKey, 'severity'>, string> = {
  unit: 'unit', return: 'return air deviation', fuel: 'fuel', updated: 'time since last report',
}

export function sortCaption(sort: CcSort): string {
  if (sort.key === 'severity') return 'Reefers, sorted by severity'
  return `Reefers, sorted by ${SORT_NAME[sort.key]}, ${sort.dir === 'asc' ? 'ascending' : 'descending'}`
}

// ---- Varios ---------------------------------------------------------------------

/** Alarmas de la unidad, de mayor a menor severidad (orden estable). */
export function alarmsBySeverity(u: ReeferUnit): ReeferAlarm[] {
  return (u.alarms ?? []).map((a, i) => ({ a, i }))
    .sort((x, y) => (sevOf(y.a) - sevOf(x.a)) || (x.i - y.i))
    .map((x) => x.a)
}

export function alarmTitle(a: ReeferAlarm): string {
  const d = (a.description || '').trim()
  const act = (a.operator_action || '').trim()
  return [d, act].filter(Boolean).join(' · ')
}

/**
 * Control remoto (§3.3): la unidad lo permite, el rol tiene fleet.edit y no es
 * la demo implícita (ahí can_control viene en true).
 */
export function canRemote(u: ReeferUnit, data: ReeferResponse | undefined, canFleetEdit: boolean): boolean {
  return !!u.can_control && canFleetEdit && (!u.demo || !!data?.demo_explicit)
}

/** '34°F' si es entero, '34.5°F' si no (con U+2212). Para el setpoint del control. */
export function fmtSetpoint(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return fmtTemp(v, Number.isInteger(v) ? 0 : 1)
}

/** Clase del punto de estado aprobado (.reefer-state / .spark-state). */
export function stateClass(u: ReeferUnit): string {
  return `st-${(u.state || '').toLowerCase() || 'na'}`
}

/** Id seguro para atributos id/aria-controls. */
export function domId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '_')
}

/** id de la tabla (aria-controls de los medidores) y de la .ck-rowbtn de cada fila. */
export const TABLE_ID = 'cc-table'
export const rowBtnId = (unitId: string) => `cc-row-${domId(unitId)}`
