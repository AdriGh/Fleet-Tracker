// Títulos de dos oraciones ("One dashboard. The whole shop loop.", "Scan the invoice. The work
// order writes itself."): una oración por línea en TODOS los anchos, así el corte cae entre las
// oraciones y nunca a mitad de una ("One dashboard. The / whole shop loop."). Si una oración no
// entra en una línea, se parte sola (text-wrap: balance global de los títulos).
// El espacio entre oraciones queda en el texto: nombre accesible y textContent = copy del spec.
// Sin lookbehind en la regex (Safari < 16.4 no la parsea): se corta en ". " y se repone el punto.
import { Fragment } from 'react'

export function Sentences({ text }: { text: string }) {
  const parts = text.split('. ').map((p, i, all) => (i < all.length - 1 ? `${p}.` : p))
  if (parts.length < 2) return <>{text}</>
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="block">{p}</span>
        </Fragment>
      ))}
    </>
  )
}

export default Sentences
