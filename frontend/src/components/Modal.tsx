import {
  useContext, useEffect, useId, useRef, type CSSProperties, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ModalHostContext } from '../cockpit/modalHost'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  width?: number
  // Ocupa (casi) todo el alto de la página, con el cuerpo scrolleable.
  fullHeight?: boolean
  // Se suma a .modal-backdrop (p. ej. 'ck-scope wov-create').
  className?: string
  // Default 'dialog'; ConfirmDialog usa 'alertdialog'.
  role?: 'dialog' | 'alertdialog'
  // id para aria-describedby.
  describedBy?: string
  // Nombre de la X para el lector de pantalla (default 'Close'). Un diálogo
  // cuyo botón principal ya dice "Close …" la llama distinto.
  closeLabel?: string
}

export default function Modal(
  { title, onClose, children, width, fullHeight, className, role, describedBy, closeLabel }: Props,
) {
  const titleId = useId()
  // El clic en el fondo cierra solo si también empezó en el fondo: soltar
  // afuera una selección de texto hecha adentro no cierra (ni borra lo escrito).
  const downOnBackdrop = useRef(false)
  // Dentro de un drawer de vaul (ModalHost), la Modal vive en Drawer.Content
  // y se anota para que el drawer bloquee su propio Esc y el clic afuera.
  const host = useContext(ModalHostContext)
  useEffect(() => {
    if (!host) return
    return host.register()
  }, [host])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // El ancho viaja como variable CSS para que el estilo lo limite por
  // viewport (min(px, 94vw)) — así es fluido, no una caja fija en px.
  const style = { '--modal-max': `${width ?? 720}px` } as CSSProperties

  // Portal a <body>: si un ancestro tiene transform/filter (p. ej. la
  // animación de entrada de .page), capturaría el position:fixed del
  // backdrop y el modal saldría cortado. Desde body es inmune.
  // Con ModalHost, el portal va al contenedor del host (o nada, si todavía
  // no hay contenedor).
  const target = host ? host.container : document.body
  if (!target) return null
  return createPortal(
    <div
      className={'modal-backdrop' + (className ? ' ' + className : '')}
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => {
        const fromBackdrop = downOnBackdrop.current && e.target === e.currentTarget
        downOnBackdrop.current = false
        if (fromBackdrop) onClose()
      }}
    >
      <div
        className={`modal${fullHeight ? ' is-tall' : ''}`}
        style={style}
        role={role ?? 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="modal-x" onClick={onClose} aria-label={closeLabel ?? 'Close'}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    target,
  )
}
