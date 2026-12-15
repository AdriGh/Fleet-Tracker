import { Fragment, type ReactNode } from 'react'

export type ReadoutItem = { id: string; text: string; onClick?: () => void; pressed?: boolean }

type ReadoutProps = {
  items: ReadoutItem[]
  /** Prefijo solo para lectores de pantalla (p. ej. "Shop status"). */
  label?: string
}

// Primera secuencia numérica "suelta" del texto (no la de "30d"), sin la
// puntuación final.
function withNumber(text: string): ReactNode {
  const numRe = /[$−]?\d[\d,.]*%?/g
  let m: RegExpExecArray | null
  while ((m = numRe.exec(text))) {
    if (/[A-Za-z]/.test(text.charAt(m.index + m[0].length))) continue
    const num = m[0].replace(/[,.]+$/, '')
    const end = m.index + num.length
    return (
      <>
        {text.slice(0, m.index)}
        <b className="ck-num">{num}</b>
        {text.slice(end)}
      </>
    )
  }
  return text
}

/** Línea de estado en mono: conteos separados por " · ", máximo 4 ítems. */
export function Readout({ items, label }: ReadoutProps) {
  return (
    <p className="ck-readout">
      {label && <span className="sr-only">{label}: </span>}
      {items.slice(0, 4).map((it, i) => (
        <Fragment key={it.id}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          {it.onClick ? (
            <button
              type="button"
              className="ck-readout-item"
              aria-pressed={it.pressed}
              onClick={it.onClick}
            >
              {withNumber(it.text)}
            </button>
          ) : (
            <span>{withNumber(it.text)}</span>
          )}
        </Fragment>
      ))}
    </p>
  )
}
