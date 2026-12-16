import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Modal from '../Modal'
import { Btn } from './Btn'

type ConfirmDialogProps = {
  open: boolean
  title: string
  body?: ReactNode
  details?: { label: string; before?: string; after: string }[]
  confirmLabel: string
  cancelLabel?: string
  tone?: 'neutral' | 'danger'
  busy?: boolean
  /** Clase extra del modal (opcional): p. ej. `dvx-modal`, que en la página
   * DVIR lleva los botones y el cierre a 44 px. */
  className?: string
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}

const ARM_MS = 500
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const noop = () => {}

/**
 * Confirmación (alertdialog). Foco inicial en Cancel, trampa de Tab, Esc
 * cancela (lo maneja Modal) y al cerrar devuelve el foco a quien lo abrió.
 * Confirmar ignora clics y Enter durante 500 ms y queda deshabilitado hasta
 * que la promesa se resuelve. Dentro de un WoDrawer, el ModalHost la monta
 * dentro del drawer. Estilo: modal fusionada (fx-modal) con botones Btn.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) return null
  return <ConfirmDialogOpen {...props} />
}

function ConfirmDialogOpen({
  title, body, details, confirmLabel, cancelLabel = 'Cancel', tone = 'neutral',
  busy = false, className, onConfirm, onCancel,
}: ConfirmDialogProps) {
  const bodyId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [armed, setArmed] = useState(false)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const modal = rootRef.current?.closest<HTMLElement>('.modal') ?? null
    modal?.querySelector<HTMLElement>('[data-ck-cancel]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !modal) return
      const items = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !modal.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !modal.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const arm = window.setTimeout(() => setArmed(true), ARM_MS)
    return () => {
      window.clearTimeout(arm)
      document.removeEventListener('keydown', onKey)
      if (opener && opener.isConnected) opener.focus()
    }
  }, [])

  const locked = busy || pending
  const confirm = async () => {
    if (!armed || locked) return
    setPending(true)
    try {
      await onConfirm()
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal
      title={title}
      role="alertdialog"
      describedBy={body != null ? bodyId : undefined}
      className={className ? `fx-modal ${className}` : 'fx-modal'}
      width={440}
      onClose={locked ? noop : onCancel}
    >
      <div className="ck-confirm" ref={rootRef}>
        {body != null && <div id={bodyId} className="ck-confirm-body">{body}</div>}
        {details && details.length > 0 && (
          <table className="ck-confirm-details">
            <tbody>
              {details.map((d) => (
                <tr key={d.label}>
                  <th scope="row">{d.label}</th>
                  <td>
                    {d.before != null && (
                      <>
                        <span className="ck-confirm-before">{d.before}</span>
                        {' → '}
                      </>
                    )}
                    <span className={d.before != null ? 'ck-confirm-after' : undefined}>{d.after}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="ck-confirm-actions">
          <Btn data-ck-cancel="" disabled={locked} onClick={onCancel}>
            {cancelLabel}
          </Btn>
          <Btn kind={tone === 'danger' ? 'danger' : 'ink'} loading={locked} onClick={confirm}>
            {confirmLabel}
          </Btn>
        </div>
      </div>
    </Modal>
  )
}
