// Odometer (spec §6.2 "Roll", §7.3): cada dígito es una columna 0–9 que rueda con
// translateY (600 ms; 250 ms con `fast` = manipulación directa), stagger 40 ms de
// derecha a izquierda. Lo visual es aria-hidden; el valor formateado va en sr-only.
// Sin transición con efectos reducidos. Un "fantasma" invisible del texto reserva el
// ancho/alto exactos y la línea base (no hay salto vertical al rodar).
// Uso:
//   <Odometer value={fleetPrice(n)} format={(v) => fmtUSD(v)} fast={dragging} className="font-display text-price" />
//   <Odometer value={minutes * 60} format={(s) => fmtClock(s)} />
// Tipografía y color los pone `className` (se heredan). Siempre tnum.
import { useReducedEffects } from './effects'

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
const isDigit = (c: string) => c >= '0' && c <= '9'

export function Odometer({
  value,
  format,
  className = '',
  fast = false,
}: {
  value: number
  format: (n: number) => string
  className?: string
  fast?: boolean
}) {
  const reduced = useReducedEffects()
  const text = format(value)
  const chars = Array.from(text)
  const n = chars.length
  const dur = fast ? 250 : 600

  // Orden de stagger: el dígito de más a la derecha arranca primero.
  let order = 0
  const delays: number[] = new Array(n).fill(0)
  for (let i = n - 1; i >= 0; i--) if (isDigit(chars[i])) delays[i] = order++ * 40

  return (
    <span
      className={`relative inline-block whitespace-nowrap tnum [font-kerning:none] [font-variant-ligatures:none] ${className}`}
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="invisible">
        {text}
      </span>
      <span aria-hidden="true" className="absolute inset-0 flex">
        {chars.map((ch, i) => {
          const k = n - 1 - i // posición desde la derecha: la columna de unidades persiste
          if (!isDigit(ch)) {
            return (
              <span key={`s${k}`} className="whitespace-pre">
                {ch}
              </span>
            )
          }
          const d = ch.charCodeAt(0) - 48
          return (
            <span key={`d${k}`} className="relative overflow-hidden">
              <span className="invisible">{ch}</span>
              <span
                className="absolute inset-x-0 top-0 flex h-full flex-col"
                style={{
                  transform: `translateY(${-d * 100}%)`,
                  transition: reduced ? 'none' : `transform ${dur}ms var(--ease-out-soft) ${delays[i]}ms`,
                }}
              >
                {DIGITS.map((x) => (
                  <span key={x} className="block h-full flex-none text-center">
                    {x}
                  </span>
                ))}
              </span>
            </span>
          )
        })}
      </span>
    </span>
  )
}

export default Odometer
