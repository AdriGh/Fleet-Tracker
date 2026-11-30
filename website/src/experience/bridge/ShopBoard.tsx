// El Puente · columna SHOP (spec §10.6.5–10.6.10, §10.7): stepper de 4 estados, slot con la WO
// que se forja sola (ForgeCard: brilla y se enfría), acción única cuyo label cambia (el foco
// no se pierde), filas "Also open", toast, cierre del ciclo y reset.
// La WO es UI de producto: inglés con lang="en" en /es mientras FLAGS.productUiEs sea false.
// Foco (§10.9): nunca se mueve solo, salvo cuando el control que lo tiene desaparece: fila "Also
// open" → título de la WO elegida; ✕ / Esc / cierre a los 4 s del toast → donde estaba antes del toast.
// CLS (§16.1): la columna reserva desde el primer render el alto con el que termina el autoplay
// (WO fantasma invisible en el slot, fila de acción y hint montados invisibles): forjar la WO
// sin que el visitante toque nada nunca empuja la página.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type FocusEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { flushSync } from 'react-dom'
import { m } from 'motion/react'
import { ArrowCounterClockwise } from '@phosphor-icons/react'
import { ForgeCard, HotText } from '../../components/forge'
import { Hallmark } from '../../components/Hallmark'
import { StartFree } from '../../components/StartFree'
import { useLang } from '../../components/i18n'
import { FLAGS } from '../../config'
import { fmtClock } from '../../lib/format'
import { EASE } from '../../lib/motion'
import { Pill } from '../../home/instrument'
import { eyebrow } from '../../ui'
import { fmtElapsed, WO_STEPS, type WorkOrder } from './model.ts'
import { activeWorkOrder, initialState, tempAlarm } from './reducer.ts'
import { FAULT_NAME, PRODUCT, TECH_NOTE } from './copy'
import type { Bridge } from './useBridge'

/** La WO que forja el autoplay (WO-2041 abierta, como queda a los 4.3 s): mide el slot vacío. */
const GHOST_WO = initialState('final').wos[0]
const noHeading: Ref<HTMLHeadingElement> = () => {}
/** El fantasma no se enfoca, no se lee y no se busca (además de invisible y aria-hidden). */
const makeInert = (el: HTMLElement | null) => el?.setAttribute('inert', '')

// Botones del instrumento: 44 px en táctil, compactos con puntero fino (§10.9).
const btnAct =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-btn px-4 text-small font-semibold transition-[transform,background-color,color] duration-150 ease-spring active:translate-y-px pointer-fine:min-h-9'
const quiet =
  'inline-flex min-h-11 items-center gap-1.5 px-0.5 text-ui font-semibold text-ink-2 underline decoration-line-heavy underline-offset-4 hover:text-ink hover:decoration-ink'
const btnQuietSm = `${quiet} pointer-fine:min-h-8`
const btnReset = `${quiet} pointer-fine:min-h-7`

function Strike({ i, fresh, children, className = '' }: { i: number; fresh: boolean; children: ReactNode; className?: string }) {
  return (
    <m.div
      initial={fresh ? { opacity: 0, y: -6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={fresh ? { duration: 0.12, ease: EASE.strike, delay: i * 0.08 } : { duration: 0 }}
      className={className}
    >
      {children}
    </m.div>
  )
}

function Stepper({ bridge, wo }: { bridge: Bridge; wo: WorkOrder | null }) {
  const { t, settled } = bridge
  const cur = wo && settled.has(wo.id) ? WO_STEPS.indexOf(wo.status) : -1
  return (
    <ol aria-label={t.stepsLabel} className="relative grid grid-cols-4">
      <span aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-[4px] h-px bg-line-strong" />
      <span
        aria-hidden="true"
        className="absolute left-[12.5%] top-[4px] h-px w-[75%] origin-left bg-ink transition-transform duration-[340ms] ease-out-soft"
        style={{ transform: `scaleX(${cur <= 0 ? 0 : cur / 3})` }}
      />
      {t.steps.map((label, i) => {
        const now = i === cur
        const done = i < cur
        return (
          <li
            key={label}
            aria-current={now ? 'step' : undefined}
            className={`relative flex flex-col items-center gap-1 text-center text-[10.5px] leading-tight ${
              now ? 'font-semibold text-ink' : done ? 'text-ink-2' : 'text-faint'
            }`}
          >
            <span
              aria-hidden="true"
              className={`relative z-[1] h-[9px] w-[9px] rounded-full border-[1.5px] ${
                now ? 'border-ink bg-ink ring-[3px] ring-surface' : done ? 'border-ink bg-ink' : 'border-control bg-surface'
              }`}
            />
            {label}
            {now && <span aria-hidden="true" className="absolute top-full mt-[3px] h-[2px] w-4 rounded-full bg-brand" />}
          </li>
        )
      })}
    </ol>
  )
}

function WoCard({
  bridge,
  wo,
  headingRef,
  ghost = false,
}: {
  bridge: Bridge
  wo: WorkOrder
  headingRef: Ref<HTMLHeadingElement>
  /** Fantasma del slot vacío: card fría, sin Strike ni sello (solo ocupa su alto). */
  ghost?: boolean
}) {
  const { t, heat, settled, isFresh } = bridge
  const lang = useLang()
  const plang = FLAGS.productUiEs ? lang : 'en'
  const p = PRODUCT[plang]
  const id = useId()
  const fresh = !ghost && isFresh(wo.id)
  const done = wo.status === 'completed'
  const working = wo.status === 'in_progress' || done
  const note = TECH_NOTE[wo.kind]
  const row = (i: number, label: string, value: ReactNode) => (
    <Strike i={i} fresh={fresh} className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-baseline gap-x-2.5">
      <dt className="font-mono text-[10px] uppercase leading-[1.25] tracking-[0.08em] text-faint">{label}</dt>
      <dd className="text-ui text-ink">{value}</dd>
    </Strike>
  )
  return (
    <ForgeCard
      heat={ghost ? undefined : heat}
      as="article"
      aria-labelledby={id}
      lang={lang === plang ? undefined : plang}
      className="flex h-full flex-col p-3.5"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <Strike i={0} fresh={fresh} className="flex items-center gap-2">
          <h3
            id={id}
            ref={headingRef}
            tabIndex={-1}
            className="flex-none whitespace-nowrap font-display text-[18px] font-semibold leading-none tracking-[-0.01em] tnum"
          >
            <HotText>{wo.id}</HotText>
          </h3>
          {done ? (
            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-ink px-[8px] py-[2px] text-[11.5px] font-bold tracking-[0.02em] text-ink">
              {p.pillReefer}
            </span>
          ) : (
            <Pill kind="reefer">{p.pillReefer}</Pill>
          )}
        </Strike>
        <Strike i={1} fresh={fresh}>
          <Pill kind={wo.priority === 'high' ? 'high' : 'normal'}>{wo.priority === 'high' ? p.pillHigh : p.pillNormal}</Pill>
        </Strike>
      </div>
      <dl className="mt-2.5 flex flex-col gap-1">
        {row(2, p.unit, p.unitValue)}
        {row(3, p.fault, p.faultValue(wo.kind, wo.severity))}
        {row(4, p.snapshot, <span className="tnum">{p.snapshotValue(wo.snapshot.setpoint, wo.snapshot.ret)}</span>)}
        {row(5, p.action, p.actionValue[wo.kind])}
        {row(6, p.opened, <span className="tnum">{p.openedValue(fmtClock(wo.openedAt, { seconds: true }))}</span>)}
        {wo.scheduledFor != null && row(7, p.assigned, <span className="tnum">{p.assignedValue(fmtClock(wo.scheduledFor))}</span>)}
      </dl>
      {working && (
        <m.div
          initial={bridge.reduced ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: bridge.reduced ? 0 : 0.12, ease: EASE.strike }}
          className="mt-3 rounded-[10px] bg-surface-2 px-3 py-2"
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-faint">{p.techNote}</p>
          <p lang="es" className="mt-1 text-ui text-ink-2">
            {note.es}
          </p>
          {lang === 'en' && <p className="mt-1 text-[11.5px] leading-snug text-muted">{t.translated(note.en)}</p>}
        </m.div>
      )}
      <p className="mt-auto pt-2.5 font-mono text-label leading-snug text-faint">{p.footer}</p>
      <span lang={lang} className="absolute -bottom-[13px] right-3 z-[2]">
        <Hallmark
          key={done ? 'closed' : 'opened'}
          show={!ghost && settled.has(wo.id)}
          tone={done ? 'ink' : 'brand'}
          className="bg-surface"
        >
          {done ? t.hallClosed : t.hallOpened}
        </Hallmark>
      </span>
    </ForgeCard>
  )
}

function ToastView({ bridge }: { bridge: Bridge }) {
  const toast = bridge.state.toast
  return toast ? <ToastCard key={toast.id} bridge={bridge} toast={toast} /> : null
}

function ToastCard({ bridge, toast }: { bridge: Bridge; toast: NonNullable<Bridge['state']['toast']> }) {
  const { t, act, compact, reduced } = bridge
  const lang = useLang()
  const root = useRef<HTMLDivElement>(null)
  // A dónde vuelve el foco si el toast se va con el foco adentro (✕, cierre a los 4 s o reemplazo):
  // al control desde el que se entró al toast (o, si no, al que lo provocó); si ya no existe, al
  // título del instrumento. El cleanup corre antes de que React saque el nodo (el ✕ aún tiene foco).
  const back = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const el = root.current
    const a = document.activeElement
    if (a instanceof HTMLElement && a !== document.body && !el?.contains(a)) back.current = a
    return () => {
      if (!el || !el.contains(document.activeElement)) return
      const b = back.current
      const target = b && b.isConnected && b.getClientRects().length > 0 ? b : bridge.titleRef.current
      target?.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Esc lo cierra desde cualquier lado (sin mover el foco; si estaba adentro, el cleanup de arriba
  // lo devuelve): nada queda tapado hasta los 4 s, tampoco el toast fijo del celular (WCAG 2.4.11).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) act.dismissToast()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [act])
  const onFocusIn = (e: FocusEvent<HTMLDivElement>) => {
    const from = e.relatedTarget
    if (from instanceof HTMLElement && !e.currentTarget.contains(from)) back.current = from
  }
  const text =
    toast.kind === 'duplicate'
      ? t.toastDup(toast.wo!)
      : toast.kind === 'cleared-open'
        ? t.toastCleared(fmtClock(toast.at!), toast.wo!)
        : toast.kind === 'below'
          ? t.toastBelow(toast.alarm!, toast.sev!, toast.min!)
          : t.toastRuleOff
  return (
    // Sin role="status": el instrumento tiene UNA región aria-live (el texto se anuncia por ahí).
    // Desde 768 px cae arriba de la columna SHOP (sobre el eyebrow y el stepper, que no tienen
    // controles): nunca tapa el botón de la WO ni "Reset demo". En el celular va fijo abajo.
    <m.div
      ref={root}
      onFocus={onFocusIn}
      data-bridge-toast={toast.kind}
      initial={reduced ? false : { opacity: 0, y: compact ? 8 : -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.22, ease: EASE.outSoft }}
      className={`z-30 flex items-start gap-2 rounded-card border border-line-strong bg-surface py-2.5 pl-3 pr-1 text-small text-ink-2 shadow-stage ${
        compact ? 'fixed inset-x-4 bottom-4' : 'absolute inset-x-3 top-3'
      }`}
      lang={lang}
    >
      <span aria-hidden="true" className="mt-[7px] h-[7px] w-[7px] flex-none rounded-full bg-control" />
      <p className="min-w-0 flex-1 py-px leading-snug">{text}</p>
      <button
        type="button"
        onClick={act.dismissToast}
        aria-label={t.dismiss}
        className="-my-1.5 inline-flex h-11 w-11 flex-none items-center justify-center rounded-btn text-muted hover:text-ink pointer-fine:h-8 pointer-fine:w-8"
      >
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </m.div>
  )
}

export function ShopBoard({ bridge }: { bridge: Bridge }) {
  const { state, t, act, compact, reduced, hint } = bridge
  const lang = useLang()
  const wo = activeWorkOrder(state)
  const others = state.wos.filter((w) => w.id !== state.activeWo && w.status !== 'completed')
  const done = wo?.status === 'completed'
  const label =
    !wo || wo.status === 'open'
      ? t.actSchedule
      : wo.status === 'assigned'
        ? t.actStart
        : wo.status === 'in_progress'
          ? t.actComplete
          : t.actDone
  const hintOn = hint && !!wo && wo.status === 'open'
  const showHint = hintOn && state.phase === 'free'
  // El hint ocupa su lugar (invisible) mientras el autoplay corre o va a correr, y mientras un guion
  // lo oculta: aparecer o volver sin una entrada del visitante empujaría la página. Se desmonta
  // solo con una entrada (agendar, Reset), y ese corrimiento lo provoca el visitante.
  const keepHint = hintOn || state.phase === 'idle' || state.phase === 'autoplay'
  const first = state.wos
    .filter((w) => w.status === 'completed')
    .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0))[0]
  // "The 6:00 a.m. load goes out cold." solo mientras sea cierto (§2.5): una alarma de temperatura
  // activa levantada después de cerrar el ciclo la esconde hasta que se despeje (reloj sim, s).
  const temp = tempAlarm(state)
  const warmAgain = !!temp?.active && first?.completedAt != null && temp.raisedAt >= first.completedAt
  const plang = FLAGS.productUiEs ? lang : 'en'
  const heading = useRef<HTMLHeadingElement>(null)
  /** Teclado: si la card crece (asignada, nota del técnico) y empuja el botón enfocado bajo el
   *  pliegue, la página lo vuelve a mostrar. El foco no se mueve (§10.9); con mouse no pasa nada. */
  const onAdvance = (e: MouseEvent<HTMLButtonElement>) => {
    const el = e.currentTarget
    act.advance()
    requestAnimationFrame(() => {
      if (el.matches(':focus-visible') && el.getBoundingClientRect().bottom > window.innerHeight)
        el.scrollIntoView({ block: 'nearest' })
    })
  }
  /** Fila "Also open": la fila elegida desaparece (su WO pasa a ser la activa). El foco va al
   *  título de esa WO, ya montada (flushSync), en vez de caer al <body>. */
  const selectWo = (id: string) => {
    flushSync(() => act.select(id))
    const h = heading.current
    if (h && h.textContent === id) h.focus({ preventScroll: true })
  }

  return (
    <div className="relative flex h-full min-w-0 flex-col px-4 pb-3 pt-4">
      <p className={eyebrow}>{t.shopEyebrow}</p>
      <div className="mt-2">
        <Stepper bridge={bridge} wo={wo} />
      </div>
      <div ref={bridge.slotRef} data-bridge-slot="" className="mt-2.5 grid min-h-[220px]">
        {wo ? (
          <WoCard key={wo.id} bridge={bridge} wo={wo} headingRef={heading} />
        ) : (
          <>
            {/* Fantasma de la WO que forja el autoplay, en la misma celda: el slot vacío ya mide lo
                que va a medir la WO, a cualquier ancho y con cualquier puntero. */}
            <div ref={makeInert} aria-hidden="true" className="invisible [grid-area:1/1]">
              <WoCard bridge={bridge} wo={GHOST_WO} headingRef={noHeading} ghost />
            </div>
            <div className="flex min-h-[220px] items-center justify-center rounded-card border border-dashed border-line-heavy px-6 text-center text-small text-faint [grid-area:1/1]">
              {t.empty}
            </div>
          </>
        )}
      </div>
      <div className={`mt-4 flex items-center gap-x-3 gap-y-2 ${compact ? 'flex-col items-stretch' : 'flex-wrap'}`}>
        {/* Sin WO el botón ya ocupa su lugar, invisible y fuera del orden de Tab. */}
        <button
          type="button"
          onClick={wo && !done ? onAdvance : undefined}
          aria-disabled={done || undefined}
          tabIndex={wo ? undefined : -1}
          className={`${btnAct} ${compact ? 'min-h-12 w-full' : ''} ${
            done
              ? 'cursor-default border border-line-strong bg-surface text-muted'
              : 'bg-ink text-white hover:-translate-y-px hover:bg-ink-2'
          } ${wo ? '' : 'invisible'}`}
        >
          {label}
        </button>
        {keepHint && (
          <m.span
            data-bridge-hint={showHint ? '' : undefined}
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: showHint ? 1 : 0 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
            className={`text-small font-medium text-ink-2 ${compact ? 'text-center' : ''} ${showHint ? '' : 'invisible'}`}
          >
            {t.hint}
          </m.span>
        )}
      </div>
      {others.length > 0 && (
        <div className="mt-4">
          <p className="font-mono text-label uppercase text-faint">{t.alsoOpen}</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {others.slice(0, 2).map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  onClick={() => selectWo(w.id)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-[10px] border border-line px-2.5 text-left text-ui transition-colors hover:border-control pointer-fine:min-h-9"
                >
                  <span className="font-mono font-medium text-ink tnum">{w.id}</span>
                  <span aria-hidden="true" className="text-faint">
                    ·
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{FAULT_NAME[lang][w.kind]}</span>
                  <span lang={lang === plang ? undefined : plang}>
                    <Pill kind={w.priority === 'high' ? 'high' : 'normal'}>
                      {w.priority === 'high' ? PRODUCT[plang].pillHigh : PRODUCT[plang].pillNormal}
                    </Pill>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {others.length > 2 && <p className="mt-1 font-mono text-label text-faint">{t.more(others.length - 2)}</p>}
        </div>
      )}
      {state.loopClosedAt != null && (
        <m.div
          data-bridge-closure=""
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.34, ease: EASE.reveal }}
          className="mt-3 rounded-card bg-surface-2 p-3"
        >
          <p className="text-small leading-snug text-ink-2 tnum">
            <span className="font-semibold text-ink">
              {t.loopClosed(fmtElapsed(state.loopClosedAt - (state.sessionStart ?? state.loopClosedAt)))}
            </span>
            {first?.kind === 'temp_deviation' && !warmAgain && <> {t.goesCold}</>}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <StartFree variant="ink" fullWidth={compact} />
            <button type="button" onClick={act.replay} className={btnQuietSm}>
              {t.again}
              <ArrowCounterClockwise aria-hidden="true" size={14} weight="bold" className="flex-none" />
            </button>
          </div>
        </m.div>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 pt-1.5">
        <button type="button" onClick={act.reset} className={btnReset}>
          {t.reset}
        </button>
        <span className="font-mono text-[10.5px] text-faint">{t.simNote}</span>
      </div>
      <ToastView bridge={bridge} />
    </div>
  )
}
