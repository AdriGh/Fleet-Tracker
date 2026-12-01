// Reproductor de La Forja (spec §9.3, §6.3, §16.2).
// - Reproduce timeline.ts con setTimeout limpiables (todos agendados al arrancar: sin deriva).
// - Cronómetro por rAF que escribe textContent por ref: cero renders de React por frame.
// - Haz (Sweep), bead y flamazo con Web Animations en refs (solo transform/opacity).
// - React solo renderiza en los pasos discretos (strike, roll, chip, done).
// - Autoplay UNA vez, 400 ms después de que el stage esté ≥50 % visible Y la WO en pantalla
//   (pestaña visible y sin input previo). Cualquier input corta el guion y salta al estado final.
// - Efectos reducidos: estado final estático; "Forge again" lo re-renderiza sin animación.
// - Timers, rAF y animaciones se limpian en unmount (StrictMode monta dos veces en dev).
import { createRef, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Sample } from './model'
import { partsRunning } from './model'
import { ALL_FIELDS, BEAD_MS, FIELD_BIT, FLARE_MS, FORGE_MS, buildTimeline, fmtSeconds, type Step } from './timeline'
import { EASE, cssEase } from '../../lib/motion'

export type Phase = 'idle' | 'running' | 'done'

export interface ForgeView {
  phase: Phase
  /** Id del forjado: cambia en cada corrida (re-sella el Hallmark). */
  run: number
  /** Campos aterrizados (FIELD_BIT). */
  landed: number
  /** Índice en partsRunning(sample): lo que muestra el Odometer de Parts. */
  parts: number
  /** Chips visibles (0..3). */
  chips: number
  sample: Sample
}

export interface ForgeRefs {
  stage: RefObject<HTMLDivElement>
  machine: RefObject<HTMLDivElement>
  wo: RefObject<HTMLElement>
  invoice: RefObject<HTMLElement>
  list: RefObject<HTMLDivElement>
  beam: RefObject<HTMLDivElement>
  bead: RefObject<HTMLSpanElement>
  core: RefObject<HTMLSpanElement>
  flare: RefObject<HTMLSpanElement>
  total: RefObject<HTMLSpanElement>
  chrono: RefObject<HTMLSpanElement>
}

type Sparks = (at: { x: number; y: number }, opts?: { count?: number; angle?: number; spread?: number }) => void

export interface ForgeOptions {
  sample: Sample
  reduced: boolean
  heat: { strike(): void; reset(): void }
  sparks: Sparks
  announce(msg: string): void
  doneMessage(s: Sample): string
}

const AUTOPLAY_DELAY = 400
/** §9.3/§6.3: el stage tiene que estar ≥50 % visible… */
const STAGE_SHARE = 0.5
/** …salvo un stage más alto que ~1.8 pantallas, que al 50 % llega apenas o nunca: entonces alcanza
 *  con que cubra el 90 % de la pantalla. */
const STAGE_VH = 0.9
/** La WO tiene que verse entera: solo puede faltar su padding inferior (nunca el Total ni el sello)… */
const WO_SLACK = 24
/** …salvo en pantallas muy bajas (celular apaisado), donde alcanza con que cubra el 75 % de la pantalla. */
const WO_VH = 0.75
/** Pasos de 2 %: cada umbral de arriba se evalúa a ≤2 % de donde cae de verdad. */
const THRESHOLDS = Array.from({ length: 51 }, (_, i) => i / 50)

const idleView = (sample: Sample, run: number): ForgeView => ({
  phase: 'idle',
  run,
  landed: 0,
  parts: 0,
  chips: 0,
  sample,
})
const finalView = (sample: Sample, run: number): ForgeView => ({
  phase: 'done',
  run,
  landed: ALL_FIELDS,
  parts: Math.max(0, partsRunning(sample).length - 1),
  chips: 3,
  sample,
})

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** Tramo vertical [top, bottom] (px, dentro de `list`) que el haz recorre por cada línea.
 *  Las líneas ocultas (factura compacta en mobile) se reparten la fila "+N more". */
function lineSegments(list: HTMLElement, n: number): Array<[number, number]> | null {
  const segs: Array<[number, number] | null> = new Array(n).fill(null)
  list.querySelectorAll<HTMLElement>('[data-line]').forEach((row) => {
    const i = Number(row.dataset.line)
    if (i >= 0 && i < n && row.offsetHeight > 0) segs[i] = [row.offsetTop, row.offsetTop + row.offsetHeight]
  })
  const hidden: number[] = []
  segs.forEach((s, i) => {
    if (!s) hidden.push(i)
  })
  if (hidden.length) {
    const more = list.querySelector<HTMLElement>('[data-more]')
    if (!more || more.offsetHeight === 0) return null
    const h = more.offsetHeight / hidden.length
    hidden.forEach((i, k) => {
      segs[i] = [more.offsetTop + k * h, more.offsetTop + (k + 1) * h]
    })
  }
  return segs as Array<[number, number]>
}

export function useForge(opts: ForgeOptions) {
  const o = useRef(opts)
  o.current = opts

  const refs = useMemo<ForgeRefs>(
    () => ({
      stage: createRef(),
      machine: createRef(),
      wo: createRef(),
      invoice: createRef(),
      list: createRef(),
      beam: createRef(),
      bead: createRef(),
      core: createRef(),
      flare: createRef(),
      total: createRef(),
      chrono: createRef(),
    }),
    [],
  )

  const [view, setView] = useState<ForgeView>(() =>
    opts.reduced ? finalView(opts.sample, 0) : idleView(opts.sample, 0),
  )
  // Espejos síncronos (los handlers no esperan al render).
  const phase = useRef<Phase>(view.phase)
  const current = useRef<Sample>(view.sample)
  const consumed = useRef(false) // autoplay ya corrió o el visitante ya tocó el demo

  const player = useMemo(() => {
    let run = 0
    let timers: number[] = []
    let raf = 0
    let anims: Animation[] = []

    const writeChrono = (text: string) => {
      const el = refs.chrono.current
      if (el && el.textContent !== text) el.textContent = text
    }

    const fx = (el: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      if (!el || typeof el.animate !== 'function') return
      anims.push(el.animate(frames, options))
    }

    const cancel = () => {
      for (const t of timers) clearTimeout(t)
      timers = []
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      for (const a of anims) a.cancel()
      anims = []
    }

    // Sweep: haz de 1 px brand-bright + estela, translateY lineal, 250 ms por línea.
    const sweep = (ms: number, n: number) => {
      const list = refs.list.current
      const beam = refs.beam.current
      if (!list || !beam || n < 1) return
      const segs = lineSegments(list, n)
      if (!segs) return
      const frames: Keyframe[] = segs.map(([top], i) => ({ transform: `translateY(${top}px)`, offset: i / n }))
      frames.push({ transform: `translateY(${segs[n - 1][1]}px)`, offset: 1 })
      fx(beam, frames, { duration: ms, easing: 'linear', fill: 'forwards' })
      const fadeIn = 90
      const fadeOut = 160
      const total = ms + fadeOut
      fx(
        beam,
        [{ opacity: 0 }, { opacity: 1, offset: fadeIn / total }, { opacity: 1, offset: ms / total }, { opacity: 0 }],
        { duration: total, easing: 'linear' },
      )
    }

    // Bead 4 px: de la línea que el haz acaba de leer al núcleo del firebox (200 ms).
    const bead = () => {
      const machine = refs.machine.current
      const beam = refs.beam.current
      const core = refs.core.current
      const el = refs.bead.current
      if (!machine || !beam || !core || !el) return
      const m = machine.getBoundingClientRect()
      const b = beam.getBoundingClientRect()
      const c = core.getBoundingClientRect()
      if (!b.width || !c.width) return
      const vertical = c.height >= c.width // desktop: firebox vertical a la derecha; mobile: horizontal debajo
      const y0 = b.top + b.height / 2
      const x0 = vertical ? b.right - 10 : b.right - 44
      const x1 = vertical ? c.left + c.width / 2 : clamp(x0, c.left + 8, c.right - 8)
      const y1 = vertical ? clamp(y0, c.top + 8, c.bottom - 8) : c.top + c.height / 2
      const r = 2
      fx(
        el,
        [
          { transform: `translate(${x0 - m.left - r}px, ${y0 - m.top - r}px)`, opacity: 1 },
          { transform: `translate(${x1 - m.left - r}px, ${y1 - m.top - r}px)`, opacity: 1 },
        ],
        { duration: BEAD_MS, easing: cssEase(EASE.outSoft) },
      )
    }

    // Flamazo del núcleo: solo opacity de una capa con halo pre-pintado (160 ms).
    const flare = () =>
      fx(refs.flare.current, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], {
        duration: FLARE_MS,
        easing: 'ease-out',
      })

    // 8 chispas desde el Total (presupuesto §6.4). useSparks ya es no-op con efectos reducidos.
    const sparksAtTotal = (count: number) => {
      const el = refs.total.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return
      o.current.sparks({ x: r.left + r.width / 2, y: r.top + r.height * 0.4 }, { count, angle: -90, spread: 150 })
    }

    const apply = (step: Step, s: Sample, id: number) => {
      if (id !== run) return
      switch (step.kind) {
        case 'start':
          return
        case 'sweep':
          return sweep(step.ms, s.lines.length)
        case 'read':
          return bead()
        case 'flare':
          return flare()
        case 'strike':
          setView((v) => (v.run === id ? { ...v, landed: v.landed | FIELD_BIT[step.field] } : v))
          if (step.heat) o.current.heat.strike()
          if (step.sparks) sparksAtTotal(step.sparks)
          return
        case 'roll':
          setView((v) => (v.run === id ? { ...v, landed: v.landed | FIELD_BIT.parts, parts: step.index } : v))
          return
        case 'chip':
          setView((v) => (v.run === id ? { ...v, chips: step.count } : v))
          return
        case 'done':
          if (raf) cancelAnimationFrame(raf)
          raf = 0
          timers = []
          phase.current = 'done'
          writeChrono(fmtSeconds(FORGE_MS))
          setView((v) => (v.run === id ? finalView(v.sample, id) : v))
          o.current.announce(o.current.doneMessage(s))
          return
      }
    }

    /** Forja (botón, drop en el firebox, autoplay, cambio de muestra). Reinicia si ya corría. */
    const play = (next?: Sample) => {
      cancel()
      consumed.current = true
      const s = next ?? o.current.sample
      current.current = s
      const id = ++run
      o.current.heat.reset()
      if (o.current.reduced) {
        // Reducido: el estado final, sin animación, y el mismo anuncio.
        phase.current = 'done'
        setView(finalView(s, id))
        writeChrono(fmtSeconds(FORGE_MS))
        o.current.announce(o.current.doneMessage(s))
        return
      }
      phase.current = 'running'
      setView({ phase: 'running', run: id, landed: 0, parts: 0, chips: 0, sample: s })
      writeChrono(fmtSeconds(0))
      const t0 = performance.now()
      const tick = (now: number) => {
        writeChrono(fmtSeconds(Math.min(now - t0, FORGE_MS - 1)))
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      for (const step of buildTimeline(s)) {
        timers.push(window.setTimeout(() => apply(step, s, id), step.at))
      }
    }

    /** Corta el guion y salta al estado final (input del visitante, pestaña oculta, reducido). */
    const finish = () => {
      cancel()
      o.current.heat.reset()
      phase.current = 'done'
      const s = current.current
      setView((v) => finalView(s, v.run))
      writeChrono(fmtSeconds(FORGE_MS))
    }

    const toIdle = () => {
      cancel()
      phase.current = 'idle'
      const s = current.current
      setView((v) => idleView(s, v.run))
      writeChrono(fmtSeconds(0))
    }

    /** El visitante tocó el demo (p. ej. empezó a arrastrar la factura). */
    const interact = () => {
      consumed.current = true
      if (phase.current === 'running') finish()
    }

    return { play, finish, toIdle, interact, cancel, writeChrono }
  }, [refs])

  // Cronómetro estático fuera de la corrida (el rAF lo escribe durante).
  useLayoutEffect(() => {
    if (view.phase === 'idle') player.writeChrono(fmtSeconds(0))
    else if (view.phase === 'done') player.writeChrono(fmtSeconds(FORGE_MS))
  }, [view.phase, view.run, player])

  // Limpieza total en unmount.
  useEffect(() => () => player.cancel(), [player])

  // Pestaña oculta en plena corrida: saltar al final (no correr guiones en background).
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && phase.current === 'running') player.finish()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [player])

  // Toggle de efectos en caliente: reducido => estado final; de vuelta a completo antes de
  // que el visitante lo viera => idle (y el autoplay vuelve a quedar armado).
  const prevReduced = useRef(opts.reduced)
  useEffect(() => {
    if (prevReduced.current === opts.reduced) return
    prevReduced.current = opts.reduced
    if (opts.reduced) player.finish()
    else if (!consumed.current) player.toIdle()
  }, [opts.reduced, player])

  // Autoplay: una vez, 400 ms después de que el stage esté ≥50 % visible (§9.3, §6.3), con la
  // pestaña visible y sin input previo. Además la WO (el resultado: Total, 8 chispas y sello)
  // tiene que estar en pantalla: en el layout apilado de mobile el stage pasa el 50 % con la WO
  // todavía bajo el pliegue, y el forjado se jugaría fuera de vista. Los topes por alto de
  // pantalla (STAGE_VH, WO_VH) solo cuentan cuando la regla no podría cumplirse, o solo en una
  // franja de scroll demasiado angosta para los 400 ms de espera (pantallas muy bajas).
  useEffect(() => {
    if (opts.reduced || consumed.current) return
    const stageEl = refs.stage.current
    const woEl = refs.wo.current
    if (!stageEl || !woEl || typeof IntersectionObserver === 'undefined') return
    let timer = 0
    let stageIn = false
    let woIn = false
    const ready = () => stageIn && woIn && !document.hidden && !consumed.current
    const disarm = () => {
      if (timer) clearTimeout(timer)
      timer = 0
    }
    const arm = () => {
      if (timer || !ready()) return
      timer = window.setTimeout(() => {
        timer = 0
        if (!ready()) return
        io.disconnect()
        player.play()
      }, AUTOPLAY_DELAY)
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const vh = e.rootBounds?.height || window.innerHeight
          const h = e.boundingClientRect.height
          const seen = e.isIntersecting ? e.intersectionRect.height + 0.5 : 0 // +0.5: redondeo subpíxel
          if (e.target === stageEl) stageIn = seen >= Math.min(h * STAGE_SHARE, vh * STAGE_VH)
          else if (e.target === woEl) woIn = seen >= Math.min(h - WO_SLACK, vh * WO_VH)
        }
        if (stageIn && woIn) arm()
        else disarm()
      },
      { threshold: THRESHOLDS },
    )
    io.observe(stageEl)
    io.observe(woEl)
    const onVis = () => (document.hidden ? disarm() : arm())
    document.addEventListener('visibilitychange', onVis)
    return () => {
      io.disconnect()
      disarm()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [opts.reduced, player, refs])

  return { view, refs, play: player.play, interact: player.interact }
}
