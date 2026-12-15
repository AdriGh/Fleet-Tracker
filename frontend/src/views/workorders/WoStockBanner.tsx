// Banner de decisión de stock bajo una línea de parte sin stock suficiente.
// Dos salidas reales: comprar (QuickBuy → PO, con el CreatePoModal de
// Purchasing, que se abre dentro del drawer gracias al ModalHost) o cambiar
// por una alternativa en stock. El stock se consume recién al facturar.
// Restyle fusión: aspecto de fx-note--warn (ámbar = esperando), en
// workorders.css bajo .wov-drawer.
import { useRef, useState } from 'react'
import type { Part } from '../../api'
import { Btn, Icon } from '../../components/cockpit'
import { fmtMoney } from '../../cockpit/format'
import { CreatePoModal } from '../PurchaseOrdersPage'

export function WoStockBanner({ part, alt, need, onSwap, onBought, onRequest, readOnly = false }: {
  part: Part
  alt: Part | null
  need: number
  onSwap: (alt: Part) => Promise<void>
  onBought: () => void
  onRequest: () => Promise<void>
  /** Drawer sin maint.edit: se informa el faltante, sin comprar, cambiar ni pedir. */
  readOnly?: boolean
}) {
  const [buyOpen, setBuyOpen] = useState(false)
  const [ordered, setOrdered] = useState(false)
  const [requested, setRequested] = useState(false)
  const [swapping, setSwapping] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const oh = part.on_hand || 0
  // Al cerrar la Modal de compra, o cuando el botón que tenía el foco
  // desaparece (ordenado / pedido), el foco vuelve a algo de este banner.
  const refocus = (sel: string) => requestAnimationFrame(() => {
    rootRef.current?.querySelector<HTMLElement>(sel)?.focus()
  })

  if (ordered) {
    return (
      <div className="wo-stock-banner is-ordered" ref={rootRef}>
        <div className="wsb-alert wsb-done" tabIndex={-1}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round"><path d="m20 6-11 11-5-5" /></svg>
          <span>
            <strong>Ordered.</strong> A purchase order was created for{' '}
            {part.part_number}. It restocks when the PO is received.
          </span>
        </div>
      </div>
    )
  }

  if (requested) {
    return (
      <div className="wo-stock-banner is-requested" ref={rootRef}>
        <div className="wsb-alert wsb-done" tabIndex={-1}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round"><path d="m20 6-11 11-5-5" /></svg>
          <span>
            <strong>Queued as a parts request.</strong> Bundle it into a PO in{' '}
            <strong>Purchasing</strong>.
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="wo-stock-banner" ref={rootRef}>
      <div className="wsb-head">
        <span className="wsb-thumb">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none"
            stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M12 2 3 7v10l9 5 9-5V7z" /><path d="M3 7l9 5 9-5M12 12v10" />
          </svg>
        </span>
        <span className="wsb-title">
          <strong>{part.description || part.part_number}</strong>
          <span className="wsb-sub mono">
            {part.part_number}{part.vendor_name ? ` · ${part.vendor_name}` : ''}
            {' · qty '}{need}
          </span>
        </span>
        <span className="wsb-price">
          <span className="mono">{fmtMoney(part.cost)}</span>
          <span className="wsb-out">OUT</span>
        </span>
      </div>

      <div className="wsb-decide">
        <div className="wsb-alert">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M10.3 3.5 1.8 18a1.5 1.5 0 0 0 1.3 2.2h17.8A1.5 1.5 0 0 0 22.2 18L13.7 3.5a1.5 1.5 0 0 0-2.6 0z" />
            <path d="M12 9v4M12 17h.01" />
          </svg>
          <span>
            <strong>{oh} of {need} in stock.</strong>
            {!readOnly && <>{' '}<span className="muted">How do you want to fill it?</span></>}
          </span>
        </div>

        {!readOnly && (<>
          <div className="wsb-tiles">
            <div className="wsb-tile">
              <span className="wsb-tile-label">Order new</span>
              <span className="wsb-tile-price mono">{fmtMoney(part.cost)}</span>
              <span className="wsb-tile-meta mono">
                {part.vendor_name || 'vendor'} · restock
              </span>
              <Btn size="sm" className="wsb-buy"
                onClick={() => setBuyOpen(true)}>QuickBuy</Btn>
            </div>

            {alt ? (
              <div className="wsb-tile is-alt">
                <span className="wsb-tile-label ok">In stock now</span>
                <span className="wsb-tile-price mono ok">{fmtMoney(alt.cost)}</span>
                <span className="wsb-tile-meta mono">
                  {alt.part_number} · {alt.on_hand} on hand
                </span>
                <Btn size="sm" className="wsb-swap" loading={swapping}
                  onClick={async () => {
                    setSwapping(true)
                    try { await onSwap(alt) } finally { setSwapping(false) }
                  }}>
                  Swap
                </Btn>
              </div>
            ) : (
              <div className="wsb-tile is-empty">
                <span className="wsb-tile-meta mono">
                  No in-stock alternative in {part.category || 'this category'}.
                  Order it, or queue a request below.
                </span>
              </div>
            )}
          </div>
          <button type="button" className="fx-link wsb-fallback" disabled={requesting}
            onClick={async () => {
              setRequesting(true)
              try { await onRequest(); setRequested(true); refocus('.wsb-done') }
              finally { setRequesting(false) }
            }}>
            {requesting ? 'Requesting…' : (
              <>or create a parts request <Icon name="arrowRight" size={16} /></>
            )}
          </button>
        </>)}
      </div>

      {buyOpen && (
        <CreatePoModal quickPart={part}
          onClose={() => { setBuyOpen(false); refocus('.wsb-buy') }}
          onCreated={() => { setBuyOpen(false); setOrdered(true); onBought(); refocus('.wsb-done') }} />
      )}
    </div>
  )
}
