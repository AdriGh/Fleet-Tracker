// Inputs compartidos por CreateWoModal y el drawer.
import { useState } from 'react'
import type { Part } from '../../api'

/**
 * Input numérico que admite decimales mientras se escribe: es texto
 * (inputMode="decimal") respaldado por la cadena cruda durante la edición,
 * así "238." o "." no se resetean; al perder foco vuelve al número.
 */
export function DecimalInput({
  value, onChange, className, title, placeholder,
}: {
  value: number
  onChange: (n: number) => void
  className?: string
  title?: string
  placeholder?: string
}) {
  // null = mostrar el número del padre (no se está editando).
  const [raw, setRaw] = useState<string | null>(null)
  const shown = raw ?? (value === 0 ? '' : String(value))
  return (
    <input
      className={className}
      type="text"
      inputMode="decimal"
      title={title}
      aria-label={title}
      placeholder={placeholder}
      value={shown}
      onChange={(e) => {
        const t = e.target.value
        // Vacío, dígitos y UN punto (estados intermedios "238." o ".").
        if (t !== '' && !/^\d*\.?\d*$/.test(t)) return
        setRaw(t)
        const n = parseFloat(t)
        onChange(Number.isFinite(n) ? n : 0)
      }}
      onBlur={() => setRaw(null)}
    />
  )
}

/** Datalist de part numbers (la opción muestra la descripción). */
export function PartOptions({ id, parts }: { id: string; parts: Part[] }) {
  return (
    <datalist id={id}>
      {parts.map((p) => (
        <option key={p.id} value={p.part_number}>{p.description}</option>
      ))}
    </datalist>
  )
}
