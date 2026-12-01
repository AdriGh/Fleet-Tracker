// Sello del herrero (spec §6.2 "Stamp", §7.3): mono 10.5/600, uppercase .14em,
// borde 1.5 px, rotate −2°. Solo sobre blanco. Entra con Stamp (scale 1.12→1,
// rotate −4°→−2°, opacity 0→1, 160 ms, ease-strike); con efectos reducidos aparece quieto.
// Uso:
//   <Hallmark show={forged} className="absolute bottom-3 right-3">FORGED · 3.1 S</Hallmark>
//   <Hallmark show tone="ink" key="closed">LOOP CLOSED · 0 FIELDS RE-TYPED</Hallmark>
// Para volver a sellar (texto nuevo), cambiar la `key` del Hallmark.
// tone 'brand' = tinta brand-deep (texto rojo chico siempre brand-deep, §4.4); 'ink' = ink.
import type { ReactNode } from 'react'
import { m } from 'motion/react'
import { useReducedEffects } from './effects'
import { EASE } from '../lib/motion'

export function Hallmark({
  show,
  children,
  tone = 'brand',
  className = '',
}: {
  show: boolean
  children: ReactNode
  tone?: 'brand' | 'ink'
  className?: string
}) {
  const reduced = useReducedEffects()
  if (!show) return null
  return (
    <m.span
      initial={reduced ? false : { opacity: 0, scale: 1.12, rotate: -4 }}
      animate={{ opacity: 1, scale: 1, rotate: -2 }}
      transition={reduced ? { duration: 0 } : { duration: 0.16, ease: EASE.strike }}
      className={`inline-flex items-center whitespace-nowrap rounded-[5px] border-[1.5px] border-current px-2 py-[5px] font-mono text-[10.5px] font-semibold uppercase leading-none tracking-[0.14em] ${
        tone === 'ink' ? 'text-ink' : 'text-brand-deep'
      } ${className}`}
    >
      {children}
    </m.span>
  )
}

export default Hallmark
