import { useId, useRef, type KeyboardEvent } from 'react'
import { fmtInt } from '../../cockpit/format'
import { useMediaQuery } from '../../cockpit/hooks'

type SegmentedOption<T extends string> = { value: T; label: string; count?: number; disabled?: boolean }

type SegmentedProps<T extends string> = {
  label: string
  options: SegmentedOption<T>[]
  value: T
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  selectBelow?: number
  className?: string
}

const KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

/**
 * Radiogroup segmentado con roving tabindex: ←/→/↑/↓, Home y End mueven y
 * seleccionan. La opción elegida va en bloque de tinta, con su conteo mono.
 * Con `selectBelow`, por debajo de ese ancho es un <select>.
 */
export function Segmented<T extends string>({
  label, options, value, onChange, size = 'md', selectBelow, className,
}: SegmentedProps<T>) {
  const narrow = useMediaQuery(selectBelow ? `(max-width: ${selectBelow}px)` : 'not all')
  const selectId = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  if (selectBelow && narrow) {
    return (
      <div className={'ck-seg-select' + (className ? ' ' + className : '')}>
        <label htmlFor={selectId} className="sr-only">{label}</label>
        <select
          id={selectId}
          className="ck-select"
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}{o.count != null ? ` (${fmtInt(o.count)})` : ''}
            </option>
          ))}
        </select>
      </div>
    )
  }

  const enabled = options.flatMap((o, i) => (o.disabled ? [] : [i]))
  const selected = options.findIndex((o) => o.value === value)
  // Sin selección válida, la primera opción habilitada recibe el Tab.
  const tabStop = selected >= 0 && !options[selected].disabled ? selected : (enabled[0] ?? -1)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!KEYS.has(e.key) || enabled.length === 0) return
    e.preventDefault()
    const at = enabled.indexOf(tabStop)
    const n = enabled.length
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? n - 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (at <= 0 ? n - 1 : at - 1)
          : (at < 0 || at >= n - 1 ? 0 : at + 1)
    const i = enabled[next]
    refs.current[i]?.focus()
    if (options[i].value !== value) onChange(options[i].value)
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`ck-seg${size === 'sm' ? ' ck-seg--sm' : ''}${className ? ' ' + className : ''}`}
      onKeyDown={onKeyDown}
    >
      {options.map((o, i) => {
        const sel = i === selected
        return (
          <button
            key={o.value}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={sel}
            tabIndex={i === tabStop ? 0 : -1}
            disabled={o.disabled}
            className="ck-seg-opt"
            onClick={() => { if (!sel) onChange(o.value) }}
          >
            <span className="ck-boldfix" data-text={o.label}>{o.label}</span>
            {o.count != null && <span className="ck-seg-count">{fmtInt(o.count)}</span>}
          </button>
        )
      })}
    </div>
  )
}
