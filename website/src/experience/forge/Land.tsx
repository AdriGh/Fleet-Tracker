// "Strike" (spec §6.2): un campo aterriza — opacity 0→1, y −6→0, 120 ms, ease-strike.
// Mientras no aterrizó: invisible y fuera del árbol de accesibilidad, pero ocupa su lugar
// (sin saltos de layout). Al volver a cero (Forge again) desaparece al instante.
// Con efectos reducidos: sin transición.
import type { ReactNode } from 'react'
import { m } from 'motion/react'
import { DUR, EASE } from '../../lib/motion'

export function Land({
  on,
  reduced,
  children,
  className = '',
}: {
  on: boolean
  reduced: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <m.span
      aria-hidden={on ? undefined : true}
      initial={false}
      animate={on ? { opacity: 1, y: 0 } : { opacity: 0, y: -6 }}
      transition={on && !reduced ? { duration: DUR.strike, ease: EASE.strike } : { duration: 0 }}
      className={`inline-block ${className}`}
    >
      {children}
    </m.span>
  )
}
