import { useId, useRef, type CSSProperties } from 'react'
import { useHotkey } from '../../cockpit/hooks'
import { Icon } from './Icon'

type SearchFieldProps = {
  value: string
  onChange: (v: string) => void
  label: string
  placeholder: string
  shortcut?: string | null
  id?: string
  width?: number
}

/**
 * Búsqueda de 36 px: label sr-only, lupa de 18 px, "Clear search", la tecla
 * `shortcut` ('/' por defecto) la enfoca y Esc la limpia.
 */
export function SearchField({
  value, onChange, label, placeholder, shortcut = '/', id, width = 280,
}: SearchFieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const ref = useRef<HTMLInputElement>(null)

  useHotkey(shortcut ?? '/', (e) => {
    // Con un diálogo o drawer abierto, la tecla no saca el foco de ahí.
    const active = document.activeElement
    if (active instanceof Element && active.closest('[role="dialog"], [role="alertdialog"]')) return
    if (document.querySelector('[aria-modal="true"]')) return
    e.preventDefault()
    ref.current?.focus()
    ref.current?.select()
  }, shortcut != null)

  return (
    <div className="ck-search" style={{ '--ck-search-w': `${width}px` } as CSSProperties}>
      <label htmlFor={inputId} className="sr-only">{label}</label>
      <Icon name="search" size={18} className="ck-search-ico" />
      <input
        ref={ref}
        id={inputId}
        type="search"
        className="ck-search-input"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            e.stopPropagation()
            onChange('')
          }
        }}
      />
      {value ? (
        <button
          type="button"
          className="ck-search-clear"
          aria-label="Clear search"
          onClick={() => { onChange(''); ref.current?.focus() }}
        >
          <Icon name="x" size={16} />
        </button>
      ) : shortcut ? (
        <kbd className="ck-kbd" aria-hidden="true">{shortcut}</kbd>
      ) : null}
    </div>
  )
}
