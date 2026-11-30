// Arrastre de la factura al fuego (spec §9.3, §16.2): mejora progresiva SOLO con puntero
// fino, a mano con pointer events (LazyMotion domAnimation no trae `drag`).
// - pointerdown (mouse/pen, botón principal) + setPointerCapture; el arrastre empieza
//   recién a los 4 px (un click suelto no corta nada).
// - La factura sigue al puntero por transform (MotionValues: cero renders por frame) y se
//   "levanta" (se endereza y crece 2 %); sobre el firebox "se hunde" (97 %).
// - Al soltar: si se solapa con el firebox => onDrop (forja); siempre vuelve a su lugar
//   con spring (`animate`, 300 ms). Cancelación => vuelve sin forjar.
// - Estados por data-attributes (sin re-render): data-dragging en la factura y
//   data-armed en el firebox mientras se solapan.
import { useEffect, useMemo, useRef, type PointerEvent, type RefObject } from 'react'
import {
  animate,
  useMotionValue,
  type AnimationPlaybackControls,
  type MotionValue,
  type ValueAnimationTransition,
} from 'motion/react'
import { DUR, EASE } from '../../lib/motion'

export const REST_ROTATE = -1.5
const THRESHOLD = 4
const SPRING: ValueAnimationTransition<number> = { type: 'spring', duration: 0.3, bounce: 0.22 }
const LIFT: ValueAnimationTransition<number> = { duration: DUR.fast, ease: EASE.outSoft }

type Drag = { id: number; sx: number; sy: number; ox: number; oy: number; grabbed: boolean; armed: boolean }

export function useInvoiceDrag(opts: {
  enabled: boolean
  reduced: boolean
  target: RefObject<HTMLElement>
  firebox: RefObject<HTMLElement>
  onGrab(): void
  onDrop(): void
}) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const rotate = useMotionValue(REST_ROTATE)
  const scale = useMotionValue(1)
  const o = useRef(opts)
  o.current = opts
  const drag = useRef<Drag | null>(null)
  const springs = useRef<AnimationPlaybackControls[]>([])

  const api = useMemo(() => {
    const stop = () => {
      for (const a of springs.current) a.stop()
      springs.current = []
    }
    const to = (mv: MotionValue<number>, value: number, transition: ValueAnimationTransition<number>) => {
      if (o.current.reduced) mv.set(value)
      else springs.current.push(animate(mv, value, transition))
    }
    const overlaps = () => {
      const a = o.current.target.current?.getBoundingClientRect()
      const b = o.current.firebox.current?.getBoundingClientRect()
      if (!a || !b || !b.width || !b.height) return false
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
    }
    const setArmed = (on: boolean) => {
      const f = o.current.firebox.current
      if (f) f.dataset.armed = on ? 'true' : 'false'
    }
    const home = () => {
      stop()
      to(x, 0, SPRING)
      to(y, 0, SPRING)
      to(rotate, REST_ROTATE, SPRING)
      to(scale, 1, SPRING)
    }
    const release = (allowDrop: boolean) => {
      const d = drag.current
      if (!d) return
      drag.current = null
      const el = o.current.target.current
      if (el) {
        el.dataset.dragging = 'false'
        try {
          if (el.hasPointerCapture(d.id)) el.releasePointerCapture(d.id)
        } catch {
          /* puntero ya liberado */
        }
      }
      if (!d.grabbed) return
      const hit = allowDrop && overlaps()
      setArmed(false)
      home()
      if (hit) o.current.onDrop()
    }

    return {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (!o.current.enabled || e.button !== 0) return
        if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return // nunca con el dedo
        e.preventDefault() // sin selección de texto
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* sin captura: seguimos igual */
        }
        drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: x.get(), oy: y.get(), grabbed: false, armed: false }
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const d = drag.current
        if (!d || e.pointerId !== d.id) return
        const dx = e.clientX - d.sx
        const dy = e.clientY - d.sy
        if (!d.grabbed) {
          if (Math.hypot(dx, dy) < THRESHOLD) return
          d.grabbed = true
          stop()
          const el = o.current.target.current
          if (el) el.dataset.dragging = 'true'
          if (!o.current.reduced) {
            springs.current.push(animate(rotate, 0, LIFT), animate(scale, 1.02, LIFT))
          }
          o.current.onGrab()
        }
        x.set(d.ox + dx)
        y.set(d.oy + dy)
        const armed = overlaps()
        if (armed !== d.armed) {
          d.armed = armed
          setArmed(armed)
          // Sobre el fuego el papel "se hunde" un poco; fuera, vuelve a estar levantado.
          if (!o.current.reduced) springs.current.push(animate(scale, armed ? 0.97 : 1.02, LIFT))
        }
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        if (drag.current?.id === e.pointerId) release(true)
      },
      onPointerCancel(e: PointerEvent<HTMLElement>) {
        if (drag.current?.id === e.pointerId) release(false)
      },
      onLostPointerCapture(e: PointerEvent<HTMLElement>) {
        if (drag.current?.id === e.pointerId) release(false)
      },
      stop,
      cancel: () => release(false),
    }
  }, [x, y, rotate, scale])

  // Unmount: ninguna animación viva.
  useEffect(() => api.stop, [api])

  // Si el puntero deja de ser fino en pleno arrastre (los handlers se desmontan), la
  // factura vuelve a su lugar en vez de quedar desplazada.
  useEffect(() => {
    if (!opts.enabled) api.cancel()
  }, [opts.enabled, api])

  const { stop: _stop, cancel: _cancel, ...handlers } = api
  return { motion: { x, y, rotate, scale }, handlers }
}
