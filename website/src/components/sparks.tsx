// Chispas (spec §6.4): UN canvas fijo a pantalla completa (pointer-events none,
// aria-hidden, DPR ≤ 2), pool único de 64 partículas, rAF SOLO mientras hay chispas vivas.
// Con efectos reducidos la capa ni se monta y useSparks() es un no-op.
// Presupuesto (no agregar eventos): Trip del Puente 16 · Total de La Forja 8 ·
// snap-backs del ratchet del CTA final 6 · click en la marca de About 6.
// Uso:
//   const sparks = useSparks()                       // función estable
//   const r = el.getBoundingClientRect()
//   sparks({ x: r.left + r.width / 2, y: r.top }, { count: 8, angle: -90, spread: 120 })
// at = coordenadas de VIEWPORT (clientX/Y). count 1..16 (clamp, default 8).
// angle en grados (−90 = hacia arriba, default). spread = ancho TOTAL del cono en grados (default 120).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedEffects } from './effects'

type SparkOpts = { count?: number; angle?: number; spread?: number }
type Emit = (at: { x: number; y: number }, opts?: SparkOpts) => void

const POOL = 64
const GRAVITY = 1200 // px/s²
const DRAG = 3 // 1/s
const SPEED: [number, number] = [180, 420] // px/s
const LIFE: [number, number] = [0.28, 0.62] // s
const STROKE = 1.5 // px
const STREAK = 0.03 // s de estela (largo del trazo = velocidad × STREAK)
// Color por vida restante: #ff7a1a -> #e11900 -> #b71400 -> transparente.
const C_HEAT = [0xff, 0x7a, 0x1a]
const C_BRAND = [0xe1, 0x19, 0x00]
const C_DEEP = [0xb7, 0x14, 0x00]

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number }

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}
function colorAt(r: number): string {
  // r = vida restante (1 -> 0)
  let c: number[]
  let a = 1
  if (r > 2 / 3) {
    const t = (1 - r) * 3
    c = C_HEAT.map((v, i) => lerp(v, C_BRAND[i], t))
  } else if (r > 1 / 3) {
    const t = (2 / 3 - r) * 3
    c = C_BRAND.map((v, i) => lerp(v, C_DEEP[i], t))
  } else {
    c = C_DEEP
    a = Math.max(0, r * 3)
  }
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`
}

class SparkEngine {
  private pool: Particle[] = Array.from({ length: POOL }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1 }))
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private raf = 0
  private last = 0
  private w = 0
  private h = 0

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.w = this.h = 0
  }

  detach(canvas: HTMLCanvasElement) {
    if (this.canvas !== canvas) return
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    for (const p of this.pool) p.life = 0
    this.canvas = null
    this.ctx = null
  }

  private alive(): number {
    let n = 0
    for (const p of this.pool) if (p.life > 0) n++
    return n
  }

  private fit() {
    const c = this.canvas
    if (!c || !this.ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = c.clientWidth
    const h = c.clientHeight
    const bw = Math.round(w * dpr)
    const bh = Math.round(h * dpr)
    if (c.width !== bw || c.height !== bh) {
      c.width = bw
      c.height = bh
    }
    this.w = w
    this.h = h
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  emit: Emit = (at, opts) => {
    if (!this.canvas || !this.ctx) return
    if (typeof document !== 'undefined' && document.hidden) return
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return
    const count = Math.min(16, Math.max(1, Math.round(opts?.count ?? 8)))
    const angle = opts?.angle ?? -90
    const spread = opts?.spread ?? 120
    if (!this.raf) this.fit()
    for (let i = 0; i < count; i++) {
      // Partícula muerta, o la que menos vida le queda (el pool nunca crece).
      let p = this.pool[0]
      for (const q of this.pool) {
        if (q.life <= 0) {
          p = q
          break
        }
        if (q.life < p.life) p = q
      }
      const dir = ((angle + (Math.random() - 0.5) * spread) * Math.PI) / 180
      const speed = lerp(SPEED[0], SPEED[1], Math.random())
      p.x = at.x
      p.y = at.y
      p.vx = Math.cos(dir) * speed
      p.vy = Math.sin(dir) * speed
      p.max = lerp(LIFE[0], LIFE[1], Math.random())
      p.life = p.max
    }
    this.canvas.dataset.alive = String(this.alive())
    if (!this.raf) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.frame)
    }
  }

  private frame = (now: number) => {
    const ctx = this.ctx
    if (!ctx || !this.canvas) {
      this.raf = 0
      return
    }
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000))
    this.last = now
    ctx.clearRect(0, 0, this.w, this.h)
    ctx.lineWidth = STROKE
    ctx.lineCap = 'round'
    const damp = Math.exp(-DRAG * dt)
    let live = 0
    for (const p of this.pool) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) continue
      p.vx *= damp
      p.vy = p.vy * damp + GRAVITY * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      live++
      ctx.strokeStyle = colorAt(p.life / p.max)
      ctx.beginPath()
      ctx.moveTo(p.x - p.vx * STREAK, p.y - p.vy * STREAK)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
    }
    if (live > 0) {
      this.raf = requestAnimationFrame(this.frame)
    } else {
      this.raf = 0
      ctx.clearRect(0, 0, this.w, this.h)
      this.canvas.dataset.alive = '0'
    }
  }
}

const SparkContext = createContext<SparkEngine | null>(null)

export function SparkProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new SparkEngine())
  return <SparkContext.Provider value={engine}>{children}</SparkContext.Provider>
}

/** El canvas. Montarlo una vez (App). null con efectos reducidos. */
export function SparkLayer() {
  const engine = useContext(SparkContext)
  const reduced = useReducedEffects()
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!engine || !c) return
    engine.attach(c)
    return () => engine.detach(c)
  }, [engine, reduced])
  if (reduced) return null
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-alive="0"
      className="pointer-events-none fixed inset-0 z-[45] h-full w-full"
    />
  )
}

/** Dispara chispas en coordenadas de viewport. Identidad estable; no-op si reducido o sin capa. */
export function useSparks(): Emit {
  const engine = useContext(SparkContext)
  const reduced = useReducedEffects()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  return useCallback<Emit>(
    (at, opts) => {
      if (reducedRef.current || !engine) return
      engine.emit(at, opts)
    },
    [engine],
  )
}
