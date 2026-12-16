// "Redact" de una foto (fase 2 de la fusión DVIR + walkaround, solo admin):
// borra el archivo para siempre y deja la lápida con quién, cuándo y por
// qué. Sirve para una foto subida por error (una cara, un documento
// personal), también si es parte de un DVIR firmado. El motivo es
// obligatorio y se ve en el DVIR; los errores del backend (400, 409, 503)
// se muestran tal cual.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { errorStatus, redactEvidencePhoto, REDACT_REASON_MAX, type EvidencePhoto } from '../api'
import { fmtServerDate } from '../cockpit/time'
import Modal from './Modal'
import { Btn } from './cockpit'
import '../styles/dvir-f2.css'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const noop = () => {}

/** El motivo como lo guarda el backend: sin espacios de más. */
const clean = (s: string) => s.trim().replace(/\s+/g, ' ')

export function RedactPhotoDialog({ photo, adminName, onDone, onStale, onClose, fallbackFocus }: {
  photo: EvidencePhoto
  /** Quién lo hace (va en el texto de la lápida que se anticipa). */
  adminName: string
  /** Después del 200; el diálogo sigue ocupado hasta que quien lo abrió lo cierra. */
  onDone: (redacted: EvidencePhoto) => void | Promise<void>
  /** Un 409 (la foto ya se quitó o cambió): quien abrió refresca su lista. */
  onStale?: () => void
  onClose: () => void
  /** Dónde va el foco al cerrar si quien abrió el diálogo ya no está. */
  fallbackFocus?: () => HTMLElement | null
}) {
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLFormElement>(null)
  const fallbackRef = useRef(fallbackFocus)
  useEffect(() => { fallbackRef.current = fallbackFocus }, [fallbackFocus])
  const uid = useId()
  const id = (s: string) => `${uid}-${s}`

  const length = clean(reason).length
  const missing = length === 0
  const over = length > REDACT_REASON_MAX

  // Foco en el motivo, Tab atrapado en el diálogo y, al cerrar, el foco
  // vuelve a quien lo abrió (o al respaldo).
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const modal = rootRef.current?.closest<HTMLElement>('.modal') ?? null
    modal?.querySelector<HTMLElement>('textarea')?.focus()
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
    return () => {
      document.removeEventListener('keydown', onKey)
      window.setTimeout(() => {
        if (opener && opener.isConnected) opener.focus()
        else fallbackRef.current?.()?.focus()
      }, 0)
    }
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setTried(true)
    setError(null)
    if (missing || over) {
      rootRef.current?.querySelector<HTMLElement>('textarea')?.focus()
      return
    }
    setBusy(true)
    let done: EvidencePhoto
    try {
      done = await redactEvidencePhoto(photo.id, clean(reason))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setBusy(false)
      if (errorStatus(err) === 409) onStale?.()
      return
    }
    try {
      await onDone(done)
    } catch {
      // La foto ya se quitó; lo que falló es refrescar la lista.
      setError('The photo was redacted, but the list didn’t refresh. Close this and reload the page.')
      setBusy(false)
    }
  }

  const reasonError = !tried ? null
    : missing ? 'Add a reason: why is this photo being removed?'
      : over ? `The reason is too long (max ${REDACT_REASON_MAX} characters).` : null
  const when = new Date().toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })

  return (
    <Modal title="Redact this photo" className="fx-modal dvr-modal" width={520}
      onClose={busy ? noop : onClose} describedBy={id('what')}>
      <form ref={rootRef} className="dvr-dialog" onSubmit={submit} noValidate>
        <div className="dvr-target">
          <span className="dvr-target-unit">{photo.unit ? `Unit ${photo.unit}` : 'Photo'}</span>
          <span className="dvr-target-name">{photo.note || photo.filename}</span>
          <span className="dvr-target-sub">
            Uploaded {fmtServerDate(photo.uploaded_at)}
            {photo.locked ? ' · part of a signed DVIR' : ''}
          </span>
        </div>
        <p className="dvr-what" id={id('what')}>
          The file is deleted for good: nobody can see it again. The record
          keeps who removed it, when and why.
        </p>

        <div className="fx-field">
          <label className="fx-field-label" htmlFor={id('reason')}>Reason (required)</label>
          <textarea id={id('reason')} className="fx-textarea" rows={3}
            maxLength={REDACT_REASON_MAX}
            value={reason} disabled={busy} aria-required="true"
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={[id('help'), reasonError ? id('reason-err') : '', id('count')].filter(Boolean).join(' ')}
            onChange={(e) => setReason(e.target.value)} />
          <div className="dvr-note-foot">
            <span className="fx-field-help" id={id('help')}>
              The DVIR shows: &ldquo;Photo removed by {adminName} on {when}:
              {' '}{clean(reason) || 'your reason'}&rdquo;.
            </span>
            <span className={`dvr-counter${over ? ' is-over' : ''}`} id={id('count')}>
              {length} / {REDACT_REASON_MAX}
            </span>
          </div>
          {reasonError && <span className="fx-field-error" id={id('reason-err')}>{reasonError}</span>}
        </div>

        {error && <p className="dvr-error" role="alert">{error}</p>}

        <div className="dvr-dialog-actions">
          <Btn className="dvr-t44" disabled={busy} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" kind="danger" className="dvr-t44" loading={busy}>
            Redact photo
          </Btn>
        </div>
      </form>
    </Modal>
  )
}
