// Cerrar (con resolución y nota) o reabrir (con nota) defectos de la app.
// Sirve para un grupo de re-reportes, para "Close all for this unit" y para
// deshacer un cierre. La nota es obligatoria; los errores del backend (400,
// 404, 409) se ven tal cual. Si otra persona cambió algo al mismo tiempo
// (`skipped`), avisa. El diálogo se cierra apenas responde el servidor: la
// lista cambia en el momento y las recargas siguen de fondo.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { closeDefects, reopenDefects, type DefectResolution } from '../../api'
import { RESOLUTIONS, invalidateDefectQueries, resolutionLabel } from '../../appDefects'
import { notifyOk, notifyWarn } from '../../toast'
import Modal from '../Modal'
import { Btn } from '../cockpit'
import { applyClosed, applyReopened } from './defectCache'
import type { DefectChange } from './defectChange'
import '../../styles/defects-app.css'

const NOTE_MAX = 2000
const SHOWN_LINES = 6
const SHOWN_ALSO = 3
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const NOTE_HELP: Record<DefectResolution | '', string> = {
  '': 'The work order number or what was done.',
  repaired: 'The work order number or what was done.',
  not_needed: 'What was checked, and why no repair is needed.',
  duplicate: 'Which report it repeats, or where it’s already handled.',
}

const noop = () => {}

/** El texto del error para la persona: sin red, uno claro; del backend, tal cual. */
function errorText(err: unknown): string {
  // fetch sin red falla con TypeError ("Failed to fetch"): no dice nada útil.
  if (err instanceof TypeError) return 'Couldn’t reach Rigsmith. Check your connection and try again.'
  return err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.'
}

export function DefectChangeDialog({ change, onClose, fallbackFocus }: {
  change: DefectChange
  onClose: () => void
  /** Dónde va el foco cuando el botón que abrió el diálogo ya no está (el grupo se cerró). */
  fallbackFocus?: () => HTMLElement | null
}) {
  const qc = useQueryClient()
  const isClose = change.mode === 'close'
  const [resolution, setResolution] = useState<DefectResolution | ''>('')
  const [note, setNote] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLFormElement>(null)
  const fallbackRef = useRef(fallbackFocus)
  useEffect(() => { fallbackRef.current = fallbackFocus }, [fallbackFocus])
  // Quien abrió el diálogo, tomado una sola vez (antes de que el foco entre).
  const [opener] = useState<HTMLElement | null>(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null)
  // Después de un cambio hecho, el foco va al respaldo: el botón que lo abrió sale de la lista.
  const done = useRef(false)
  // Un intento anterior pudo haber entrado aunque fallara la respuesta.
  const failedBefore = useRef(false)
  const restoreTimer = useRef<number | null>(null)
  const uid = useId()
  const id = (s: string) => `${uid}-${s}`

  const resMissing = isClose && !resolution
  const noteMissing = !note.trim()

  // Foco inicial en el primer control, Tab atrapado en el diálogo y, al
  // cerrar, el foco vuelve a quien lo abrió (o al respaldo).
  useEffect(() => {
    // En desarrollo (StrictMode) el efecto corre dos veces: la vuelta del foco
    // que agendó el primer desmontaje no tiene que pasar.
    if (restoreTimer.current !== null) {
      window.clearTimeout(restoreTimer.current)
      restoreTimer.current = null
    }
    const modal = rootRef.current?.closest<HTMLElement>('.modal') ?? null
    modal?.querySelector<HTMLElement>(isClose ? 'input[type="radio"]' : 'textarea')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !modal) return
      const items = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((el) => !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked
          && modal.querySelector(`input[type="radio"][name="${el.name}"]:checked`)))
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
      // Después de pintar la lista nueva.
      restoreTimer.current = window.setTimeout(() => {
        restoreTimer.current = null
        requestAnimationFrame(() => {
          if (!done.current && opener && opener.isConnected) opener.focus()
          else (fallbackRef.current?.() ?? (opener?.isConnected ? opener : null))?.focus()
        })
      }, 0)
    }
  }, [isClose, opener])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setTried(true)
    setError(null)
    if (resMissing || noteMissing) {
      const modal = rootRef.current
      const target = resMissing
        ? modal?.querySelector<HTMLElement>('input[type="radio"]')
        : modal?.querySelector<HTMLElement>('textarea')
      target?.focus()
      return
    }
    setBusy(true)
    const what = change.lines.length === 1 ? change.lines[0] : `${change.lines.length} defects`
    try {
      if (isClose) {
        const r = await closeDefects(change.ids, resolution as DefectResolution, note.trim())
        await applyClosed(qc, change.groups, r)
        if (r.closed.length > 0) notifyOk(`Closed: ${resolutionLabel(r.resolution)}`, `${change.unit} · ${what}`)
        warnSkipped(r.skipped.length, r.closed.length, 'closed', failedBefore.current)
      } else {
        const r = await reopenDefects(change.ids, note.trim())
        await applyReopened(qc, r)
        if (r.reopened.length > 0) notifyOk('Reopened', `${change.unit} · ${what}`)
        warnSkipped(r.skipped.length, r.reopened.length, 'reopened', failedBefore.current)
      }
      done.current = true
      onClose()
      // El resto (Fleet, el perfil, la tarjeta del Dashboard…) se recarga de fondo.
      void invalidateDefectQueries(qc)
    } catch (err) {
      // Una tanda pudo haber entrado: se refresca igual.
      failedBefore.current = true
      setError(errorText(err))
      void invalidateDefectQueries(qc)
      setBusy(false)
      // Si el foco quedó fuera del diálogo, vuelve al botón de enviar.
      requestAnimationFrame(() => {
        const form = rootRef.current
        if (form && !form.contains(document.activeElement)) {
          form.querySelector<HTMLElement>('button[type="submit"]')?.focus()
        }
      })
    }
  }

  const noteError = tried && noteMissing
    ? (isClose ? 'Add a note: the WO number or what was done.' : 'Add a note: why it’s being reopened.')
    : null
  const resError = tried && resMissing ? 'Pick how it was resolved.' : null
  const shown = change.lines.slice(0, SHOWN_LINES)
  const more = change.lines.length - shown.length
  const many = change.lines.length > 1
  const also = !many ? (change.also ?? []) : []

  const title = !isClose ? 'Reopen defect'
    : change.scope === 'unit' ? `Close all for ${change.unit}` : 'Close defect'
  const submitLabel = !isClose ? 'Reopen'
    : many ? `Close ${change.lines.length} defects` : 'Close defect'

  return (
    <Modal title={title} className="fx-modal dfa-modal" width={520} onClose={busy ? noop : onClose}
      describedBy={id('target')} closeLabel="Cancel">
      <form ref={rootRef} className="dfa-dialog" onSubmit={submit} noValidate>
        <div className="dfa-target" id={id('target')}>
          <span className="dfa-target-unit">{change.unit}</span>
          <ul className="dfa-target-list">
            {shown.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
          {more > 0 && <span className="dfa-target-more">and {more} more</span>}
          {also.length > 0 && (
            <span className="dfa-target-more">
              Also reported: {also.slice(0, SHOWN_ALSO).join('; ')}
              {also.length > SHOWN_ALSO ? `; and ${also.length - SHOWN_ALSO} more` : ''}
            </span>
          )}
          {change.reports > change.lines.length && (
            <span className="dfa-target-more">
              {isClose
                ? `${change.reports} reports in all. Every report is closed together.`
                : `${change.reports} reports in all. Every report of this close comes back.`}
            </span>
          )}
          {change.partial && (
            <span className="dfa-target-more">
              Couldn&rsquo;t check for other reports of this defect. Only this
              one {isClose ? 'is closed' : 'comes back'}; the rest stay as they
              are in Defects.
            </span>
          )}
        </div>

        {isClose && (
          <fieldset className="dfa-choices" aria-invalid={resError ? true : undefined}
            aria-describedby={resError ? id('res-err') : undefined}>
            <legend className="fx-field-label">How was it resolved?</legend>
            {RESOLUTIONS.map((r) => (
              <label key={r.value} className="dfa-choice">
                {/* Nombre: solo la opción; la ayuda va como descripción. Mientras
                    se envía no se deshabilita (el foco se perdería): se ignora. */}
                <input type="radio" name={id('resolution')} value={r.value}
                  checked={resolution === r.value} aria-disabled={busy || undefined}
                  aria-labelledby={id(`label-${r.value}`)}
                  aria-describedby={id(`help-${r.value}`)}
                  onChange={() => { if (!busy) setResolution(r.value) }} />
                <span className="dfa-choice-label" id={id(`label-${r.value}`)}>{r.label}</span>
                <span className="dfa-choice-help" id={id(`help-${r.value}`)}>{r.help}</span>
              </label>
            ))}
            {resError && <span className="fx-field-error" id={id('res-err')}>{resError}</span>}
          </fieldset>
        )}

        <div className="fx-field">
          <label className="fx-field-label" htmlFor={id('note')}>Note (required)</label>
          <textarea id={id('note')} className="fx-textarea" rows={4} maxLength={NOTE_MAX}
            value={note} readOnly={busy} aria-required="true"
            aria-invalid={noteError ? true : undefined}
            aria-describedby={[id('help'), noteError ? id('note-err') : '', id('count')].filter(Boolean).join(' ')}
            onChange={(e) => setNote(e.target.value)} />
          <div className="dfa-note-foot">
            <span className="fx-field-help" id={id('help')}>
              {isClose ? NOTE_HELP[resolution] : 'Why it’s being reopened.'}
            </span>
            <span className="dfa-counter" id={id('count')}>
              {note.length.toLocaleString('en-US')} / {NOTE_MAX.toLocaleString('en-US')}
            </span>
          </div>
          {noteError && <span className="fx-field-error" id={id('note-err')}>{noteError}</span>}
        </div>

        {error && <p className="dfa-error" role="alert">{error}</p>}

        <div className="dfa-dialog-actions">
          <Btn disabled={busy} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" kind="ink" loading={busy}>{submitLabel}</Btn>
        </div>
      </form>
    </Modal>
  )
}

function warnSkipped(skipped: number, done: number, verb: 'closed' | 'reopened', failedBefore: boolean) {
  if (skipped === 0) return
  if (failedBefore) {
    // Lo saltado puede venir del intento que falló: no se culpa a nadie.
    if (done === 0) notifyWarn(`Already ${verb}`, 'Nothing else to change. The list is up to date now.')
    else {
      notifyWarn(`Some were already ${verb}`,
        `${skipped} ${skipped === 1 ? 'report was' : 'reports were'} already ${verb}. The list is up to date now.`)
    }
    return
  }
  if (done === 0) {
    notifyWarn('Nothing changed', `Someone else already ${verb} ${skipped === 1 ? 'it' : 'these'}. The list is up to date now.`)
  } else {
    notifyWarn('Someone else changed some of these',
      `${skipped} ${skipped === 1 ? 'report was' : 'reports were'} already ${verb} by someone else. The list is up to date now.`)
  }
}
