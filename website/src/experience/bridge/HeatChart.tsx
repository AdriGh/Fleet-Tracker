// El Puente · gráfico del aire de retorno (spec §10.8, §10.6.1, §10.6.8).
// - SVG (viewBox 600×210; 360×200 con ventana de 2 h en mobile): banda en rango, setpoint,
//   alarma, área roja recortada sobre 42 °F, suministro y la línea de retorno con gradiente
//   vertical de paradas duras (ink-2 → heat-warm sobre 38 → brand sobre 42): el color sale de
//   la temperatura sin cálculo por frame.
// - El retorno y el reloj (MotionValues) escriben `d` y transforms por ref: cero renders por frame.
// - Labels, handle y chip son HTML sobre el SVG (texto nítido; el handle mide 14 px y su área
//   de toque 44×44 en px reales). touch-action: none SOLO en el área del handle.
// - El control accesible es un <input type="range"> nativo visualmente oculto.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { m } from 'motion/react'
import { useSparks } from '../../components/sparks'
import { fmtClock, fmtTemp } from '../../lib/format'
import { EASE } from '../../lib/motion'
import {
  ALARM_AT,
  RANGE,
  SETPOINT,
  WARM_AT,
  WINDOW_SEC,
  WINDOW_SEC_COMPACT,
  Y_DOMAIN,
  retState,
  supplyOf,
  type RetState,
} from './model.ts'
import { ledOn, tempAlarm } from './reducer.ts'
import type { Bridge } from './useBridge'

const PAD = { l: 34, r: 16, t: 10, b: 22 }
const SPAN = Y_DOMAIN[1] - Y_DOMAIN[0] // 32 °F

export function geometry(compact: boolean) {
  const W = compact ? 360 : 600
  const H = compact ? 200 : 210
  const win = compact ? WINDOW_SEC_COMPACT : WINDOW_SEC
  const w = W - PAD.l - PAD.r
  const h = H - PAD.t - PAD.b
  const Y = (T: number) => PAD.t + ((Y_DOMAIN[1] - T) / SPAN) * h
  return { W, H, win, w, h, Y, xNow: PAD.l + w }
}

const f1 = (n: number) => Math.round(n * 10) / 10
const pct = (n: number, of: number) => `${(n / of) * 100}%`

const TONE: Record<RetState, string> = {
  'in-range': 'var(--color-ink)',
  warming: 'var(--color-heat-warm)',
  alarm: 'var(--color-brand)',
}

export function HeatChart({ bridge, table }: { bridge: Bridge; table: boolean }) {
  const { state, t, compact, reduced, ret, clock, samples, act } = bridge
  const g = geometry(compact)
  const uid = useId().replace(/:/g, '')
  const alarm = tempAlarm(state)
  const alarmOn = ledOn(state)
  const sparks = useSparks()

  const box = useRef<HTMLDivElement | null>(null)
  const line = useRef<SVGPathElement>(null)
  const area = useRef<SVGPathElement>(null)
  const supply = useRef<SVGPathElement>(null)
  const hit = useRef<HTMLDivElement>(null)
  const knob = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const ring = useRef<HTMLSpanElement>(null)
  const chip = useRef<HTMLDivElement>(null)
  const chipLabel = useRef<HTMLSpanElement>(null)
  const range = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null) // tabla alternativa (scroll interno)
  const tableMode = useRef(table)
  tableMode.current = table
  const size = useRef({ w: 0, h: 0 })
  const chipW = useRef(0) // ancho del chip: se mide en eventos/resize, nunca por frame
  const live = useRef({ alarmOn, raisedAt: alarm?.raisedAt ?? null, g, t })
  live.current = { alarmOn, raisedAt: alarm?.raisedAt ?? null, g, t }

  // ---------- dibujo por ref (coalescido en una microtarea por tick) ----------
  const queued = useRef(false)
  const last = useRef({ v: '', tone: '', chip: '' })
  const draw = useCallback(() => {
    queued.current = false
    const { g, alarmOn, raisedAt, t } = live.current
    const now = clock.get()
    const v = ret.get()
    const t0 = now - g.win
    const X = (tt: number) => PAD.l + ((tt - t0) / g.win) * g.w
    const y42 = g.Y(ALARM_AT)
    if (line.current && area.current && supply.current) {
      let d = ''
      let s = ''
      let first = -1
      for (const p of samples.pts) {
        if (p.t >= now) break
        if (p.t < t0 - 240) continue
        const x = f1(X(p.t))
        if (first < 0) first = x
        d += `${d ? 'L' : 'M'}${x} ${f1(g.Y(p.v))}`
        s += `${s ? 'L' : 'M'}${x} ${f1(g.Y(supplyOf(p.v, p.t)))}`
      }
      const xn = f1(g.xNow)
      d += `${d ? 'L' : 'M'}${xn} ${f1(g.Y(v))}`
      s += `${s ? 'L' : 'M'}${xn} ${f1(g.Y(supplyOf(v, now)))}`
      line.current.setAttribute('d', d)
      supply.current.setAttribute('d', s)
      area.current.setAttribute('d', `M${first < 0 ? xn : first} ${f1(y42)}L${d.slice(1)}L${xn} ${f1(y42)}Z`)
    }
    const { w: bw, h: bh } = size.current
    const sx = bw / g.W
    const sy = bh / g.H
    const state = retState(v, alarmOn)
    if (hit.current && bw) {
      hit.current.style.transform = `translate(${f1(g.xNow * sx - 22)}px, ${f1(g.Y(v) * sy - 22)}px)`
    }
    if (state !== last.current.tone) {
      last.current.tone = state
      if (knob.current) knob.current.style.borderColor = state === 'alarm' ? 'var(--color-brand)' : 'var(--color-ink)'
      if (tip.current) tip.current.style.background = state === 'alarm' ? 'var(--color-brand-bright)' : 'var(--color-ink-2)'
    }
    if (chip.current) {
      // El chip cuelga a la izquierda del cruce; si no entra, a la derecha; si no entra de ningún
      // lado (p. ej. el cruce a mitad del gráfico con el ciclo cerrado), del lado con más aire y
      // corrido lo justo para quedar dentro. Solo se oculta si el cruce salió de la ventana.
      const xc = raisedAt == null ? -1 : X(raisedAt)
      const inPlot = raisedAt != null && bw > 0 && xc >= PAD.l - 0.5 && xc <= g.xNow + 0.5
      chip.current.style.opacity = inPlot ? '1' : '0'
      if (inPlot) {
        const px = xc * sx
        const L = chipW.current
        const lo = PAD.l * sx - 4
        const hi = g.xNow * sx + 4
        const overL = lo - (px - 7 - L) // > 0: colgado a la izquierda se sale del gráfico
        const overR = px + 7 + L - hi // > 0: colgado a la derecha se sale
        const side = overL <= 0 || (overR > 0 && px - lo >= hi - px) ? 'left' : 'right'
        const shift = side === 'left' ? Math.max(0, overL) : -Math.max(0, overR)
        chip.current.style.transform = `translate(${f1(px)}px, ${f1(y42 * sy)}px)`
        if (chip.current.dataset.side !== side) chip.current.dataset.side = side
        const tr = shift ? `${f1(shift)}px 0px` : ''
        if (chipLabel.current && last.current.chip !== tr) {
          last.current.chip = tr
          chipLabel.current.style.translate = tr // propiedad `translate`: no pisa el transform del Stamp
        }
      }
    }
    const r = range.current
    if (r) {
      const vt = t.valueText(v, v - SETPOINT)
      if (vt !== last.current.v) {
        last.current.v = vt
        r.value = String(v)
        r.setAttribute('aria-valuetext', vt)
      }
    }
  }, [clock, ret, samples])
  const schedule = useCallback(() => {
    if (queued.current) return
    queued.current = true
    queueMicrotask(draw)
  }, [draw])

  const measure = () => {
    const el = box.current
    if (el) size.current = { w: el.clientWidth, h: el.clientHeight }
    chipW.current = chipLabel.current?.offsetWidth ?? 0
  }
  useLayoutEffect(() => {
    measure()
    draw()
    const a = ret.on('change', schedule)
    const b = clock.on('change', schedule)
    return () => {
      a()
      b()
    }
  }, [ret, clock, draw, schedule])
  // Eventos discretos que cambian el dibujo (alarma, modo compacto, vista de tabla, idioma).
  useLayoutEffect(() => {
    last.current.v = ''
    last.current.tone = ''
    last.current.chip = '-' // el chip puede ser otro nodo (nuevo cruce): reescribir su corrimiento
    measure()
    draw()
    // Cambio de vista con el slider enfocado: el anillo pasa al proxy que corresponde.
    if (range.current && document.activeElement === range.current) showRing(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alarmOn, alarm?.raisedAt, compact, table, t, draw])

  // Tamaño real del recuadro (px) para el handle y el chip; el SVG escala solo.
  const setBox = useCallback(
    (el: HTMLDivElement | null) => {
      box.current = el
      bridge.chartRef(el)
    },
    [bridge.chartRef],
  )
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      measure()
      draw()
    })
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw])

  // Trip: 16 chispas en el handle (el SparkLayer ni existe con efectos reducidos).
  useEffect(
    () =>
      bridge.bus.on((e) => {
        if (e.type !== 'trip' || !knob.current) return
        const r = knob.current.getBoundingClientRect()
        if (!r.width) return
        sparks({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, { count: 16, angle: -90, spread: 150 })
      }),
    [bridge.bus, sparks],
  )

  // ---------- arrastre a mano (pointer events, throttle por rAF) ----------
  const drag = useRef<{ id: number; top: number; height: number; y: number; raf: number } | null>(null)
  const apply = (clientY: number) => {
    const d = drag.current
    if (!d || !d.height) return
    const yUnits = ((clientY - d.top) / d.height) * live.current.g.H
    const T = Y_DOMAIN[1] - ((yUnits - PAD.t) / live.current.g.h) * SPAN
    act.drag(Math.min(RANGE[1], Math.max(RANGE[0], T)))
  }
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !box.current) return
    e.preventDefault()
    const r = box.current.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, top: r.top, height: r.height, y: e.clientY, raf: 0 }
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    d.y = e.clientY
    if (!d.raf)
      d.raf = requestAnimationFrame(() => {
        if (drag.current) {
          drag.current.raf = 0
          apply(drag.current.y)
        }
      })
  }
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (d.raf) cancelAnimationFrame(d.raf)
    if (d.y !== e.clientY || d.raf) apply(e.clientY)
    drag.current = null
    act.dragEnd()
  }
  useEffect(() => () => {
    if (drag.current?.raf) cancelAnimationFrame(drag.current.raf)
  }, [])

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      act.step(e.key === 'PageUp' ? 5 : -5)
    }
  }
  /** Foco visible por proxy (§5.5, WCAG 2.4.7): en el gráfico, anillo brand en el handle; en la
   *  tabla, anillo brand en la caja (y la fila "ahora", la que mueve el slider, queda a la vista). */
  const showRing = (on: boolean) => {
    if (ring.current) ring.current.style.opacity = on ? '1' : '0'
    box.current?.toggleAttribute('data-range-focus', on && tableMode.current)
    const sc = scroller.current
    if (on && tableMode.current && sc) sc.scrollTop = sc.scrollHeight
  }

  // ---------- geometría estática ----------
  const y42 = g.Y(ALARM_AT)
  const y38 = g.Y(WARM_AT)
  const y30 = g.Y(SETPOINT - 4)
  const y34 = g.Y(SETPOINT)
  const base = g.H - PAD.b
  const gridTemps = [26, 34, 42, 50, 58]
  const axis = compact ? t.axisCompact : t.axis
  const label = 'pointer-events-none absolute whitespace-nowrap font-mono text-[10px] leading-none text-faint tnum'
  const desc = t.chartDesc(
    state.ret,
    state.ret - SETPOINT,
    alarmOn && alarm ? fmtClock(alarm.raisedAt) : null,
    state.ret > WARM_AT,
  )

  return (
    <div
      ref={setBox}
      className={`relative w-full select-none rounded-[10px] data-[range-focus]:outline-2 data-[range-focus]:outline-offset-2 data-[range-focus]:outline-brand ${
        compact ? 'aspect-[360/200]' : 'aspect-[600/210]'
      }`}
    >
      {/* Control accesible: slider nativo (↑→ +0.5, ↓← −0.5, PageUp/PageDown ±5, Home/End). */}
      <input
        ref={range}
        type="range"
        className="sr-only"
        min={RANGE[0]}
        max={RANGE[1]}
        step={0.5}
        defaultValue={state.ret}
        aria-label={t.rangeLabel}
        aria-valuetext={t.valueText(state.ret, state.ret - SETPOINT)}
        onChange={(e) => act.setReturn(e.currentTarget.valueAsNumber)}
        onKeyDown={onKey}
        onFocus={() => showRing(true)}
        onBlur={() => showRing(false)}
      />
      {table ? (
        <ChartTable bridge={bridge} scrollRef={scroller} />
      ) : (
        <>
          <svg
            viewBox={`0 0 ${g.W} ${g.H}`}
            className="absolute inset-0 h-full w-full overflow-visible"
            role="img"
            aria-labelledby={`${uid}-t ${uid}-d`}
          >
            <title id={`${uid}-t`}>{compact ? t.chartTitleCompact : t.chartTitle}</title>
            <desc id={`${uid}-d`}>{desc}</desc>
            <defs>
              <linearGradient id={`${uid}-heat`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={g.H}>
                <stop offset={0} style={{ stopColor: 'var(--color-brand)' }} />
                <stop offset={y42 / g.H} style={{ stopColor: 'var(--color-brand)' }} />
                <stop offset={y42 / g.H} style={{ stopColor: 'var(--color-heat-warm)' }} />
                <stop offset={y38 / g.H} style={{ stopColor: 'var(--color-heat-warm)' }} />
                <stop offset={y38 / g.H} style={{ stopColor: 'var(--color-ink-2)' }} />
                <stop offset={1} style={{ stopColor: 'var(--color-ink-2)' }} />
              </linearGradient>
              <clipPath id={`${uid}-plot`}>
                <rect x={PAD.l} y={0} width={g.w + 1} height={base} />
              </clipPath>
              <clipPath id={`${uid}-above`}>
                <rect x={PAD.l} y={0} width={g.w + 1} height={y42} />
              </clipPath>
            </defs>
            {/* Banda en rango (setpoint ± 4) */}
            <rect x={PAD.l} y={y38} width={g.w} height={y30 - y38} className="fill-surface-2" />
            {gridTemps
              .filter((T) => T !== SETPOINT && T !== ALARM_AT)
              .map((T) => (
                <line
                  key={T}
                  x1={PAD.l}
                  x2={g.xNow}
                  y1={g.Y(T)}
                  y2={g.Y(T)}
                  className={T === Y_DOMAIN[0] ? 'stroke-line-strong' : 'stroke-line'}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            <line
              x1={PAD.l}
              x2={g.xNow}
              y1={y34}
              y2={y34}
              className="stroke-control"
              strokeWidth={1}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={g.xNow}
              x2={g.xNow}
              y1={PAD.t}
              y2={base}
              className="stroke-control"
              strokeWidth={1}
              strokeDasharray="2 3"
              vectorEffect="non-scaling-stroke"
            />
            <g clipPath={`url(#${uid}-plot)`}>
              <path ref={area} clipPath={`url(#${uid}-above)`} className="fill-brand" fillOpacity={0.12} />
              <path
                ref={supply}
                fill="none"
                className="stroke-gauge-info"
                strokeWidth={1.25}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
            <line
              x1={PAD.l}
              x2={g.xNow}
              y1={y42}
              y2={y42}
              className="stroke-brand"
              strokeWidth={1}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
            <g clipPath={`url(#${uid}-plot)`}>
              <path
                ref={line}
                fill="none"
                stroke={`url(#${uid}-heat)`}
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          </svg>
          {/* Labels (HTML: tamaño real, no escalan con el SVG) */}
          <div aria-hidden="true">
            {gridTemps.map((T) => (
              <span
                key={T}
                className={`${label} -translate-y-1/2 text-right`}
                style={{ top: pct(g.Y(T), g.H), right: pct(g.W - PAD.l + 6, g.W) }}
              >
                {T}
              </span>
            ))}
            {axis.map((a, i) => {
              const x = PAD.l + (g.w * i) / (axis.length - 1)
              const edge = i === 0 ? '' : i === axis.length - 1 ? '-translate-x-1/2' : '-translate-x-1/2'
              return (
                <span key={a} className={`${label} ${edge}`} style={{ left: pct(x, g.W), top: pct(base + 7, g.H) }}>
                  {a}
                </span>
              )
            })}
            <span
              className="pointer-events-none absolute -translate-y-1/2 whitespace-nowrap rounded-[3px] bg-surface px-1 font-mono text-[10px] font-medium leading-[14px] tracking-[0.04em] text-brand-deep"
              style={{ top: pct(y42, g.H), left: pct(PAD.l + 6, g.W) }}
            >
              {t.alarmLine}
            </span>
          </div>
          {/* Chip de la falla, sellado en el cruce (sigue al cruce cuando el reloj avanza). Con la
              alarma despejada se templa: queda el punto y solo la hora (≈70 px), que ya no tapa la
              vuelta a banda; el layout effect de alarmOn lo vuelve a medir. */}
          {alarm && (
            <div
              ref={chip}
              aria-hidden="true"
              data-side="left"
              className="group pointer-events-none absolute left-0 top-0 z-[5] opacity-0"
            >
              <span className="absolute -left-[3px] -top-[3px] h-1.5 w-1.5 rounded-full bg-ink" />
              <m.span
                key={alarm.raisedAt}
                ref={chipLabel}
                initial={reduced ? false : { opacity: 0, scale: 1.12 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={reduced ? { duration: 0 } : { duration: 0.16, ease: EASE.strike }}
                className="absolute right-[7px] top-[5px] block origin-top-right whitespace-nowrap rounded-[5px] bg-ink px-1.5 py-[4px] font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.06em] text-white group-data-[side=right]:left-[7px] group-data-[side=right]:right-auto group-data-[side=right]:origin-top-left"
              >
                {alarmOn ? t.chip(fmtClock(alarm.raisedAt)) : fmtClock(alarm.raisedAt)}
              </m.span>
            </div>
          )}
        </>
      )}
      {/* Handle "ahora": 14 px a la vista, 44×44 de toque; arrastre vertical. */}
      <div
        ref={hit}
        aria-hidden="true"
        className={`absolute left-0 top-0 z-10 h-11 w-11 cursor-ns-resize touch-none ${table ? 'hidden' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onLostPointerCapture={onUp}
      >
        <span
          ref={ring}
          className="pointer-events-none absolute left-1/2 top-1/2 h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand opacity-0"
        />
        <span
          ref={knob}
          className="pointer-events-none absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-surface shadow-plate"
        >
          <span
            ref={tip}
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-2"
          />
        </span>
      </div>
    </div>
  )
}

// ---------- Tabla alternativa (misma caja que el SVG) ----------
function ChartTable({ bridge, scrollRef }: { bridge: Bridge; scrollRef: RefObject<HTMLDivElement> }) {
  const { t, state, samples, ret, clock } = bridge
  const now = Math.max(clock.get(), state.clock)
  const v = ret.get()
  const live = { t: now, v }
  const alarmOn = ledOn(state)
  const rows: Array<{ k: string; at: number; time: string; r: number; isNow: boolean }> = []
  for (let i = 12; i >= 1; i--) {
    const at = now - i * 1800
    rows.push({ k: String(i), at, time: fmtClock(at), r: samples.at(at, live), isNow: false })
  }
  rows.push({ k: 'now', at: now, time: t.now, r: v, isNow: true })
  const th = 'sticky top-0 bg-surface px-2 py-1.5 text-left font-mono text-label font-medium uppercase text-faint'
  const td = 'px-2 py-1 tnum'
  return (
    <div
      ref={scrollRef}
      className="absolute inset-0 overflow-auto rounded-[10px] border border-line"
      tabIndex={0}
      role="region"
      aria-label={t.tableCaption}
    >
      <table className="w-full border-collapse text-ui text-ink-2">
        <caption className="sr-only">{t.tableCaption}</caption>
        <thead>
          <tr className="border-b border-line">
            {t.tableCols.map((c) => (
              <th key={c} scope="col" className={th}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const st = row.isNow ? retState(row.r, alarmOn) : retState(row.r, false)
            return (
              <tr key={row.k} className={`border-b border-line last:border-0 ${row.isNow ? 'font-semibold text-ink' : ''}`}>
                <th scope="row" className={`${td} text-left font-mono font-normal`}>
                  {row.time}
                </th>
                <td className={`${td} font-mono`} style={{ color: st === 'in-range' ? undefined : TONE[st] } as CSSProperties}>
                  {fmtTemp(row.r)}
                </td>
                <td className={`${td} font-mono`}>{fmtTemp(supplyOf(row.r, row.at))}</td>
                <td className={`${td} font-mono`}>{fmtTemp(SETPOINT)}</td>
                <td className={td}>{t.states[st]}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---------- Lectura grande + delta (por ref; color por estado) ----------
export function Reading({ bridge }: { bridge: Bridge }) {
  const { ret, t, state } = bridge
  const alarmOn = ledOn(state)
  const value = useRef<HTMLSpanElement>(null)
  const delta = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    let lv = ''
    let ld = ''
    let lc = ''
    const write = () => {
      const v = ret.get()
      const tv = fmtTemp(v)
      const td = t.delta(v - SETPOINT)
      const tc = TONE[retState(v, alarmOn)]
      if (value.current && tv !== lv) value.current.textContent = lv = tv
      if (delta.current && td !== ld) delta.current.textContent = ld = td
      if (value.current && tc !== lc) value.current.style.color = lc = tc
    }
    write()
    return ret.on('change', write)
  }, [ret, t, alarmOn])
  // aria-hidden: el valor accesible es el aria-valuetext del slider (y el <desc> del gráfico).
  return (
    <div aria-hidden="true" className="flex min-w-0 flex-col gap-1">
      <span ref={value} className="font-display text-[32px] font-semibold leading-none tracking-[-0.02em] tnum" />
      <span ref={delta} className="truncate font-mono text-[12px] leading-none text-muted tnum" />
    </div>
  )
}

// ---------- Leyenda ----------
export function Legend({ t }: { t: Bridge['t'] }) {
  const item = 'inline-flex items-center gap-1.5 whitespace-nowrap'
  const sw = (cls: string, dash?: string, w = 1.75) => (
    <svg aria-hidden="true" width="14" height="6" viewBox="0 0 14 6" className="flex-none">
      <line x1="0" x2="14" y1="3" y2="3" className={cls} strokeWidth={w} strokeDasharray={dash} />
    </svg>
  )
  return (
    <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[11px] text-muted">
      <li className={item}>
        {sw('stroke-ink-2')}
        {t.legendReturn}
      </li>
      <li className={item}>
        {sw('stroke-gauge-info', undefined, 1.25)}
        {t.legendSupply}
      </li>
      <li className={item}>
        {sw('stroke-control', '3 2', 1)}
        {t.legendSetpoint}
      </li>
      <li className={item}>
        {sw('stroke-brand', '3 2', 1)}
        {t.legendAlarm}
      </li>
    </ul>
  )
}
