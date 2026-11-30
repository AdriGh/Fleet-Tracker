// Reveal (spec §6.2): opacity 0→1 + y 16→0, 600 ms ease-reveal, una vez al entrar
// (viewport once, amount .2). Con efectos reducidos queda estático. Nunca en el H1 ni
// en el stage del hero (son LCP / demo en el primer viewport).
// Uso (misma API que antes):
//   <Reveal className="max-w-2xl">…</Reveal>
//   <Reveal delay={0.08} y={24} className="mt-10">…</Reveal>   // acepta cualquier prop de m.div
import { m, type HTMLMotionProps } from 'motion/react'
import { useReducedEffects } from './effects'
import { DUR, EASE } from '../lib/motion'

export default function Reveal({
  delay = 0,
  y = 16,
  children,
  ...rest
}: HTMLMotionProps<'div'> & { delay?: number; y?: number }) {
  const reduced = useReducedEffects()
  return (
    <m.div
      initial={reduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      // Reducido en caliente (toggle del footer): MotionConfig solo apaga transforms; la
      // opacidad igual se animaría, así que la transición pasa a 0 (sin reveal, §6.5).
      transition={reduced ? { duration: 0 } : { duration: DUR.reveal, delay, ease: EASE.reveal }}
      {...rest}
    >
      {children}
    </m.div>
  )
}
