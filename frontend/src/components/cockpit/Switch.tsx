import { useId } from 'react'

type SwitchProps = {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

/** role="switch" + aria-checked, con label visible al lado. Encendido = tinta. */
export function Switch({ checked, onChange, label, description, disabled }: SwitchProps) {
  const id = useId()
  const descId = useId()
  return (
    <div className="ck-switch-row">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? descId : undefined}
        className="ck-switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="ck-switch-knob" aria-hidden="true" />
      </button>
      <span className="ck-switch-text">
        <label htmlFor={id} className="ck-switch-label">{label}</label>
        {description && <span id={descId} className="ck-switch-desc">{description}</span>}
      </span>
    </div>
  )
}
