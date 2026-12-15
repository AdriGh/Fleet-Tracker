// Board (§5.2): kanban de los 4 estados activos, con columnas en --surface-2
// y tarjetas de radio 12. Arrastre HTML5 (solo con maint.edit) con la
// compuerta de gateHint y, como alternativa completa al arrastre, el menú "⋯"
// de cada tarjeta. El movimiento es optimista sobre ['workorders',''] y
// vuelve atrás si el backend lo rechaza.
import {
  useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type RefObject,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { patchWorkOrder, type WorkOrder, type WoStatus } from '../../api'
import { Icon, SourceBadge, WoStage, type IconName } from '../../components/cockpit'
import { fmtMoney, fmtMoney0 } from '../../cockpit/format'
import type { WoListData } from '../../cockpit/useBridge'
import {
  WO_LABEL, gateHint, isWaitingParts, originOf, woNo,
} from '../../cockpit/wo'
import { notifyErr } from '../../toast'
import { MechanicName, PriorityMark } from './bits'
import { ACTIVE_PIPELINE, LIST_CAP_NOTE, errorLine, faultStrip, rowLabel } from './meta'

// Ícono de etapa en la cabecera de cada columna (los mismos de WoStage).
const COL_ICON: Partial<Record<WoStatus, IconName>> = {
  open: 'stOpen', assigned: 'stAssigned', in_progress: 'stProgress', completed: 'stDone',
}

type Props = {
  rows: WorkOrder[]
  editable: boolean
  canInvoice: boolean
  openId: number | null
  onOpen: (id: number) => void
  fresh: Set<number>
  truncated: boolean
  /** true mientras se arrastra o se mueve una tarjeta: pausa el polling. */
  onDragging: (dragging: boolean) => void
}

/** Id de la tarjeta cuyo ⋯ debe recuperar el foco tras moverla desde el menú. */
type MenuFocusRef = RefObject<number | null>

export function WoBoard({
  rows, editable, canInvoice, openId, onOpen, fresh, truncated, onDragging,
}: Props) {
  const qc = useQueryClient()
  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<WoStatus | null>(null)
  const [live, setLive] = useState('')
  const [arrive, setArrive] = useState<{ id: number; seq: number } | null>(null)
  const movingRef = useRef(false)
  // Mover desde el ⋯ cambia la tarjeta de columna (React la vuelve a montar)
  // con el optimista y otra vez si hay rollback: la tarjeta reclama el foco
  // para su ⋯ al montarse o al cambiar de estado (ver MoveMenu).
  const menuFocusRef = useRef<number | null>(null)

  // La clase de llegada se quita sola (la animación corre una vez al montar).
  useEffect(() => {
    if (!arrive) return
    const t = window.setTimeout(() => setArrive(null), 900)
    return () => window.clearTimeout(t)
  }, [arrive])

  const announce = (text: string) => setLive((m) => (m === text ? text + ' ' : text))
  const markArrive = (id: number) => setArrive((a) => ({ id, seq: (a?.seq ?? 0) + 1 }))

  const byId = new Map(rows.map((w) => [w.id, w]))
  const dragged = dragId != null ? byId.get(dragId) ?? null : null
  const gateFor = (col: WoStatus) =>
    dragged && dragged.status !== col ? gateHint(dragged, col, canInvoice) : null

  async function moveWo(w: WorkOrder, status: WoStatus, fromMenu: boolean) {
    const id = w.id
    const n = woNo(w)
    const key = ['workorders', ''] as const
    movingRef.current = true
    onDragging(true)
    await qc.cancelQueries({ queryKey: key })
    const prev = qc.getQueryData<WoListData>(key)
    qc.setQueryData<WoListData>(key, (old) => old
      ? { ...old, workorders: old.workorders.map((x) => (x.id === id ? { ...x, status } : x)) }
      : old)
    markArrive(id)
    if (fromMenu) menuFocusRef.current = id
    try {
      await patchWorkOrder(id, { status })
      qc.invalidateQueries({ queryKey: ['workorders'] })
      announce(`WO #${n} moved to ${WO_LABEL[status]}.`)
    } catch (e) {
      if (fromMenu) menuFocusRef.current = id
      if (prev) qc.setQueryData(key, prev)
      markArrive(id)
      notifyErr('Couldn’t move this work order', e)
      announce(`Couldn’t move WO #${n}: ${errorLine(e) || 'the server refused the move.'}`)
    } finally {
      movingRef.current = false
      onDragging(false)
      // Si la tarjeta no llegó a moverse (el rechazo ganó al render), no queda
      // un pedido de foco colgado para un cambio de estado posterior.
      if (fromMenu) {
        window.setTimeout(() => {
          if (menuFocusRef.current === id) menuFocusRef.current = null
        }, 1500)
      }
    }
  }

  const colHandlers = (col: WoStatus) => editable ? {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!dragged) return
      const gate = gateFor(col)
      if (over !== col) {
        setOver(col)
        if (gate) announce(gate)
      }
      if (gate || dragged.status === col) {
        e.dataTransfer.dropEffect = 'none'
        return
      }
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      // Pasar de un hijo a otro dispara dragleave en la columna, y Chrome suele
      // mandarlo sin relatedTarget: se mira si el puntero sigue adentro para no
      // parpadear el estado ni repetir el anuncio del motivo.
      const r = e.currentTarget.getBoundingClientRect()
      if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) return
      setOver((o) => (o === col ? null : o))
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.preventDefault()
      setOver(null)
      const w = dragged
      if (!w || w.status === col) return
      const gate = gateFor(col)
      if (gate) { announce(gate); return }
      void moveWo(w, col, false)
    },
  } : {}

  return (
    <div className="wov-board-wrap">
      {editable && (
        <p className="fx-note wov-board-hint">Drag a card or use its ⋯ menu to change status.</p>
      )}
      <div className="wov-board">
        {ACTIVE_PIPELINE.map((col) => {
          const cards = rows.filter((w) => w.status === col)
          const sum = cards.reduce((s, w) => s + (w.total || 0), 0)
          const isOver = over === col && dragged != null && dragged.status !== col
          const blocked = isOver && gateFor(col) != null
          const headId = `wov-col-${col}`
          return (
            <section
              key={col}
              className={'wov-col' + (blocked ? ' is-blocked' : isOver ? ' is-over' : '')}
              aria-labelledby={headId}
              {...colHandlers(col)}
            >
              <header className="wov-col-head">
                {COL_ICON[col] && <Icon name={COL_ICON[col]} size={16} className="wov-col-ico" />}
                <h3 id={headId} className="wov-col-label">{WO_LABEL[col]}</h3>
                <span className="wov-col-count">{cards.length}</span>
                <span className="wov-col-sum">{fmtMoney0(sum)}</span>
              </header>
              {blocked && <p className="wov-col-gate" aria-hidden="true">Assign a mechanic first</p>}
              <ul className="wov-col-body" aria-labelledby={headId}>
                {cards.map((w) => (
                  <BoardCard
                    key={w.id}
                    w={w}
                    editable={editable}
                    canInvoice={canInvoice}
                    selected={openId === w.id}
                    fresh={fresh.has(w.id) && originOf(w) === 'reefer'}
                    dragging={dragId === w.id}
                    arriving={arrive?.id === w.id}
                    onOpen={onOpen}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', String(w.id))
                      e.dataTransfer.effectAllowed = 'move'
                      setDragId(w.id)
                      onDragging(true)
                    }}
                    onDragEnd={() => {
                      setDragId(null)
                      setOver(null)
                      if (!movingRef.current) onDragging(false)
                    }}
                    onMove={(s) => { void moveWo(w, s, true) }}
                    menuFocusRef={menuFocusRef}
                  />
                ))}
              </ul>
              {cards.length === 0 && <p className="wov-col-empty">No work orders</p>}
            </section>
          )
        })}
      </div>
      <p className="sr-only" role="status" aria-live="polite">{live}</p>
      {truncated && <p className="fx-note wov-cap wov-cap--loose">{LIST_CAP_NOTE}</p>}
    </div>
  )
}

function BoardCard({
  w, editable, canInvoice, selected, fresh, dragging, arriving, onOpen, onDragStart, onDragEnd, onMove,
  menuFocusRef,
}: {
  w: WorkOrder
  editable: boolean
  canInvoice: boolean
  selected: boolean
  fresh: boolean
  dragging: boolean
  arriving: boolean
  onOpen: (id: number) => void
  onDragStart: (e: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
  onMove: (s: WoStatus) => void
  menuFocusRef: MenuFocusRef
}) {
  const strip = faultStrip(w)
  const needsMech = w.status === 'open' && !(w.mechanic || '').trim()
  return (
    <li
      className={'ck-stretch wov-card wov-bcard'
        + (selected ? ' is-selected' : '') + (dragging ? ' is-dragging' : '')
        + (arriving ? ' is-arriving' : '')}
      data-wo-card={w.id}
      draggable={editable}
      onDragStart={editable ? onDragStart : undefined}
      onDragEnd={editable ? onDragEnd : undefined}
    >
      <div className="wov-card-top">
        <button
          type="button"
          className="ck-stretch-main ck-rowbtn ck-code wov-card-no"
          data-wo-row={w.id}
          aria-label={rowLabel(w)}
          aria-current={selected ? 'true' : undefined}
          onClick={() => onOpen(w.id)}
        >
          #{woNo(w)}
        </button>
        <span className="wov-unit">{w.unit}</span>
        {editable && <MoveMenu w={w} canInvoice={canInvoice} onMove={onMove} menuFocusRef={menuFocusRef} />}
      </div>
      <p className="wov-card-title" title={w.title}>{w.title}</p>
      {(originOf(w) !== 'manual' || strip) && (
        <p className="wov-card-src">
          <SourceBadge source={w.source} status={w.status} compact fresh={fresh} />
          {strip && <span className="wov-strip">{strip}</span>}
        </p>
      )}
      <div className="wov-card-meta">
        <MechanicName name={w.mechanic} />
        <PriorityMark priority={w.priority} glyph />
      </div>
      {needsMech && <p className="wov-card-need">Needs a mechanic to leave Open</p>}
      <div className="wov-card-foot">
        <WoStage status={w.status} waitingParts={isWaitingParts(w)} compact />
        <span className="ck-num wov-card-total">{w.total ? fmtMoney(w.total) : '—'}</span>
      </div>
    </li>
  )
}

// Menú "⋯": patrón menu button. ↑/↓/Home/End recorren, Enter/Espacio
// eligen, Esc cierra y devuelve el foco al botón; Tab o clic afuera cierran.
function MoveMenu({ w, canInvoice, onMove, menuFocusRef }: {
  w: WorkOrder
  canInvoice: boolean
  onMove: (s: WoStatus) => void
  menuFocusRef: MenuFocusRef
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const open = pos != null
  const n = woNo(w)
  const items = ACTIVE_PIPELINE.map((s) => ({
    s,
    current: s === w.status,
    gate: s === w.status ? null : gateHint(w, s, canInvoice),
  }))

  // Recupera el foco tras un movimiento desde este menú: corre al montarse la
  // tarjeta en su nueva columna y cuando el rollback le devuelve el estado.
  useEffect(() => {
    if (menuFocusRef.current !== w.id) return
    menuFocusRef.current = null
    btnRef.current?.focus()
  }, [menuFocusRef, w.id, w.status])

  useEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const first = menu?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
      ?? menu?.querySelector<HTMLElement>('[role="menuitem"]')
    first?.focus()
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return
      setPos(null)
    }
    const onWindow = () => setPos(null)
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('resize', onWindow)
    window.addEventListener('scroll', onWindow, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('resize', onWindow)
      window.removeEventListener('scroll', onWindow, true)
    }
  }, [open])

  const toggle = () => {
    if (open) { setPos(null); return }
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const width = 236
    setPos({
      top: Math.round(r.bottom + 4),
      left: Math.round(Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8)),
    })
  }
  const close = (refocus: boolean) => {
    setPos(null)
    if (refocus) btnRef.current?.focus()
  }
  const choose = (s: WoStatus, disabled: boolean) => {
    if (disabled) return
    close(true)
    onMove(s)
  }

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const els = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const i = els.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? els.length - 1
        : e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length
      els[next]?.focus()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.key === 'Tab') {
      close(false)
    }
  }

  return (
    <span className="ck-stretch-aside wov-menu">
      <button
        ref={btnRef}
        type="button"
        className="wov-menu-btn"
        aria-label={`Move work order ${n}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            toggle()
          }
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="12.5" cy="8" r="1.4" /></svg>
      </button>
      {pos && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={`Move WO #${n}`}
          className="wov-menu-pop"
          style={{ top: pos.top, left: pos.left }}
          onKeyDown={onMenuKey}
        >
          {items.map(({ s, current, gate }) => {
            const disabled = current || gate != null
            const reasonId = gate ? `${menuId}-${s}` : undefined
            return (
              <div
                key={s}
                role="menuitem"
                tabIndex={-1}
                className={'wov-menu-item' + (current ? ' is-current' : '')}
                aria-disabled={disabled || undefined}
                aria-describedby={reasonId}
                onClick={() => choose(s, disabled)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    choose(s, disabled)
                  }
                }}
              >
                <span className="wov-menu-label">Move to {WO_LABEL[s]}</span>
                {gate && <span id={reasonId} className="wov-menu-why">{gate}</span>}
              </div>
            )
          })}
        </div>
      )}
    </span>
  )
}
