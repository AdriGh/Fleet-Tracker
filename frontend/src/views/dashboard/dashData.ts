// Lógica pura del Dashboard (§4): secciones y foco, filtros y orden del Shop
// floor, PM y DOT vencidos, eventos y la región viva. Sin JSX (react-refresh).
import type { AlertEvent, MaintBoardResult, WorkOrder } from '../../api'
import type { NavIntent } from '../../cockpit/nav'
import { ageDays } from '../../cockpit/time'
import { LIVE_STATUSES, isWaitingParts, originOf } from '../../cockpit/wo'
import { rfCodeOf } from '../../cockpit/reefer'

// ---- Estado de carga -------------------------------------------------------------

export type Load = 'loading' | 'error' | 'ready'

/** Sin datos: cargando o error. Con datos (aunque el refetch falle): listo. */
export function loadState(q: { isPending: boolean; isError: boolean; data?: unknown }): Load {
  if (q.data !== undefined) return 'ready'
  return q.isError ? 'error' : 'loading'
}

// ---- Secciones y foco ---------------------------------------------------------

export const SECTION = {
  band: 'dsh-band',
  defects: 'dsh-defects',
  shop: 'dsh-shop',
  alerts: 'dsh-alerts',
} as const

export type SectionId = (typeof SECTION)[keyof typeof SECTION]

/** El título de cada sección lleva `id="{sección}-title"` y se puede enfocar. */
export const titleId = (section: SectionId) => `${section}-title`

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Enfoca un elemento. Si no es enfocable (un título), antes le pone
 * tabindex="-1" para que reciba el foco sin entrar en el orden de Tab.
 */
export function focusEl(el: HTMLElement | null | undefined, preventScroll = false): boolean {
  if (!el) return false
  if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll })
  return document.activeElement === el
}

/**
 * Lleva una sección a la vista (solo si no se ve entera) y, con `focus`,
 * enfoca su título. El scroll respeta `scroll-margin-top` (topbar móvil).
 */
export function revealSection(section: SectionId, focus = true): void {
  requestAnimationFrame(() => {
    const el = document.getElementById(section)
    if (!el) return
    const r = el.getBoundingClientRect()
    const top = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
    const visible = r.top >= top && r.bottom <= window.innerHeight
    if (!visible) {
      const tall = r.height > window.innerHeight - top
      el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: tall || r.top < top ? 'start' : 'nearest' })
    }
    if (focus) focusEl(document.getElementById(titleId(section)), true)
  })
}

// ---- Región viva ------------------------------------------------------------------

export const LIVE_ID = 'dsh-live'

/**
 * Anuncia un texto en la región viva del Dashboard (#dsh-live, polite). El
 * mismo texto dos veces seguidas lleva un NBSP al final para que se vuelva a
 * anunciar.
 */
export function announce(text: string): void {
  const el = document.getElementById(LIVE_ID)
  if (!el) return
  el.textContent = el.textContent === text ? `${text}\u00a0` : text
}

// ---- Shop floor ----------------------------------------------------------------

export type ShopSeg = 'all' | 'waiting' | 'reefer'

export const isLiveReefer = (w: WorkOrder) => originOf(w) === 'reefer' && LIVE_STATUSES.has(w.status)

/** Filas de cada segmento (misma definición que las tarjetas). */
export function shopRows(wos: WorkOrder[], seg: ShopSeg): WorkOrder[] {
  if (seg === 'waiting') return wos.filter(isWaitingParts)
  if (seg === 'reefer') return wos.filter(isLiveReefer)
  return wos.filter((w) => LIVE_STATUSES.has(w.status))
}

/** Tope de filas por segmento: "All" muestra las 6 más urgentes; los filtros, hasta 10. */
export const SHOP_CAP: Record<ShopSeg, number> = { all: 6, waiting: 10, reefer: 10 }

/**
 * Filas visibles y total M de un segmento. All = la cifra del hero y Waiting =
 * la de su tarjeta (stats, toda la base); From reefer fault = conteo de la lista.
 */
export function shopView(
  list: WorkOrder[], seg: ShopSeg, totals: { active: number; waiting: number }, now: Date,
): { rows: WorkOrder[]; total: number } {
  const rows = sortShop(shopRows(list, seg), now)
  const total = seg === 'all' ? totals.active : seg === 'waiting' ? totals.waiting : rows.length
  return { rows: rows.slice(0, SHOP_CAP[seg]), total }
}

/** Intent de "View all in Work Orders" según el segmento. */
export function shopIntent(seg: ShopSeg): NavIntent | undefined {
  if (seg === 'waiting') return { kind: 'wo-filter', waiting: true }
  if (seg === 'reefer') return { kind: 'wo-filter', origin: 'reefer' }
  return undefined
}

/**
 * Orden por urgencia: reefer vivas, prioridad alta, más viejas (días
 * calendario) y, en empate, la de id menor.
 */
export function sortShop(rows: WorkOrder[], now: Date): WorkOrder[] {
  const age = new Map(rows.map((w) => [w.id, ageDays(w.created_at, now) ?? -1]))
  return [...rows].sort((a, b) =>
    Number(isLiveReefer(b)) - Number(isLiveReefer(a))
    || Number(b.priority === 'high') - Number(a.priority === 'high')
    || age.get(b.id)! - age.get(a.id)!
    || a.id - b.id)
}

/**
 * La OT más vieja (por `created_at`) entre las que esperan repuestos, con su
 * edad en días calendario. La edad cuenta desde que se abrió la OT: no hay
 * dato de cuándo empezó a esperar.
 */
export function oldestWaiting(wos: WorkOrder[], now: Date): { days: number; wo: WorkOrder } | null {
  let best: { days: number; wo: WorkOrder } | null = null
  for (const w of wos) {
    if (!isWaitingParts(w)) continue
    const d = ageDays(w.created_at, now)
    if (d == null) continue
    if (!best || d > best.days || (d === best.days && (w.created_at || '') < (best.wo.created_at || ''))) {
      best = { days: d, wo: w }
    }
  }
  return best
}

const REEFER_TITLE = /^Reefer fault\s+([^:]+):\s*(.*)$/i

/** "Reefer fault {code}: {desc}" → { code, desc }; si no calza, el código del marcador. */
export function reeferTitle(w: WorkOrder): { code: string; desc: string } {
  const m = REEFER_TITLE.exec((w.title || '').trim())
  if (m) return { code: m[1].trim(), desc: m[2].trim() || w.title }
  return { code: rfCodeOf(w.complaint || '') ?? '', desc: w.title }
}

// ---- PM & DOT -------------------------------------------------------------------

export type AttnRow = {
  key: string
  kind: 'pm' | 'dot'
  unit: string
  status: 'overdue' | 'upcoming' | 'never'
  toDue: number | null
  ratio: number
}

export type AttnData = {
  overdue: AttnRow[]
  soon: AttnRow[]           // upcoming (por ratio) y después las `never`
  overduePm: number
  overdueDot: number
  upcoming: number          // = "due soon" de la tarjeta PM & DOT
  considered: number        // filas sin out_of_service, in_shop ni no_meter
  available: boolean        // false solo si las dos tablas dicen available === false
}

const EXCLUDED = new Set(['out_of_service', 'in_shop', 'no_meter'])
const UNIT_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

export function attnData(pm?: MaintBoardResult, dot?: MaintBoardResult): AttnData {
  const overdue: AttnRow[] = []
  const upcoming: AttnRow[] = []
  const never: AttnRow[] = []
  let overduePm = 0
  let overdueDot = 0
  let considered = 0
  for (const board of [pm, dot]) {
    if (!board) continue
    const kind = board.kind
    const interval = kind === 'pm' ? board.interval_miles : board.interval_days
    for (const u of board.units) {
      if (EXCLUDED.has(u.status)) continue
      considered++
      if (u.status !== 'overdue' && u.status !== 'upcoming' && u.status !== 'never') continue
      const toDue = u.to_due
      const ratio = toDue == null ? Number.POSITIVE_INFINITY : (interval ? toDue / interval : toDue)
      const row: AttnRow = { key: `${kind}:${u.unit}`, kind, unit: u.unit, status: u.status, toDue, ratio }
      if (u.status === 'overdue') {
        overdue.push(row)
        if (kind === 'pm') overduePm++
        else overdueDot++
      } else if (u.status === 'upcoming') upcoming.push(row)
      else never.push(row)
    }
  }
  const byRatio = (a: AttnRow, b: AttnRow) => a.ratio - b.ratio || UNIT_COLLATOR.compare(a.unit, b.unit)
  overdue.sort(byRatio)
  upcoming.sort(byRatio)
  never.sort((a, b) => UNIT_COLLATOR.compare(a.unit, b.unit) || a.kind.localeCompare(b.kind))
  const available = !(pm && dot && pm.available === false && dot.available === false)
  return {
    overdue,
    soon: [...upcoming, ...never],
    overduePm,
    overdueDot,
    upcoming: upcoming.length,
    considered,
    available,
  }
}

// ---- Alerts ----------------------------------------------------------------------

/** Id interno de la WO de un evento reefer_fault_wo ("WO #12"), o null. */
export function eventWoId(e: AlertEvent): number | null {
  if (e.rule !== 'reefer_fault_wo') return null
  const m = /#(\d+)/.exec(e.value || '')
  return m ? Number(m[1]) : null
}

/**
 * Mensaje del evento. En reefer_fault_wo el "#id" del backend es el id
 * interno, no el número de la WO: se quita (el botón muestra el número).
 */
export function eventMessage(e: AlertEvent): string {
  if (e.rule !== 'reefer_fault_wo') return e.message
  return e.message.replace(/\s*#\d+\b/, '')
}
