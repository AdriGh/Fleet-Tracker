import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { reeferCommand, setReeferSetpoint, type ReeferUnit } from '../../api'
import { Btn, ConfirmDialog, Segmented, Switch } from '../../components/cockpit'
import { notifyErr, notifyOk } from '../../toast'
import { fmtSetpoint } from './model'

const ARM_MS = 60_000
const SP_MIN = -30
const SP_MAX = 90
const MODES = ['Continuous', 'Start-Stop'] as const
type Mode = (typeof MODES)[number]
type Pending = { kind: 'setpoint'; value: number } | { kind: 'mode'; mode: Mode } | { kind: 'defrost' }

const BODY = 'The reefer applies it on its next check-in. Readings here change only after the unit reports back.'

const modeOf = (raw: string): Mode | '' => (MODES as readonly string[]).includes(raw) ? (raw as Mode) : ''
const spText = (v: number | null) => (v == null ? '' : String(v))

/**
 * Control remoto seguro por defecto (§3.3): disclosure cerrado, switch para
 * armar (apagado al entrar), revisar y confirmar. Se desarma solo a los 60 s
 * sin actividad dentro de la sección, al enviar un comando, al cerrar el
 * disclosure, al colapsar la fila o al cambiar de unidad (se desmonta).
 * Nunca ofrece encender ni apagar.
 */
export function RemoteControl({ unit: u, simulator }: { unit: ReeferUnit; simulator: boolean }) {
  const qc = useQueryClient()
  const bodyId = useId()
  const spId = useId()
  const spErrId = useId()
  const [open, setOpen] = useState(false)
  const [armed, setArmed] = useState(false)
  const currentMode = modeOf(u.run_mode || '')
  const [draft, setDraft] = useState(() => spText(u.setpoint_f))
  const [mode, setMode] = useState<Mode | ''>(currentMode)
  const [confirm, setConfirm] = useState<Pending | null>(null)
  const [sent, setSent] = useState(0)
  const switchBox = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)

  // Al armar o desarmar, los borradores vuelven a los valores actuales.
  const [prevArmed, setPrevArmed] = useState(armed)
  if (prevArmed !== armed) {
    setPrevArmed(armed)
    setDraft(spText(u.setpoint_f))
    setMode(currentMode)
  }

  // Auto-desarme: 60 s sin actividad; en pausa mientras hay una confirmación.
  const schedule = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setArmed(false), ARM_MS)
  }, [])
  useEffect(() => {
    if (!armed || confirm) return
    schedule()
    return () => window.clearTimeout(timer.current)
  }, [armed, confirm, schedule])
  const onActivity = () => {
    if (armed && !confirm) schedule()
  }

  // Después de enviar, los controles quedan deshabilitados: el foco va al switch.
  useEffect(() => {
    if (sent > 0) switchBox.current?.querySelector<HTMLElement>('[role="switch"]')?.focus()
  }, [sent])

  // Desarmado, los controles muestran los valores que reportó la unidad (que
  // pueden cambiar después de un envío), no el último borrador.
  const shownDraft = armed ? draft : spText(u.setpoint_f)
  const shownMode = armed ? mode : currentMode

  const current = u.setpoint_f
  const value = draft.trim() === '' ? NaN : Number(draft)
  const spValid = Number.isFinite(value) && value >= SP_MIN && value <= SP_MAX
  const spChanged = spValid && value !== current
  const step = (delta: number) => {
    const base = Number.isFinite(value) ? value : (current ?? 0)
    setDraft(String(Math.min(SP_MAX, Math.max(SP_MIN, Math.round((base + delta) * 10) / 10))))
  }

  const send = async () => {
    const c = confirm
    if (!c) return
    try {
      if (c.kind === 'setpoint') await setReeferSetpoint(u.id, c.value)
      else if (c.kind === 'mode') await reeferCommand(u.id, { command: 'mode', mode: c.mode })
      else await reeferCommand(u.id, { command: 'defrost' })
      notifyOk(`Command sent to ${u.unit}. Waiting for the unit to report back.`)
      void qc.invalidateQueries({ queryKey: ['reefer'] })
      setConfirm(null)
      setArmed(false)
      setSent((n) => n + 1)
    } catch {
      // Sin el detail del back: sus errores de comando nombran al proveedor
      // OEM, y la UI nunca muestra marcas (§1.3), igual que en el éxito.
      notifyErr('Command not sent')
      setConfirm(null)
    }
  }

  const title = !confirm ? ''
    : confirm.kind === 'setpoint' ? `Send setpoint to ${u.unit}?`
      : confirm.kind === 'mode' ? `Switch ${u.unit} to ${confirm.mode}?`
        : `Start a defrost cycle on ${u.unit}?`
  const details = !confirm ? undefined
    : confirm.kind === 'setpoint' ? [{ label: 'Setpoint', before: fmtSetpoint(current), after: fmtSetpoint(confirm.value) }]
      : confirm.kind === 'mode' ? [{ label: 'Mode', before: u.run_mode || '—', after: confirm.mode }]
        : undefined
  const confirmLabel = !confirm ? ''
    : confirm.kind === 'setpoint' ? 'Send setpoint'
      : confirm.kind === 'mode' ? 'Send mode change' : 'Start defrost'

  const showSpError = armed && !spValid

  return (
    <div
      className="cc-remote"
      onPointerDown={onActivity}
      onPointerMove={onActivity}
      onKeyDown={onActivity}
      onFocus={onActivity}
    >
      <button
        type="button"
        className="cc-remote-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          if (open) setArmed(false)
          setOpen(!open)
        }}
      >
        {/* Chevron local: el set de íconos compartido no lo trae. */}
        <svg className={'fx-ico cc-remote-chev' + (open ? ' is-open' : '')} viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
        <span className="cc-remote-title">Remote control</span>
        <span className="cc-remote-sub">Available on this unit</span>
      </button>

      <div id={bodyId} className="cc-remote-body" hidden={!open}>
        {open && (
          <>
            <div ref={switchBox}>
              <Switch
                checked={armed}
                onChange={setArmed}
                label="Arm remote control"
                description="Off by default. Disarms after 60 s without activity."
              />
            </div>
            {simulator && <p className="cc-remote-note">Simulator: commands only change simulated values.</p>}

            <div className="cc-remote-group">
              <label className="ck-label" htmlFor={spId}>Setpoint</label>
              <div className="cc-remote-row">
                <div className="cc-stepper">
                  <Btn size="sm" disabled={!armed} aria-label="Decrease setpoint by 1°F"
                    onClick={() => step(-1)}>−1</Btn>
                  <span className="cc-stepper-field">
                    <input
                      id={spId}
                      className="cc-stepper-input"
                      type="number"
                      inputMode="decimal"
                      min={SP_MIN}
                      max={SP_MAX}
                      step="any"
                      value={shownDraft}
                      disabled={!armed}
                      aria-invalid={showSpError || undefined}
                      aria-describedby={showSpError ? spErrId : undefined}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <span className="cc-stepper-unit" aria-hidden="true">°F</span>
                  </span>
                  <Btn size="sm" disabled={!armed} aria-label="Increase setpoint by 1°F"
                    onClick={() => step(1)}>+1</Btn>
                </div>
                <Btn kind="ink" size="sm" disabled={!armed || !spChanged}
                  onClick={() => setConfirm({ kind: 'setpoint', value })}>
                  Review setpoint…
                </Btn>
              </div>
              {showSpError && (
                <p id={spErrId} className="cc-remote-err" role="alert">Setpoint must be between −30°F and 90°F.</p>
              )}
            </div>

            <div className="cc-remote-group">
              <span className="ck-label">Mode</span>
              <div className="cc-remote-row">
                <Segmented<Mode | ''>
                  size="sm"
                  label="Run mode"
                  value={shownMode}
                  onChange={setMode}
                  options={MODES.map((m) => ({
                    value: m,
                    label: m === currentMode ? `${m} · current` : m,
                    disabled: !armed,
                  }))}
                />
                <Btn kind="ink" size="sm" disabled={!armed || mode === '' || mode === currentMode}
                  onClick={() => { if (mode) setConfirm({ kind: 'mode', mode }) }}>
                  Review mode…
                </Btn>
              </div>
            </div>

            <div className="cc-remote-group">
              <span className="ck-label">Defrost</span>
              <div className="cc-remote-row">
                <Btn size="sm" disabled={!armed}
                  onClick={() => setConfirm({ kind: 'defrost' })}>
                  Start defrost…
                </Btn>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirm != null}
        title={title}
        body={BODY}
        details={details}
        confirmLabel={confirmLabel}
        tone="danger"
        onConfirm={send}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
