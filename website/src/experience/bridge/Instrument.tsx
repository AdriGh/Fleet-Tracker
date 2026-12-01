// El Puente · el instrumento (spec §10.7): COLD CHAIN → BRIDGE → SHOP en una placa clara del
// ancho del shell. ≥1100 px: 3 columnas + conduit con bead; 768–1099: gráfico arriba y
// BRIDGE | SHOP abajo; <768: una columna. Una sola región aria-live (useAnnouncer).
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type RefObject } from 'react'
import { LiveDot } from '../../components/LiveDot'
import { fmtClock } from '../../lib/format'
import { cssEase, EASE } from '../../lib/motion'
import { eyebrow, stage, tag } from '../../ui'
import { ALARM_AT, type ScenarioId } from './model.ts'
import { HeatChart, Legend, Reading, geometry } from './HeatChart'
import { BridgeRule } from './BridgeRule'
import { ShopBoard } from './ShopBoard'
import type { Bridge } from './useBridge'

const SCENARIOS: ScenarioId[] = ['compressor', 'door', 'fuel']

const btnGhostSm =
  'inline-flex min-h-11 flex-none items-center justify-center rounded-btn border border-line-strong bg-surface px-3 text-ui font-medium text-ink transition-[transform,background-color,border-color] duration-150 ease-spring hover:-translate-y-px hover:border-control hover:bg-surface-2 active:translate-y-px aria-disabled:pointer-events-none aria-disabled:opacity-50 pointer-fine:min-h-9'
const btnStep =
  'inline-flex min-h-11 min-w-12 items-center justify-center rounded-btn border border-line-strong bg-surface px-3 font-mono text-small font-medium text-ink tnum transition-[transform,background-color,border-color] duration-150 ease-spring hover:-translate-y-px hover:border-control hover:bg-surface-2 active:translate-y-px pointer-fine:min-h-9'
const btnQuietSm =
  'inline-flex min-h-11 items-center px-0.5 text-ui font-semibold text-ink-2 underline decoration-line-heavy underline-offset-4 hover:text-ink hover:decoration-ink pointer-fine:min-h-8'

/** Fila "Break it:" con scroll propio (<768): el botón que recibe el foco entra entero, fuera de
 *  las máscaras de los bordes (Chrome no desplaza un control enfocado que ya se ve en parte). Solo
 *  mueve esa fila (nunca la página ni el stage); misma cuenta que ProductTabs.reveal(). */
function revealFocused(e: FocusEvent<HTMLDivElement>) {
  const sc = e.currentTarget
  const box = (e.target as HTMLElement).getBoundingClientRect()
  const port = sc.getBoundingClientRect()
  const l = box.left - port.left - 16
  const r = box.right - port.right + 24
  const d = l < 0 ? l : r > 0 ? r : 0
  if (d) sc.scrollBy({ left: d })
}

function Header({ bridge }: { bridge: Bridge }) {
  const { t, clock, pulseKey } = bridge
  const time = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    let last = ''
    const write = () => {
      const s = fmtClock(clock.get(), { seconds: true })
      if (time.current && s !== last) time.current.textContent = last = s
    }
    write()
    return clock.on('change', write)
  }, [clock])
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5 md:px-5 lg:min-h-11 lg:flex-nowrap lg:py-1.5">
      <span className="order-1 inline-flex flex-none items-center gap-2">
        <LiveDot key={pulseKey} tone="steel" pulse />
        <span className={eyebrow}>{t.demo}</span>
      </span>
      <span aria-hidden="true" className="order-2 hidden h-3 w-px flex-none bg-line-strong lg:block" />
      <span className="order-4 min-w-0 text-ui text-ink-2 lg:order-2 lg:truncate">{t.unitLine}</span>
      <span className="order-2 ml-auto whitespace-nowrap font-mono text-[13px] text-ink tnum lg:order-3">
        <span className="sr-only">{t.clockLabel}: </span>
        <span ref={time} />
      </span>
      <span aria-hidden="true" className="order-3 basis-full lg:hidden" />
      <span className={`${tag} order-5 whitespace-nowrap lg:order-4`}>{t.demoTag}</span>
    </div>
  )
}

function StatusRow({ bridge }: { bridge: Bridge }) {
  const { t, state, fuel } = bridge
  const pctRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    let last = ''
    const write = () => {
      const s = t.fuel(`${Math.round(fuel.get())}%`)
      if (pctRef.current && s !== last) pctRef.current.textContent = last = s
    }
    write()
    return fuel.on('change', write)
  }, [fuel, t])
  return (
    <p className="mt-2 font-mono text-[11px] text-muted tnum">
      <span className={state.door === 'open' ? 'font-semibold text-warn-ink' : ''}>
        {state.door === 'open' ? t.doorOpen : t.doorClosed}
      </span>
      <span aria-hidden="true"> · </span>
      <span ref={pctRef} className={state.fuel < 20 ? 'font-semibold text-warn-ink' : ''} />
      <span aria-hidden="true"> · </span>
      {t.mode}
    </p>
  )
}

/** Conduit (≥1100): línea a la altura y(42.0) del gráfico, del borde derecho del gráfico al slot
 *  de la WO, por detrás de las tarjetas. El bead la recorre en 600 ms en cada ciclo de alertas. */
function Conduit({ bridge, body }: { bridge: Bridge; body: RefObject<HTMLDivElement> }) {
  const line = useRef<HTMLDivElement>(null)
  const bead = useRef<HTMLSpanElement>(null)
  const span = useRef(0)
  const { compact } = bridge
  useLayoutEffect(() => {
    const root = body.current
    if (!root || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const chart = root.querySelector<HTMLElement>('[data-bridge-chart]')
      const slot = root.querySelector<HTMLElement>('[data-bridge-slot]')
      const el = line.current
      if (!chart || !slot || !el) return
      const rb = root.getBoundingClientRect()
      const rc = chart.getBoundingClientRect()
      const rs = slot.getBoundingClientRect()
      const g = geometry(compact)
      const y = rc.top - rb.top + (g.Y(ALARM_AT) / g.H) * rc.height
      const x0 = rc.right - rb.left
      const x1 = rs.left - rb.left
      span.current = Math.max(0, x1 - x0)
      el.style.transform = `translate(${x0}px, ${Math.round(y)}px)`
      el.style.width = `${span.current}px`
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(root)
    const chart = root.querySelector('[data-bridge-chart]')
    if (chart) ro.observe(chart)
    return () => ro.disconnect()
  }, [body, compact])
  useEffect(
    () =>
      bridge.bus.on((e) => {
        const b = bead.current
        if (!b) return
        if (e.type === 'reset') {
          b.getAnimations().forEach((a) => a.cancel())
          return
        }
        if (e.type !== 'bead' || span.current < 12) return
        b.animate(
          [
            { transform: 'translate(-3px, -2.5px)', opacity: 0 },
            { opacity: 1, offset: 0.08 },
            { opacity: 1, offset: 0.9 },
            { transform: `translate(${span.current - 3}px, -2.5px)`, opacity: 0 },
          ],
          { duration: 600, easing: cssEase(EASE.outSoft) },
        )
      }),
    [bridge.bus],
  )
  return (
    <div ref={line} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-px bg-line-heavy">
      <span ref={bead} className="absolute left-0 top-0 h-1.5 w-1.5 rounded-full bg-brand-bright opacity-0" />
    </div>
  )
}

export function Instrument({ bridge }: { bridge: Bridge }) {
  const { t, act, wide, compact, busy } = bridge
  const [table, setTable] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const titleId = 'reefer-bridge-title'

  return (
    <section
      id="reefer-bridge"
      ref={bridge.stageRef}
      aria-labelledby={titleId}
      className={`${stage} relative overflow-hidden`}
    >
      <h2 id={titleId} ref={bridge.titleRef} tabIndex={-1} className="sr-only">
        {t.srTitle}
      </h2>
      <Header bridge={bridge} />
      <div
        ref={body}
        className="relative grid grid-cols-1 md:grid-cols-3 min-[68.75rem]:min-h-[400px] min-[68.75rem]:grid-cols-[minmax(0,6fr)_minmax(0,3fr)_minmax(0,4fr)]"
      >
        {wide && <Conduit bridge={bridge} body={body} />}
        {/* COLD CHAIN */}
        {/* ≥1100 px: pt-4 como BRIDGE y SHOP, así los tres eyebrows comparten la línea. */}
        <div className="relative flex min-w-0 flex-col border-b border-line p-4 md:col-span-3 md:p-5 min-[68.75rem]:col-span-1 min-[68.75rem]:border-b-0 min-[68.75rem]:border-r min-[68.75rem]:pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
            <p className={eyebrow}>{t.coldEyebrow}</p>
            <Legend t={t} />
          </div>
          <StatusRow bridge={bridge} />
          <div className="mt-3" data-bridge-chart="">
            <HeatChart bridge={bridge} table={table} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Reading bridge={bridge} />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btnStep} aria-label={t.lower} onClick={() => act.step(-5)}>
                −5°
              </button>
              <button type="button" className={btnStep} aria-label={t.raise} onClick={() => act.step(5)}>
                +5°
              </button>
              {/* Botón de acción (no toggle): el label dice a qué vista pasa, sin aria-pressed. */}
              <button
                type="button"
                className={`${btnQuietSm} ml-1`}
                onClick={() => {
                  act.view()
                  setTable((v) => !v)
                }}
              >
                {table ? t.viewChart : t.viewTable}
              </button>
            </div>
          </div>
          {/* "Break it:" va pegado a la lectura: si la columna SHOP crece, el aire queda abajo.
              <768: pb-1 deja entero el anillo de foco (2 px + 2 px de offset). */}
          <div
            className={`flex items-center gap-2 pt-3 ${compact ? 'rs-scroll-x -mx-4 px-4 pb-1' : 'flex-wrap'}`}
            onFocus={compact ? revealFocused : undefined}
          >
            <span className="flex-none font-mono text-label uppercase text-faint">{t.breakIt}</span>
            {SCENARIOS.map((id) => (
              <button
                key={id}
                type="button"
                className={btnGhostSm}
                aria-disabled={busy || undefined}
                onClick={() => act.scenario(id)}
              >
                {t.scenarios[id]}
              </button>
            ))}
          </div>
        </div>
        {/* BRIDGE */}
        <div className="relative min-w-0 border-b border-line md:border-b-0 md:border-r">
          <BridgeRule bridge={bridge} />
        </div>
        {/* SHOP */}
        <div className="relative min-w-0 md:col-span-2 min-[68.75rem]:col-span-1">
          <ShopBoard bridge={bridge} />
        </div>
      </div>
      {bridge.region}
    </section>
  )
}
