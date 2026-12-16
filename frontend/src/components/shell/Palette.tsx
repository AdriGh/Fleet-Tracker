// Buscador del shell (§3.6 del spec). Reemplaza al typeahead de DriverSearch.
//
// Dos modos:
//   center  sidebar abierto o móvil. Diálogo modal centrado con velo; bloquea
//           el scroll del body y atrapa el foco (solo el campo es foco: las
//           opciones van por aria-activedescendant).
//   rail    sidebar colapsado. Panel de 340 px junto a la lupa del riel, sin
//           velo ni bloqueo; Tab fuera lo cierra y se recoloca en resize.
//
// Las queries comparten clave con el resto de la app y solo corren con la
// paleta abierta (enabled: open).
import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactElement,
  type KeyboardEvent as ReactKeyboardEvent, type RefObject,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  listFleet, listTmsDrivers, listWorkOrders, type FleetUnit, type TmsDriverRow, type WorkOrder,
} from '../../api'
import { DOCS, expTone, needsAttention } from '../../drivers'
import { LIVE_STATUSES, WO_LABEL, woMatches, woNo } from '../../cockpit/wo'
import { Icon, type IconName } from '../cockpit'
import { SIDEBAR_ID } from './Sidebar'

export type PaletteMode = 'center' | 'rail'

/** `side`: el texto lateral (default 'Page'); `keywords`: otras palabras que
 *  también la encuentran (p. ej. los nombres viejos de una página). */
export type PalettePage = { id: string; label: string; plan?: string; side?: string; keywords?: string }

type Props = {
  open: boolean
  mode: PaletteMode
  /** Cierra; restore = devolver el foco a donde estaba (Esc, clic en el velo). */
  onClose: (restore: boolean) => void
  onPickDriver: (name: string) => void
  onOpenUnit: (unit: string) => void
  /** `onOpened` corre solo si la OT se abre: con una corrida a medias o
   *  cambios sin guardar, primero pregunta y puede quedarse. */
  onOpenWo: (id: number, onOpened?: () => void) => void
  onNavigate: (id: string) => void
  /** Páginas del nav, con el mismo filtrado que el sidebar. plan = plan que la trae si está bloqueada. */
  pages: PalettePage[]
  icons: Record<string, ReactElement>
  /** La lupa del sidebar: ancla del modo riel. */
  triggerRef: RefObject<HTMLButtonElement | null>
}

type Kind = 'driver' | 'unit' | 'wo' | 'page'
type Opt = {
  key: string
  kind: Kind
  icon: IconName | 'page'
  pageId?: string
  code?: string
  main: string
  side?: string
  run: () => void
}
type Group = {
  title: string
  status: 'ready' | 'loading' | 'error'
  noun: string
  items: Opt[]
}

const PRIO_RANK: Record<string, number> = { high: 0, normal: 1, low: 2 }

/** Región viva del shell (#fx-live, en App). Vaciar primero hace que se relea el mismo texto. */
function announce(text: string) {
  const el = document.getElementById('fx-live')
  if (!el) return
  el.textContent = ''
  window.setTimeout(() => { el.textContent = text }, 60)
}

/** Documentos que piden acción, para el texto lateral ("CDL expired · MVR missing"). */
function driverFlags(d: TmsDriverRow): string {
  const out: string[] = []
  for (const doc of DOCS) {
    const v = String(d[doc.key] ?? '')
    const tone = expTone(v)
    if (!v) out.push(`${doc.label} missing`)
    else if (tone === 'danger') out.push(`${doc.label} expired`)
    else if (tone === 'warn') out.push(`${doc.label} expiring`)
  }
  return out.join(' · ')
}

function driverSide(d: TmsDriverRow): string {
  const flags = driverFlags(d)
  if (flags) return flags
  return [d.truck ? `Truck ${d.truck}` : '', d.driver_company].filter(Boolean).join(' · ')
}

function woSide(w: WorkOrder): string {
  return [w.unit, WO_LABEL[w.status] ?? w.status].filter(Boolean).join(' · ')
}

function byFloorOrder(a: WorkOrder, b: WorkOrder): number {
  const p = (PRIO_RANK[a.priority] ?? 1) - (PRIO_RANK[b.priority] ?? 1)
  if (p) return p
  return Date.parse(a.created_at) - Date.parse(b.created_at)
}

function statusOf(q: { isPending: boolean; isError: boolean; data?: unknown }): Group['status'] {
  if (q.data !== undefined) return 'ready'
  if (q.isError) return 'error'
  return 'loading'
}

export default function Palette({
  open, mode, onClose, onPickDriver, onOpenUnit, onOpenWo, onNavigate, pages, icons, triggerRef,
}: Props) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const uid = useId().replace(/:/g, '')

  const driversQ = useQuery({ queryKey: ['tms-drivers'], queryFn: listTmsDrivers, enabled: open })
  const fleetQ = useQuery({ queryKey: ['fleet'], queryFn: listFleet, enabled: open })
  const woQ = useQuery({ queryKey: ['workorders', ''], queryFn: () => listWorkOrders(''), enabled: open })

  // Cada apertura empieza vacía. Se ajusta durante el render (no en un efecto),
  // así al reabrir no se pinta un frame con la búsqueda anterior.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) { setQ(''); setSel(0) }
  }

  // El memo depende de los datos y del estado de cada query, no del objeto
  // que devuelve useQuery (cambia en cada render).
  const driversData = driversQ.data
  const fleetData = fleetQ.data
  const woData = woQ.data
  const driversStatus = statusOf(driversQ)
  const fleetStatus = statusOf(fleetQ)
  const woStatus = statusOf(woQ)

  const groups: Group[] = useMemo(() => {
    const s = q.trim().toLowerCase()
    const drivers: TmsDriverRow[] = driversData ?? []
    const units: FleetUnit[] = (fleetData ?? []).filter((u) => !u.archived)
    const wos: WorkOrder[] = woData?.workorders ?? []

    const driverOpt = (d: TmsDriverRow): Opt => ({
      key: `d:${d.name}`, kind: 'driver', icon: 'driver', main: d.name, side: driverSide(d),
      run: () => onPickDriver(d.name),
    })
    const woOpt = (w: WorkOrder): Opt => ({
      key: `w:${w.id}`, kind: 'wo', icon: 'workorders', code: `#${woNo(w)}`,
      main: w.title || w.unit || 'Work order', side: woSide(w),
      run: () => onOpenWo(w.id, () => announce(`Opened WO #${woNo(w)} in Work Orders`)),
    })
    const unitOpt = (u: FleetUnit): Opt => ({
      key: `u:${u.id || u.unit}`, kind: 'unit',
      icon: u.subtype === 'reefer' ? 'coldchain' : 'fleet',
      main: u.unit, side: [u.company, u.unit_type || u.kind].filter(Boolean).join(' · '),
      run: () => onOpenUnit(u.unit),
    })
    const pageOpt = (p: PalettePage): Opt => ({
      key: `p:${p.id}`, kind: 'page', icon: 'page', pageId: p.id, main: p.label,
      side: p.plan ? `${p.plan} plan` : (p.side ?? 'Page'),
      run: () => onNavigate(p.id),
    })

    if (!s) {
      const floor = wos.filter((w) => LIVE_STATUSES.has(w.status)).sort(byFloorOrder).slice(0, 5)
      const attention = drivers.filter(needsAttention).slice(0, 5)
      return [
        { title: 'Work orders on the floor', noun: 'work orders', status: woStatus, items: floor.map(woOpt) },
        { title: 'Drivers needing attention', noun: 'drivers', status: driversStatus, items: attention.map(driverOpt) },
      ]
    }

    const has = (v?: string | null) => !!v && v.toLowerCase().includes(s)
    const dMatch = drivers.filter((d) => has(d.name)).slice(0, 5)
    const uMatch = units.filter((u) => has(u.unit) || has(u.company)).slice(0, 5)
    const wMatch = wos.filter((w) => woMatches(w, q))
    // Las vivas primero; dentro de cada grupo, el orden de la API.
    const wSorted = [
      ...wMatch.filter((w) => LIVE_STATUSES.has(w.status)),
      ...wMatch.filter((w) => !LIVE_STATUSES.has(w.status)),
    ].slice(0, 6)
    const pMatch = pages.filter((p) => has(p.label) || has(p.keywords)).slice(0, 5)
    return [
      { title: 'Drivers', noun: 'drivers', status: driversStatus, items: dMatch.map(driverOpt) },
      { title: 'Units', noun: 'units', status: fleetStatus, items: uMatch.map(unitOpt) },
      { title: 'Work orders', noun: 'work orders', status: woStatus, items: wSorted.map(woOpt) },
      { title: 'Pages', noun: 'pages', status: 'ready', items: pMatch.map(pageOpt) },
    ]
  }, [
    q, driversData, fleetData, woData, driversStatus, fleetStatus, woStatus,
    pages, onPickDriver, onOpenUnit, onOpenWo, onNavigate,
  ])

  const shown = groups.filter((g) => g.status !== 'ready' || g.items.length > 0)
  const opts = shown.flatMap((g) => (g.status === 'ready' ? g.items : []))
  const active = opts.length ? Math.min(sel, opts.length - 1) : -1
  const optId = (i: number) => `fx-pal-${uid}-o${i}`

  // Foco al campo al abrir.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  // Centro: bloquea el scroll del body.
  useEffect(() => {
    if (!open || mode !== 'center') return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open, mode])

  // Riel: el panel va junto a la lupa (placeRail de la maqueta). Se recoloca en
  // resize y cuando el panel cambia de alto (la lista crece o se achica).
  useLayoutEffect(() => {
    if (!open || mode !== 'rail') return
    const place = () => {
      const panel = panelRef.current
      const side = document.getElementById(SIDEBAR_ID)
      if (!panel || !side) return
      const sr = side.getBoundingClientRect()
      const r = (triggerRef.current ?? side).getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      let left = sr.right + 8
      if (left + 340 > vw - 8) left = Math.max(8, sr.left - 348)
      panel.style.maxHeight = `${Math.min(440, vh - 16)}px`
      const top = Math.min(Math.max(r.top - 4, 8), Math.max(8, vh - panel.offsetHeight - 8))
      panel.style.left = `${Math.round(left)}px`
      panel.style.top = `${Math.round(top)}px`
    }
    place()
    window.addEventListener('resize', place)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null
    if (panelRef.current) ro?.observe(panelRef.current)
    return () => {
      window.removeEventListener('resize', place)
      ro?.disconnect()
    }
  }, [open, mode, triggerRef])

  // Riel: un clic fuera del panel (y fuera de la lupa) lo cierra, sin mover el foco.
  useEffect(() => {
    if (!open || mode !== 'rail') return
    const onDown = (e: PointerEvent) => {
      const t = e.target
      if (!(t instanceof Node)) return
      if (panelRef.current?.contains(t)) return
      if (triggerRef.current?.contains(t)) return
      onClose(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open, mode, triggerRef, onClose])

  // La opción activa se mantiene visible dentro de la lista.
  useEffect(() => {
    if (!open || active < 0) return
    const list = listRef.current
    const el = document.getElementById(optId(active))
    if (!list || !el) return
    const lr = list.getBoundingClientRect()
    const er = el.getBoundingClientRect()
    if (er.bottom > lr.bottom) list.scrollTop += er.bottom - lr.bottom + 8
    else if (er.top < lr.top) list.scrollTop -= lr.top - er.top + 8
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open])

  function activate(i: number) {
    const o = opts[i]
    if (!o) return
    onClose(false)
    o.run()
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    const n = opts.length
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (n) setSel((active + 1) % n)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (n) setSel((active - 1 + n) % n)
    } else if (e.key === 'Home') {
      if (n) { e.preventDefault(); setSel(0) }
    } else if (e.key === 'End') {
      if (n) { e.preventDefault(); setSel(n - 1) }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (active >= 0) activate(active)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()       // que no cierre también el drawer móvil
      onClose(true)
    } else if (e.key === 'Tab') {
      if (mode === 'center') {
        e.preventDefault()      // trampa de foco: el campo es lo único enfocable
      } else {
        // Riel: Tab fuera cierra. Shift+Tab vuelve a la lupa; Tab sigue al ítem siguiente.
        e.preventDefault()
        onClose(false)
        const trigger = triggerRef.current
        const next = e.shiftKey
          ? null
          : document.querySelector<HTMLElement>(`#${SIDEBAR_ID} .fx-sb-nav button:not(:disabled)`)
        ;(next ?? trigger)?.focus()
      }
    }
  }

  const labelId = `fx-pal-${uid}-label`
  const listId = `fx-pal-${uid}-list`
  let idx = -1

  return (
    <div
      id="fx-pal"
      className="fx-pal"
      data-mode={mode}
      hidden={!open}
    >
      {open && (
        <>
          {mode === 'center' && (
            <div className="fx-pal-scrim" aria-hidden="true" onClick={() => onClose(true)} />
          )}
          <div
            ref={panelRef}
            className="fx-pal-panel"
            role="dialog"
            aria-modal={mode === 'center' ? true : undefined}
            aria-labelledby={labelId}
            onMouseDown={(e) => {
              // El campo es lo único enfocable: un clic en el panel no se lo saca.
              if (e.target !== inputRef.current) e.preventDefault()
            }}
          >
            <label className="sr-only" id={labelId} htmlFor={`fx-pal-${uid}-input`}>Find a driver</label>
            <div className="fx-pal-field">
              <Icon name="search" size={20} />
              <input
                ref={inputRef}
                id={`fx-pal-${uid}-input`}
                className="fx-pal-input"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Find a driver…"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={active >= 0 ? optId(active) : undefined}
                value={q}
                onChange={(e) => { setQ(e.target.value); setSel(0) }}
                onKeyDown={onKeyDown}
              />
              <kbd className="fx-kbd" aria-hidden="true">Esc</kbd>
            </div>
            {!q.trim() && (
              <p className="fx-pal-hint">Type a driver’s name. Units and work orders on the floor show up too.</p>
            )}
            <div
              ref={listRef}
              className="fx-pal-list"
              id={listId}
              role="listbox"
              aria-label="Results"
            >
              {shown.map((g, gi) => {
                const gid = `fx-pal-${uid}-g${gi}`
                return (
                  <div role="group" aria-labelledby={gid} key={g.title}>
                    <p className="fx-pal-sec" id={gid} role="presentation">{g.title}</p>
                    {g.status === 'loading' && (
                      <div className="fx-pal-note" role="option" aria-disabled="true" aria-selected="false">
                        Loading {g.noun}…
                      </div>
                    )}
                    {g.status === 'error' && (
                      <div className="fx-pal-note" role="option" aria-disabled="true" aria-selected="false">
                        Couldn’t load {g.noun}.
                      </div>
                    )}
                    {g.status === 'ready' && g.items.map((o) => {
                      idx += 1
                      const i = idx
                      return (
                        <div
                          key={o.key}
                          id={optId(i)}
                          className="fx-pal-opt"
                          role="option"
                          aria-selected={i === active}
                          onMouseMove={() => { if (i !== active) setSel(i) }}
                          onClick={() => activate(i)}
                        >
                          {o.icon === 'page'
                            ? <span className="fx-pal-ico" aria-hidden="true">{icons[o.pageId ?? '']}</span>
                            : <Icon name={o.icon} size={18} />}
                          <span className="fx-pal-opt-main">
                            {o.code && <b>{o.code}</b>}
                            <span>{o.main}</span>
                          </span>
                          {o.side && <span className="fx-pal-opt-side">{o.side}</span>}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
            {shown.length === 0 && q.trim() && (
              <p className="fx-pal-empty" role="status">
                No drivers, units or work orders match “{q.trim()}”.
              </p>
            )}
            <div className="fx-pal-foot" aria-hidden="true">
              <span><kbd className="fx-kbd">↑</kbd><kbd className="fx-kbd">↓</kbd> to move</span>
              <span><kbd className="fx-kbd">Enter</kbd> to open</span>
              <span><kbd className="fx-kbd">Esc</kbd> to close</span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
