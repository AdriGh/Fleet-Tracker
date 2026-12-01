// Calor de una card (spec §6.1–6.2, §7.3): "el calor es el único evento de color y
// siempre se enfría". heat ∈ [0, 1] es un MotionValue: cero renders de React por frame.
// Uso:
//   const { heat, strike, quench, reset } = useHeat()
//   <ForgeCard heat={heat} as="article" aria-labelledby="wo-title" className="p-5">
//     <h3 id="wo-title"><HotText>WO-2041</HotText></h3>     // texto que pasa de brand-deep a ink
//   </ForgeCard>
//   strike()  // un campo aterriza / la card se forja: heat = 1 y se enfría en 900 ms (τ .30 s)
//   quench()  // WO completada: destello y colapso en 360 ms (τ .12 s)
//   reset()   // corta todo y deja heat = 0
// Card fría (sin calor): <ForgeCard>…</ForgeCard>
// Efectos reducidos: heat siempre 0, strike/quench no hacen nada.
// La card escribe --heat en su raíz (lo lee .rs-hot); las 2 capas aria-hidden (brillo
// heat-core y borde caliente) SOLO animan opacity = heat. Sin overflow-hidden (el halo sale).
import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { animate, useMotionValue, type AnimationPlaybackControls, type MotionValue } from 'motion/react'
import { useReducedEffects } from './effects'
import { DUR, coolingEase } from '../lib/motion'

export function useHeat(): {
  heat: MotionValue<number>
  strike(): void
  quench(): void
  reset(): void
} {
  const heat = useMotionValue(0)
  const reduced = useReducedEffects()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const anim = useRef<AnimationPlaybackControls | null>(null)

  const stop = useCallback(() => {
    anim.current?.stop()
    anim.current = null
  }, [])

  const reset = useCallback(() => {
    stop()
    heat.set(0)
  }, [heat, stop])

  const fire = useCallback(
    (duration: number) => {
      stop()
      if (reducedRef.current) {
        heat.set(0)
        return
      }
      heat.set(1)
      anim.current = animate(heat, 0, { duration, ease: coolingEase })
    },
    [heat, stop],
  )

  const strike = useCallback(() => fire(DUR.cool), [fire])
  const quench = useCallback(() => fire(DUR.quench), [fire])

  // Pasar a reducido en caliente: enfriar al instante.
  useEffect(() => {
    if (reduced) reset()
  }, [reduced, reset])

  // StrictMode/unmount: nunca dejar una animación viva.
  useEffect(() => stop, [stop])

  return useMemo(() => ({ heat, strike, quench, reset }), [heat, strike, quench, reset])
}

type ForgeCardProps = {
  heat?: MotionValue<number>
  as?: 'div' | 'article' | 'section'
  className?: string
  children: ReactNode
  'aria-labelledby'?: string
  'aria-label'?: string
  // Extras opcionales (no rompen el contrato de §7.3):
  id?: string
  lang?: string
  role?: string
  style?: CSSProperties
  'aria-describedby'?: string
  'aria-busy'?: boolean
}

// Halo naranja suave + borde caliente de 1.5 px (solo tokens; la capa anima opacity).
const HOT_EDGE: CSSProperties = {
  boxShadow:
    'inset 0 0 0 1.5px var(--color-heat), 0 0 22px -4px color-mix(in oklab, var(--color-heat) 55%, transparent)',
}
const GLOW: CSSProperties = {
  background: 'radial-gradient(120% 95% at 50% 38%, var(--color-heat-core) 0%, var(--color-heat-core) 35%, transparent 78%)',
}

export const ForgeCard = forwardRef<HTMLElement, ForgeCardProps>(function ForgeCard(
  { heat, as = 'div', className = '', children, style, ...rest },
  ref,
) {
  const fallback = useMotionValue(0)
  const mv = heat ?? fallback
  const root = useRef<HTMLElement | null>(null)
  const glow = useRef<HTMLSpanElement>(null)
  const edge = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const write = (v: number) => {
      const h = v > 0 ? (v < 1 ? v : 1) : 0
      root.current?.style.setProperty('--heat', String(h))
      if (glow.current) glow.current.style.opacity = String(h)
      if (edge.current) edge.current.style.opacity = String(h)
    }
    write(mv.get())
    return mv.on('change', write)
  }, [mv])

  const setRef = useCallback(
    (el: HTMLElement | null) => {
      root.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) ref.current = el
    },
    [ref],
  )

  const Tag = as
  return (
    <Tag
      ref={setRef}
      className={`relative isolate rounded-card border border-line-strong bg-surface ${className}`}
      style={style}
      {...rest}
    >
      <span
        ref={glow}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]"
        style={{ ...GLOW, opacity: 0 }}
      />
      <span
        ref={edge}
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px -z-10 rounded-[inherit]"
        style={{ ...HOT_EDGE, opacity: 0 }}
      />
      {children}
    </Tag>
  )
})

/** Texto que se "enfría": brand-deep -> ink según el --heat de la ForgeCard que lo contiene. */
export function HotText({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`rs-hot ${className}`}>{children}</span>
}
