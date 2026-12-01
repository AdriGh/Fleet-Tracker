// Control segmentado = radiogroup accesible (spec §7.3): role=radiogroup/radio,
// roving tabindex (un solo Tab entra al grupo), ←→↑↓ Home End mueven la selección
// (la selección sigue al foco) y saltean las opciones deshabilitadas.
// Visual: track surface-2 + borde line; elegida = placa blanca, label ink, tick inferior
// 2 px brand (nunca relleno rojo). sm = 36 px de alto, md = 44 px (táctil).
// Uso:
//   const [v, setV] = useState<'full' | 'reduced'>('full')
//   <Segmented value={v} onChange={setV} label="Motion effects" size="sm"
//     options={[{ value: 'full', label: 'On' }, { value: 'reduced', label: 'Reduced' }]} />
//   // label accesible distinto del visible:
//   options={[{ value: '2', label: <><span aria-hidden="true">2</span><span className="sr-only">2 · Check</span></> }]}
//   // opción en otro idioma: { value: 'es', label: 'Español', lang: 'es' }
// Ancho: inline por defecto; className="w-full" reparte el ancho entre las opciones.
import { useRef, type KeyboardEvent, type ReactNode } from 'react'

type Option<T extends string> = { value: T; label: ReactNode; lang?: string; disabled?: boolean }

export function Segmented<T extends string>({
  value,
  onChange,
  label,
  options,
  size = 'md',
  className = '',
}: {
  value: T
  // Propiedad (no método): así `onChange={setX}` con un setter de useState infiere T bien.
  // Con la forma método `onChange(v: T): void` el parámetro es bivariante y T cae a `string`.
  onChange: (v: T) => void
  label: string
  options: Array<Option<T>>
  size?: 'sm' | 'md'
  className?: string
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0)
  const selected = options.findIndex((o) => o.value === value && !o.disabled)
  const tabStop = selected >= 0 ? selected : (enabled[0] ?? -1)

  const move = (from: number, key: string) => {
    if (!enabled.length) return
    const pos = enabled.indexOf(from)
    let next: number
    if (key === 'Home') next = enabled[0]
    else if (key === 'End') next = enabled[enabled.length - 1]
    else if (key === 'ArrowRight' || key === 'ArrowDown')
      next = enabled[pos < 0 ? 0 : (pos + 1) % enabled.length]
    else next = enabled[pos < 0 ? enabled.length - 1 : (pos - 1 + enabled.length) % enabled.length]
    const opt = options[next]
    if (opt.value !== value) onChange(opt.value)
    refs.current[next]?.focus()
  }

  const onKeyDown = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault()
      move(i, e.key)
    }
  }

  const sm = size === 'sm'
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`inline-flex items-stretch gap-[2px] rounded-btn border border-line bg-surface-2 p-[3px] ${className}`}
    >
      {options.map((o, i) => {
        const checked = o.value === value
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={o.disabled}
            tabIndex={i === tabStop ? 0 : -1}
            lang={o.lang}
            onClick={() => {
              if (!o.disabled && !checked) onChange(o.value)
            }}
            onKeyDown={onKeyDown(i)}
            className={`relative inline-flex flex-1 items-center justify-center whitespace-nowrap rounded-[8px] font-medium transition-[color,background-color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
              sm ? 'min-h-[28px] px-2.5 text-ui' : 'min-h-9 px-3.5 text-small'
            } ${checked ? 'bg-surface text-ink shadow-plate' : 'text-muted enabled:hover:text-ink'}`}
          >
            {o.label}
            {checked && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[2px] left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-brand"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

export default Segmented
