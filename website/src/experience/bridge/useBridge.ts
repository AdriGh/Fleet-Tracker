// El Puente (spec §10.5–10.6, §10.9–10.11): estado + drivers. Hero llama useBridge() UNA vez.
// - El reducer (puro) guarda la verdad discreta; React solo renderiza en eventos.
// - El retorno, el reloj sim y el combustible viven en MotionValues: los drivers (autoplay,
//   escenarios, devolución a banda) y el arrastre los escriben por frame y los componentes los
//   pintan por ref (cero renders por frame). Se confirma al reducer solo al cruzar un umbral
//   (alarma 42.0 / despeje 41.0) y al terminar cada gesto o guion.
// - Un único runner rAF, pausado con la pestaña oculta o el instrumento fuera de vista. Cada
//   evento de un guion se dispara con el mundo en su ms exacto (frame(at) antes del evento):
//   el guion es determinista aunque los frames reales caigan donde caigan.
// - Verdad §3 (≤ 60 s): un ciclo de alertas SIEMPRE queda 45 s después de su alarma. Mientras
//   el ciclo está armado (bead de 600 ms) el reloj de los guiones espera, como en el autoplay, y
//   el ciclo nunca sincroniza el reloj vivo. Las entradas que cambian la regla o el reloj
//   (escenario, regla, severidad, ciclo de vida de la WO) despachan primero el ciclo pendiente.
// - Anuncios aria-live: solo eventos del log (alarma, WO, duplicado, debajo del mínimo, regla
//   apagada, despeje, asignada, en proceso, completada), juntados por useAnnouncer.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { useMotionValue, type MotionValue } from 'motion/react'
import { useReducedEffects } from '../../components/effects'
import { useHeat } from '../../components/forge'
import { useAnnouncer } from '../../components/LiveRegion'
import { useLang } from '../../components/i18n'
import { fmtClock } from '../../lib/format'
import { coolingEase } from '../../lib/motion'
import {
  ALARM_AT,
  AP,
  CLEAR_AT,
  FUEL_LOW,
  FUEL_START,
  RANGE,
  RET_FINAL,
  RET_START,
  SAMPLE_SEC,
  WARM_AT,
  WINDOW_SEC,
  autoplayFrame,
  baseline,
  buildHistory,
  easeInOut,
  fmtElapsed,
  stepClock,
  type AlarmKind,
  type BridgeAction,
  type ClockStop,
  type BridgeState,
  type Sample,
  type ScenarioId,
  type Sev,
  type WorkOrder,
} from './model.ts'
import { activeWorkOrder, bridgeReducer, initialState, ledOn, previewCycle } from './reducer.ts'
import { COPY, type BridgeCopy } from './copy'

// ---------- Buffer de muestras (181 puntos a 2 min; ref, nunca estado de React) ----------
export class Samples {
  pts: Sample[] = []
  reset(pts: Sample[]) {
    this.pts = pts.slice()
  }
  /** Agrega una muestra por cada múltiplo de SAMPLE_SEC hasta `to` con el valor `v`. */
  advance(to: number, v: number) {
    const last = this.pts[this.pts.length - 1]
    let t = (last ? last.t : Math.floor(to / SAMPLE_SEC) * SAMPLE_SEC - SAMPLE_SEC) + SAMPLE_SEC
    if (t > to) return
    for (; t <= to; t += SAMPLE_SEC) this.pts.push({ t, v })
    const min = to - WINDOW_SEC - 2 * SAMPLE_SEC
    let i = 0
    while (i < this.pts.length - 2 && this.pts[i + 1].t < min) i++
    if (i) this.pts.splice(0, i)
  }
  /** Valor en t (interpolado entre muestras; `live` = punto "ahora"). */
  at(t: number, live: Sample): number {
    const p = this.pts
    if (t >= live.t) return live.v
    for (let i = p.length - 1; i >= 0; i--) {
      if (p[i].t <= t) {
        const b = i + 1 < p.length ? p[i + 1] : live
        const k = b.t === p[i].t ? 0 : (t - p[i].t) / (b.t - p[i].t)
        return p[i].v + (b.v - p[i].v) * k
      }
    }
    return p.length ? p[0].v : live.v
  }
}

// ---------- Bus de efectos de un solo disparo (chispas, bead, destello): sin renders ----------
export type BusEvent = { type: 'trip' } | { type: 'bead' } | { type: 'flash'; text: string } | { type: 'reset' }
export type Bus = { emit(e: BusEvent): void; on(fn: (e: BusEvent) => void): () => void }
function createBus(): Bus {
  const subs = new Set<(e: BusEvent) => void>()
  return {
    emit: (e) => subs.forEach((fn) => fn(e)),
    on: (fn) => {
      subs.add(fn)
      return () => {
        subs.delete(fn)
      }
    },
  }
}

function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {}
      const mq = window.matchMedia(query)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches,
    () => false,
  )
}

type Ev = { at: number; fn: () => void; done: boolean }
type Driver = {
  kind: 'autoplay' | 'scenario' | 'repair'
  /** ms del guion ya aplicados (frame + eventos hasta acá). */
  t: number
  duration: number
  frame(ms: number): void
  events: Ev[]
  onEnd(): void
}

export interface Bridge {
  state: BridgeState
  t: BridgeCopy
  reduced: boolean
  compact: boolean // < 768 px: gráfico 360×200, ventana de 2 h
  wide: boolean // ≥ 1100 px: 3 columnas + conduit
  ret: MotionValue<number>
  clock: MotionValue<number>
  fuel: MotionValue<number>
  heat: MotionValue<number>
  samples: Samples
  bus: Bus
  settled: ReadonlySet<string>
  hint: boolean
  pulseKey: number
  busy: boolean // corre un escenario o la devolución a banda (Break it deshabilitado)
  region: JSX.Element
  stageRef(el: HTMLElement | null): void
  chartRef(el: HTMLElement | null): void
  /** Slot de la WO (columna SHOP): en tablet el autoplay también lo espera en vista. */
  slotRef(el: HTMLElement | null): void
  titleRef: RefObject<HTMLHeadingElement>
  isFresh(id: string): boolean
  act: {
    drag(v: number): void
    dragEnd(): void
    setReturn(v: number): void
    step(delta: number): void
    scenario(id: ScenarioId): void
    setRule(on: boolean): void
    setMinSev(v: Sev): void
    advance(): void
    select(id: string): void
    dismissToast(): void
    /** "View as table / chart": una entrada del visitante (corta el autoplay en curso, §10.5). */
    view(): void
    replay(): void
    reset(): void
    watch(): void
  }
}

const STEP_MS = 50 // paso del avance rápido (efectos reducidos / interrupción): la rampa queda en la historia

// ---------- Tablet (768–1099): el gráfico va arriba a todo ancho y la WO abajo, ≈600 px más abajo ----------
// Ahí "el gráfico ≥50 %" no alcanza: la WO se forjaría fuera de pantalla. El autoplay espera también
// el slot de la WO en vista (regla de useForge: solo puede faltar su padding inferior) y "Watch it
// happen" / "Run it again" llevan la página adonde se ven juntos el cruce y la WO. Si la pantalla no
// los puede mostrar juntos (celular apaisado), queda la regla del gráfico solo, como en el celular.
const IO_STEPS = Array.from({ length: 51 }, (_, i) => i / 50) // umbrales cada 2 %
const SLOT_SLACK = 24 // px del slot que pueden faltar (padding inferior de la WO)
const SLOT_VH = 0.75 // …o que cubra el 75 % de una pantalla muy baja
const SLOT_TAIL = 16 // el sello cuelga 13 px bajo la WO
const ALARM_LINE = 0.47 // y(42 °F) / alto del gráfico de escritorio (99 / 210, HeatChart.geometry)
const NAV_ZONE = 88 // nav fija (64) + aire: lo mismo que el scroll-margin de los anchors

export function useBridge(): Bridge {
  const reduced = useReducedEffects()
  const lang = useLang()
  const t = COPY[lang]
  const compact = useMedia('(max-width: 767px)')
  const wide = useMedia('(min-width: 1100px)')

  const [state, setState] = useState<BridgeState>(() => initialState(reduced ? 'final' : 'initial'))
  const sRef = useRef(state)
  const ret = useMotionValue(state.ret)
  const clock = useMotionValue(state.clock)
  const fuel = useMotionValue(state.fuel)
  const [samples] = useState(() => {
    const s = new Samples()
    s.reset(buildHistory(reduced ? 'final' : 'initial'))
    return s
  })
  const [bus] = useState(createBus)
  const heatApi = useHeat()
  const { announce, region } = useAnnouncer()
  const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set(reduced ? ['WO-2041'] : []))
  const [hint, setHint] = useState(reduced)
  const [pulseKey, setPulseKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Refs de control (nunca causan renders).
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const tRef = useRef(t)
  tRef.current = t
  const drv = useRef<Driver | null>(null)
  const raf = useRef(0)
  const last = useRef(0)
  const paused = useRef(false)
  const instant = useRef(false) // avance rápido: sin chispas, bead ni destellos
  const armed = useRef(!reduced) // autoplay pendiente (una vez)
  const chartVisible = useRef(false)
  const slotSeen = useRef(false) // slot de la WO en vista (regla de useForge)
  const stageInView = useRef(false)
  const layout = useRef({ wide, compact })
  layout.current = { wide, compact }
  const cycleArmed = useRef(false)
  const cycleT = useRef<ReturnType<typeof setTimeout>[]>([]) // destello + ciclo en juego libre (sin guion)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const fresh = useRef<{ id: string; at: number } | null>(null)
  const lastTrip = useRef(0)
  const stageEl = useRef<HTMLElement | null>(null)
  const chartEl = useRef<HTMLElement | null>(null)
  const slotEl = useRef<HTMLElement | null>(null)
  const mounted = useRef(0)

  // ---------- reloj / retorno vivos ----------
  const moveClock = (c: number) => {
    if (c <= clock.get()) return
    samples.advance(c, ret.get())
    clock.set(c)
  }

  /** `fn` dentro de `ms`: en el guion en curso (ms del guion) o, sin guion, con un timeout. */
  const later = (ms: number, fn: () => void) => {
    const d = drv.current
    if (d) {
      d.events.push({ at: d.t + ms, fn, done: false })
      return
    }
    const id = setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
  }
  const clearCycleTimers = () => {
    cycleT.current.forEach(clearTimeout)
    cycleT.current = []
  }
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current.clear()
    clearCycleTimers()
  }

  // ---------- dispatch síncrono (los drivers leen siempre el estado actual) ----------
  const after = useRef<(prev: BridgeState, next: BridgeState, a: BridgeAction) => void>(() => {})
  const dispatch = useCallback((a: BridgeAction) => {
    const prev = sRef.current
    const next = bridgeReducer(prev, a)
    if (next === prev) return
    sRef.current = next
    setState(next)
    if (a.type !== 'RESET') {
      if (next.clock > clock.get()) moveClock(next.clock)
      if (next.fuel !== prev.fuel) fuel.set(next.fuel)
    }
    after.current(prev, next, a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Lleva el reloj del reducer al reloj vivo (nunca hacia atrás). */
  const syncClock = () => {
    const c = Math.round(clock.get())
    const s = sRef.current
    if (c > s.clock) dispatch({ type: 'ADVANCE_CLOCK', seconds: c - s.clock })
  }
  /** Confirma al reducer el reloj y el retorno vivos. */
  const commit = () => {
    syncClock()
    dispatch({ type: 'SET_RETURN', value: ret.get() })
  }
  /** Puerta / combustible: la alarma queda sellada a la hora que muestra la cabecera. */
  const raiseAlarm = (kind: Exclude<AlarmKind, 'temp_deviation'>) => {
    syncClock()
    dispatch({ type: 'RAISE', kind })
  }

  /** Escribe el valor vivo; confirma solo si cruza la alarma (42.0) o el despeje (41.0). */
  const setLive = (v: number, c?: number) => {
    const val = Math.min(RANGE[1], Math.max(RANGE[0], v))
    if (c !== undefined) moveClock(Math.max(c, sRef.current.clock))
    if (val !== ret.get()) ret.set(val)
    const on = ledOn(sRef.current)
    if ((!on && val >= ALARM_AT) || (on && val <= CLEAR_AT)) commit()
  }

  // ---------- ciclo de alertas (bead 600 ms → ALERT_CYCLE) ----------
  /** El ciclo nunca adelanta el reloj del reducer al reloj vivo: este quedó en la hora de la
   *  alarma (el reloj de los guiones espera mientras el ciclo está armado) y ALERT_CYCLE suma
   *  exactamente 45 s. Solo confirma el retorno (snapshot de la WO). */
  const runCycle = () => {
    cycleArmed.current = false
    clearCycleTimers()
    dispatch({ type: 'SET_RETURN', value: ret.get() })
    dispatch({ type: 'ALERT_CYCLE' })
  }
  /** Despacha ya un ciclo armado en juego libre (el bead se corta): antes de una entrada que
   *  cambia la regla o el reloj, la alarma pendiente se resuelve con la regla que había. */
  const flushCycle = () => {
    if (!cycleArmed.current || drv.current) return
    runCycle()
  }
  const flash = () => {
    if (instant.current || reducedRef.current) return
    const e = previewCycle(sRef.current)[0]
    if (!e) return
    const tt = tRef.current
    const text =
      e.kind === 'match'
        ? tt.flashMatch(e.sev!, e.min!)
        : e.kind === 'below'
          ? tt.flashBelow(e.sev!, e.min!)
          : e.kind === 'rule-off'
            ? tt.flashRuleOff
            : tt.flashDup
    bus.emit({ type: 'flash', text })
  }
  const scheduleCycle = () => {
    if (cycleArmed.current) return
    cycleArmed.current = true
    if (instant.current || reducedRef.current) {
      if (drv.current) later(0, runCycle)
      else runCycle()
      return
    }
    bus.emit({ type: 'bead' })
    if (drv.current) {
      later(300, flash)
      later(600, runCycle)
    } else {
      cycleT.current = [setTimeout(flash, 300), setTimeout(runCycle, 600)]
    }
  }

  // ---------- efectos de cada transición (anuncios, Trip, forja) ----------
  after.current = (prev, next, a) => {
    if (a.type === 'RESET') return
    const tt = tRef.current
    const fresh0 = next.log.filter((e) => e.id > prev.seq).reverse()
    for (const e of fresh0) {
      const wo = e.wo ? next.wos.find((w) => w.id === e.wo) : undefined
      switch (e.kind) {
        case 'alarm':
          announce(tt.annAlarm(e.alarm!, e.sev!))
          if (e.alarm === 'temp_deviation') trip()
          if (drv.current?.kind !== 'autoplay') scheduleCycle()
          break
        case 'match':
          announce(tt.annOpened(e.wo!, wo?.priority === 'high'))
          forged(e.wo!)
          break
        case 'below':
          announce(tt.toastBelow(e.alarm!, e.sev!, e.min!))
          break
        case 'rule-off':
          announce(tt.toastRuleOff)
          break
        case 'duplicate':
          announce(tt.toastDup(e.wo!))
          break
        case 'cleared':
          announce(
            next.toast?.kind === 'cleared-open' && next.toast.id === e.id
              ? tt.toastCleared(fmtClock(e.at), next.toast.wo!)
              : tt.annCleared(fmtClock(e.at)),
          )
          break
        case 'assigned':
          announce(tt.annAssigned(e.wo!, fmtClock(wo?.scheduledFor ?? e.at)))
          break
        case 'started':
          announce(tt.annStarted(e.wo!))
          break
        case 'completed':
          announce(tt.annCompleted(e.wo!))
          if (prev.loopClosedAt == null && next.loopClosedAt != null)
            announce(tt.loopClosed(fmtElapsed(next.loopClosedAt - (next.sessionStart ?? mounted.current))))
          break
      }
    }
  }

  const trip = () => {
    if (instant.current || reducedRef.current) return
    const now = performance.now()
    if (now - lastTrip.current < 1200) return // un Trip de 16 chispas por cruce, nunca una ráfaga continua
    lastTrip.current = now
    bus.emit({ type: 'trip' })
  }

  const forged = (id: string) => {
    if (!instant.current && !reducedRef.current) {
      fresh.current = { id, at: performance.now() }
      heatApi.strike()
    }
    const settle = () => setSettled((s) => (s.has(id) ? s : new Set(s).add(id)))
    if (instant.current || reducedRef.current) settle()
    else later(600, settle) // sello + stepper en Open (a los 3100 ms del guion)
  }

  // ---------- runner rAF ----------
  /** Lleva el guion hasta `to` ms. Antes de cada evento se aplica frame(at): el evento ve el
   *  mundo en su ms exacto (p. ej. el snapshot de WO-2041 siempre lee el retorno de los 2500 ms). */
  const advanceTo = (d: Driver, to: number) => {
    for (;;) {
      if (drv.current !== d) return
      let e: Ev | null = null
      for (const x of d.events) if (!x.done && x.at <= to && (!e || x.at < e.at)) e = x
      if (!e) break
      if (e.at > d.t) {
        d.t = e.at
        d.frame(Math.min(d.t, d.duration))
        if (drv.current !== d) return
      }
      e.done = true
      e.fn()
    }
    if (to > d.t) {
      d.t = to
      d.frame(Math.min(to, d.duration))
    }
  }
  const finished = (d: Driver) => drv.current === d && d.t >= d.duration && d.events.every((e) => e.done)
  const endDriver = (d: Driver) => {
    if (drv.current !== d) return
    drv.current = null
    d.onEnd()
  }
  const loop = (now: number) => {
    raf.current = 0
    const d = drv.current
    if (!d || paused.current) return
    // Tiempo real (§10.5: ms reales). Solo un frame trabado > 250 ms se trata como pausa.
    const dt = Math.min(250, Math.max(0, now - last.current))
    last.current = now
    advanceTo(d, d.t + dt)
    if (drv.current !== d) return
    if (finished(d)) endDriver(d)
    else raf.current = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (raf.current || !drv.current || paused.current) return
    last.current = performance.now()
    raf.current = requestAnimationFrame(loop)
  }
  const stopLoop = () => {
    if (raf.current) cancelAnimationFrame(raf.current)
    raf.current = 0
  }
  /** Avance rápido síncrono: aplica el resultado del guion (con su rampa en la historia). */
  const fastForward = (d: Driver) => {
    stopLoop()
    const was = instant.current
    instant.current = true
    let guard = 0
    while (drv.current === d && guard++ < 2000) {
      advanceTo(d, d.t + STEP_MS)
      if (finished(d)) endDriver(d)
    }
    instant.current = was
  }
  const startDriver = (d: Driver) => {
    stopLoop()
    drv.current = d
    d.t = 0
    d.frame(0)
    advanceTo(d, 0)
    if (drv.current !== d) return
    if (instant.current || reducedRef.current) fastForward(d)
    else kick()
  }
  /** Reloj sim de un guion por paradas [ms, reloj]. Espera mientras hay un ciclo armado (el ciclo
   *  suma sus 45 s) y después recupera hasta la parada: nunca salta ni retrocede. */
  const scriptClock = (stops: ReadonlyArray<ClockStop>) => {
    let prev = 0
    return (ms: number) => {
      if (ms <= prev) return
      const from = prev
      prev = ms
      if (cycleArmed.current) return
      moveClock(stepClock(clock.get(), stops, from, ms))
    }
  }

  // ---------- RESET ----------
  const resetTo = (mode: 'initial' | 'final') => {
    stopLoop()
    drv.current = null
    clearTimers()
    cycleArmed.current = false
    fresh.current = null
    samples.reset(buildHistory(mode))
    dispatch({ type: 'RESET', mode })
    const s = sRef.current
    clock.set(s.clock)
    ret.set(s.ret)
    fuel.set(s.fuel)
    heatApi.reset()
    setSettled(new Set(mode === 'final' ? ['WO-2041'] : []))
    setHint(mode === 'final')
    setBusy(false)
    bus.emit({ type: 'reset' })
  }

  // ---------- autoplay (§10.5) ----------
  const autoplay = (): Driver => ({
    kind: 'autoplay',
    t: 0,
    duration: AP.end,
    frame(ms) {
      const f = autoplayFrame(ms)
      setLive(f.ret, f.clock) // el cruce de 42.0 (≈1800 ms, 02:14:07) confirma la alarma solo
    },
    events: [
      { at: AP.bead, fn: () => void (instant.current || bus.emit({ type: 'bead' })), done: false },
      { at: AP.flash, fn: flash, done: false },
      // 02:14:07 + 45 s = 02:14:52. Se dispara con el retorno exacto de los 2500 ms: snapshot 46.1 °F.
      { at: AP.cycle, fn: runCycle, done: false },
    ],
    onEnd() {
      const f = autoplayFrame(AP.end)
      setLive(f.ret, f.clock)
      commit()
      dispatch({ type: 'PHASE', phase: 'free', now: Date.now() })
      setHint(true)
    },
  })

  /** Tablet: scrollTop desde el que se ven juntos el cruce (línea de alarma, debajo de la nav) y la
   *  WO entera con su sello; si también entran el botón y el hint, ahí. null fuera de tablet o si la
   *  pantalla no los puede mostrar juntos. */
  const slotView = (): number | null => {
    const { wide: w, compact: c } = layout.current
    const ce = chartEl.current
    const se = slotEl.current
    if (w || c || !ce || !se || typeof window === 'undefined') return null
    const rc = ce.getBoundingClientRect()
    const rs = se.getBoundingClientRect()
    if (!rc.height || !rs.height) return null
    const y = window.scrollY
    const vh = window.innerHeight
    const floor = y + rs.bottom + SLOT_TAIL - vh // la WO y su sello entran por abajo
    const ceil = y + rc.top + rc.height * ALARM_LINE - NAV_ZONE // la línea de alarma sigue a la vista
    if (floor > ceil) return null
    const row = se.nextElementSibling // fila de acción + hint
    const ideal = row ? y + row.getBoundingClientRect().bottom + 12 - vh : floor
    return Math.max(floor, Math.min(ideal, ceil))
  }

  const maybeStart = () => {
    if (!armed.current || drv.current || reducedRef.current) return
    if (!chartVisible.current || document.hidden) return
    if (!slotSeen.current && slotView() != null) return // tablet: la WO también en vista
    armed.current = false
    dispatch({ type: 'PHASE', phase: 'autoplay' })
    setPulseKey((k) => k + 1)
    startDriver(autoplay())
  }

  const updatePaused = () => {
    const p = typeof document !== 'undefined' && (document.hidden || !stageInView.current)
    if (p !== paused.current) {
      paused.current = p
      if (p) stopLoop()
      else kick()
    }
    maybeStart()
  }

  // ---------- escenarios "Break it" (§10.6.3) ----------
  const scenarioDriver = (id: ScenarioId): Driver => {
    const s0 = sRef.current
    const c0 = Math.max(clock.get(), s0.clock)
    const r0 = ret.get()
    const ev = (at: number, fn: () => void): Ev => ({ at, fn, done: false })
    const done = () => {
      dispatch({ type: 'PHASE', phase: 'free' })
      setBusy(false)
    }
    if (id === 'compressor') {
      const target = Math.max(r0, RET_FINAL)
      const tick = scriptClock([[2400, c0 + 720]]) // reloj +12 min (espera durante el ciclo)
      return {
        kind: 'scenario',
        t: 0,
        duration: 2400,
        frame(ms) {
          tick(ms)
          setLive(r0 + (target - r0) * easeInOut(ms / 2400))
        },
        events: [],
        onEnd() {
          setLive(target)
          commit()
          done()
        },
      }
    }
    if (id === 'door') {
      const up = Math.max(r0, Math.min(r0 + 6, 40))
      const back = r0 > WARM_AT ? r0 : baseline(c0 + 720)
      const tick = scriptClock([
        [1500, c0 + 360], // puerta abierta 6 min sim
        [3000, c0 + 720],
      ])
      return {
        kind: 'scenario',
        t: 0,
        duration: 3000,
        frame(ms) {
          tick(ms)
          if (ms <= 1500) setLive(r0 + (up - r0) * easeInOut(ms / 1500))
          else setLive(up + (back - up) * easeInOut((ms - 1500) / 1500))
        },
        events: [
          ev(0, () => {
            dispatch({ type: 'SET_DOOR', door: 'open' })
            raiseAlarm('door_open')
          }),
          ev(1500, () => {
            commit()
            dispatch({ type: 'SET_DOOR', door: 'closed' }) // al final (sim +6 min)
          }),
        ],
        onEnd() {
          setLive(back)
          commit()
          done()
        },
      }
    }
    // fuel: 62 → 19 % en 900 ms, alarma sev 1 al final
    return {
      kind: 'scenario',
      t: 0,
      duration: 900,
      frame(ms) {
        fuel.set(FUEL_START - (FUEL_START - 19) * easeInOut(ms / 900))
      },
      events: [
        ev(0, () => dispatch({ type: 'SET_FUEL', value: FUEL_START })),
        ev(900, () => {
          dispatch({ type: 'SET_FUEL', value: 19 })
          raiseAlarm('fuel_low')
        }),
      ],
      onEnd: done,
    }
  }

  // ---------- reparación al completar (Quench + devolución a banda, §10.6.5) ----------
  const repairDriver = (wo: WorkOrder): Driver | null => {
    const c0 = Math.max(clock.get(), sRef.current.clock)
    const r0 = ret.get()
    const done = () => {
      dispatch({ type: 'PHASE', phase: 'free' })
      setBusy(false)
    }
    const pull = (target: number): Driver => {
      const tick = scriptClock([[2000, c0 + 1080]]) // pull-down: +18 min sim
      return {
        kind: 'repair',
        t: 0,
        duration: 2000,
        frame(ms) {
          tick(ms)
          setLive(r0 + (target - r0) * coolingEase(ms / 2000))
        },
        events: [],
        onEnd() {
          setLive(target)
          commit()
          done()
        },
      }
    }
    if (wo.kind === 'temp_deviation') return r0 > RET_START ? pull(RET_START) : null
    if (wo.kind === 'door_open') {
      if (sRef.current.door === 'open') dispatch({ type: 'SET_DOOR', door: 'closed' })
      return r0 > WARM_AT && !ledOn(sRef.current) ? pull(baseline(c0 + 1080)) : null
    }
    const f0 = Math.min(fuel.get(), FUEL_LOW)
    return {
      kind: 'repair',
      t: 0,
      duration: 900,
      frame(ms) {
        fuel.set(f0 + (96 - f0) * easeInOut(ms / 900))
      },
      events: [],
      onEnd() {
        dispatch({ type: 'SET_FUEL', value: 96 })
        done()
      },
    }
  }

  // ---------- entradas del visitante ----------
  /** Toda entrada: corta el autoplay (→ cuadro final), completa un guion en curso y abre la sesión.
   *  `flush`: además despacha antes el ciclo de alertas pendiente (entradas que cambian la regla
   *  o el reloj). Las que solo mueven el retorno no lo apuran: una alarma que se despeja antes
   *  del ciclo no abre WO, como en reefer_wo.sync. */
  const input = (fn: () => void, flush = true) => {
    const d = drv.current
    if (d?.kind === 'autoplay') resetTo('final')
    else if (d) fastForward(d)
    if (flush) flushCycle()
    armed.current = false
    if (sRef.current.sessionStart == null) dispatch({ type: 'PHASE', phase: 'free', now: Date.now() })
    fn()
  }

  /** RESET + autoplay (con efectos reducidos: cuadro final, sin autoplay). */
  const restart = () => {
    if (reducedRef.current) {
      armed.current = false
      resetTo('final')
      return
    }
    resetTo('initial')
    armed.current = true
    maybeStart() // arranca ya si el gráfico está ≥50 % en vista; si no, al entrar
  }
  const scrollToStage = () =>
    stageEl.current?.scrollIntoView({ behavior: reducedRef.current ? 'auto' : 'smooth', block: 'start' })
  /** Lleva la página al cruce + la WO (tablet) o, si no, al stage. Solo la ventana se desplaza. */
  const scrollToDemo = () => {
    const top = slotView()
    if (top == null) scrollToStage()
    else window.scrollTo({ top, behavior: reducedRef.current ? 'auto' : 'smooth' })
  }

  const act = {
    drag(v: number) {
      input(() => setLive(Math.round(v * 10) / 10), false)
    },
    dragEnd() {
      commit()
    },
    setReturn(v: number) {
      input(() => {
        setLive(v)
        commit()
      }, false)
    },
    step(delta: number) {
      input(() => {
        setLive(Math.round((ret.get() + delta) * 10) / 10)
        commit()
      }, false)
    },
    scenario(id: ScenarioId) {
      if (drv.current && drv.current.kind !== 'autoplay') return // aria-disabled mientras corre otro guion
      input(() => {
        dispatch({ type: 'PHASE', phase: 'scenario' })
        setBusy(!reducedRef.current)
        startDriver(scenarioDriver(id))
      })
    },
    setRule(on: boolean) {
      input(() => dispatch({ type: 'SET_RULE', on }))
    },
    setMinSev(v: Sev) {
      input(() => dispatch({ type: 'SET_MIN_SEV', value: v }))
    },
    advance() {
      input(() => {
        const wo = activeWorkOrder(sRef.current)
        if (!wo || wo.status === 'completed') return
        setHint(false)
        dispatch({ type: 'ADVANCE_WO', id: wo.id, now: Date.now() })
        if (wo.status === 'in_progress') {
          heatApi.quench()
          const r = repairDriver(wo)
          if (r) {
            dispatch({ type: 'PHASE', phase: 'scenario' })
            setBusy(!reducedRef.current)
            startDriver(r)
          }
        }
      })
    },
    select(id: string) {
      input(() => dispatch({ type: 'SELECT_WO', id }), false)
    },
    dismissToast() {
      dispatch({ type: 'DISMISS_TOAST' })
    },
    view() {
      // Cambiar a tabla durante el autoplay salta al cuadro final (§10.5); antes, no lo desarma.
      if (drv.current?.kind === 'autoplay') input(() => {}, false)
    },
    /** "Run it again" (vive en el cierre, que desaparece con el RESET): el foco pasa al título del
     *  instrumento y, si el gráfico (en tablet: o la WO) no está en vista, la página vuelve al
     *  demo para que el autoplay arranque. */
    replay() {
      const tablet = slotView() != null
      if (!chartVisible.current || (tablet && !slotSeen.current)) scrollToDemo()
      titleRef.current?.focus({ preventScroll: true })
      restart()
    },
    reset() {
      armed.current = false // un autoplay pendiente nunca corre sobre el cuadro final
      resetTo('final')
    },
    watch() {
      scrollToDemo()
      if (reducedRef.current) {
        titleRef.current?.focus({ preventScroll: true })
        return
      }
      restart()
    },
  }
  const actRef = useRef(act)
  actRef.current = act
  // Identidad estable para los hijos; cada llamada usa la versión más nueva.
  const stableAct = useMemo<Bridge['act']>(
    () => ({
      drag: (v) => actRef.current.drag(v),
      dragEnd: () => actRef.current.dragEnd(),
      setReturn: (v) => actRef.current.setReturn(v),
      step: (d) => actRef.current.step(d),
      scenario: (id) => actRef.current.scenario(id),
      setRule: (on) => actRef.current.setRule(on),
      setMinSev: (v) => actRef.current.setMinSev(v),
      advance: () => actRef.current.advance(),
      select: (id) => actRef.current.select(id),
      dismissToast: () => actRef.current.dismissToast(),
      view: () => actRef.current.view(),
      replay: () => actRef.current.replay(),
      reset: () => actRef.current.reset(),
      watch: () => actRef.current.watch(),
    }),
    [],
  )

  // ---------- visibilidad: autoplay al ≥50 % del gráfico (tablet: y la WO); pausa fuera de vista / pestaña oculta ----------
  const io = useRef<IntersectionObserver | null>(null)
  const ensureIO = () => {
    if (io.current || typeof IntersectionObserver === 'undefined') return io.current
    io.current = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.target === chartEl.current) chartVisible.current = e.isIntersecting && e.intersectionRatio >= 0.5
          if (e.target === stageEl.current) stageInView.current = e.isIntersecting
          if (e.target === slotEl.current) {
            const vh = e.rootBounds?.height || window.innerHeight
            const seen = e.isIntersecting ? e.intersectionRect.height + 0.5 : 0 // +0.5: redondeo subpíxel
            slotSeen.current = seen >= Math.min(e.boundingClientRect.height - SLOT_SLACK, vh * SLOT_VH)
          }
        }
        updatePausedRef.current()
      },
      { threshold: IO_STEPS },
    )
    return io.current
  }
  const updatePausedRef = useRef(updatePaused)
  updatePausedRef.current = updatePaused
  const stageRef = useCallback((el: HTMLElement | null) => {
    if (stageEl.current && io.current) io.current.unobserve(stageEl.current)
    stageEl.current = el
    if (el) ensureIO()?.observe(el)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const chartRef = useCallback((el: HTMLElement | null) => {
    if (chartEl.current && io.current) io.current.unobserve(chartEl.current)
    chartEl.current = el
    if (el) ensureIO()?.observe(el)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const slotRef = useCallback((el: HTMLElement | null) => {
    if (slotEl.current && io.current) io.current.unobserve(slotEl.current)
    slotEl.current = el
    if (el) ensureIO()?.observe(el)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    mounted.current = Date.now()
    const onVis = () => updatePausedRef.current()
    document.addEventListener('visibilitychange', onVis)
    // StrictMode desmonta y vuelve a montar: reponer el observer.
    if (!io.current) {
      const o = ensureIO()
      if (o && stageEl.current) o.observe(stageEl.current)
      if (o && chartEl.current) o.observe(chartEl.current)
      if (o && slotEl.current) o.observe(slotEl.current)
    }
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      io.current?.disconnect()
      io.current = null
      stopLoop()
      clearTimers()
      cycleArmed.current = false // sus timers/eventos se fueron: el próximo ciclo se puede armar
      // Un guion a medias al desmontar se descarta; el próximo montaje arranca de cero.
      if (drv.current) {
        drv.current = null
        armed.current = !reducedRef.current
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Toast: se cierra solo a los 4 s.
  useEffect(() => {
    if (!state.toast) return
    const id = setTimeout(() => dispatch({ type: 'DISMISS_TOAST' }), 4000)
    return () => clearTimeout(id)
  }, [state.toast, dispatch])

  // Efectos reducidos activados en caliente: cuadro final, todo instantáneo.
  const prevReduced = useRef(reduced)
  useEffect(() => {
    if (prevReduced.current === reduced) return
    prevReduced.current = reduced
    if (!reduced) return
    armed.current = false
    const d = drv.current
    if (d?.kind === 'autoplay' || sRef.current.phase === 'idle') resetTo('final')
    else if (d) fastForward(d)
    clearTimers()
    if (cycleArmed.current) runCycle() // un ciclo a medias se resuelve ya (45 s después de su alarma)
    // Cuadro final más informativo: toda WO ya sellada (un sello pendiente no se pierde).
    setSettled(new Set(sRef.current.wos.map((w) => w.id)))
    heatApi.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced])

  const isFresh = useCallback(
    (id: string) => !reducedRef.current && fresh.current?.id === id && performance.now() - fresh.current.at < 700,
    [],
  )

  return {
    state,
    t,
    reduced,
    compact,
    wide,
    ret,
    clock,
    fuel,
    heat: heatApi.heat,
    samples,
    bus,
    settled,
    hint,
    pulseKey,
    busy,
    region,
    stageRef,
    chartRef,
    slotRef,
    titleRef,
    isFresh,
    act: stableAct,
  }
}
