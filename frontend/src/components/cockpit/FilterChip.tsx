import { fmtInt } from '../../cockpit/format'

type FilterChipProps = {
  label: string
  count?: number
  pressed: boolean
  onClick: () => void
  disabled?: boolean
}

/** Chip de filtro (toggle) de 32 px: aria-pressed; presionado = bloque de tinta. */
export function FilterChip({ label, count, pressed, onClick, disabled }: FilterChipProps) {
  return (
    <button type="button" className="ck-chip" aria-pressed={pressed} onClick={onClick} disabled={disabled}>
      <span className="ck-boldfix" data-text={label}>{label}</span>
      {count != null && <span className="ck-chip-count">{fmtInt(count)}</span>}
    </button>
  )
}
