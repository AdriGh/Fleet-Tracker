// Dashboard del rediseño fusión (§4): cabecera, bento arriba (Active work
// orders, defectos sin OT, PM & DOT, Waiting on parts, Parts to reorder),
// setup (debajo del bento, para que la fila 2 entre a 1024), banda roja de
// fallas de reefer (cold_chain), Shop floor y Alerts.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getMaintBoard,
  getOrg,
  getSetupStatus,
  listAlertEvents,
  listLowStock,
  listPurchaseOrders,
  type AlertEvent,
  type WorkOrder,
} from '../api'
import { usePlan } from '../plan'
import { useBridge } from '../cockpit/useBridge'
import { useNow } from '../cockpit/hooks'
import { fmtInt } from '../cockpit/format'
import { usePaper } from '../components/shell/PaperContext'
import { Btn, FreshText, Icon, PageHead, RefreshButton } from '../components/cockpit'
import HelpCenter from '../components/HelpCenter'
import { WoDrawer } from './workorders/WoDrawer'
import { SetupStrip } from './dashboard/SetupStrip'
import { ActiveCard } from './dashboard/ActiveCard'
import { DefectsCard } from './dashboard/DefectsCard'
import { PmDotCard } from './dashboard/PmDotCard'
import { WaitingCard } from './dashboard/WaitingCard'
import { ReorderCard } from './dashboard/ReorderCard'
import { NoTrend } from './dashboard/NoTrend'
import { useMissingHistory } from './dashboard/history'
import { Band } from './dashboard/Band'
import { ShopFloor } from './dashboard/ShopFloor'
import { Alerts } from './dashboard/Alerts'
import { dashCounts } from './dashboard/counts'
import { useDefectIntake } from './dashboard/defectIntake'
import {
  LIVE_ID, SECTION, announce, focusEl, loadState, revealSection, shopView, titleId,
  type SectionId, type ShopSeg,
} from './dashboard/dashData'
import '../styles/dashboard.css'

type Props = { onNavigate: (section: string) => void }

const NO_EVENTS: AlertEvent[] = []
const NO_WOS: WorkOrder[] = []
const DRAWER_WAIT_FRAMES = 120   // ~2 s: lo que tarda vaul en desmontar el drawer

type Opener = { el: HTMLElement | null; section: SectionId; woId: number }

type Box = { t: number; b: number }

/** Distancia de la línea más cercana (cada `step` px desde `o`) a la caja; < 0 si la cruza. */
function lineClear(o: number, step: number, bx: Box): number {
  let d = Infinity
  for (let y = o + step * Math.floor((bx.t - o) / step) - step; y <= bx.b + step; y += step) {
    d = Math.min(d, y + 1 <= bx.t ? bx.t - (y + 1) : y >= bx.b ? y - bx.b : -1)
  }
  return d
}

const better = (a: (number | boolean)[], b: (number | boolean)[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

/**
 * Papel cuadriculado (§1.11, opcional): corre la grilla en vertical para que
 * ninguna línea mayor (cada 96 px) cruce el subtítulo ni "Shop floor", y si
 * se puede tampoco "Dashboard". Mismo criterio que snapGrid de la maqueta.
 */
function useGridSnap(pageRef: RefObject<HTMLDivElement | null>) {
  const { setGridY } = usePaper()
  useEffect(() => {
    const page = pageRef.current
    const area = page?.closest<HTMLElement>('.main-area')
    if (!page || !area) return
    let raf = 0
    const run = () => {
      const top = area.getBoundingClientRect().top
      const box = (sel: string): Box | null => {
        const el = page.querySelector(sel)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { t: r.top - top, b: r.bottom - top }
      }
      const h1 = box('.fx-h1')
      const sub = box('.fx-sub')
      const shop = box(`#${SECTION.shop} .fx-section-title`)
      if (!h1 || !sub) return
      let best: { o: number; score: (number | boolean)[] } | null = null
      for (let o = 0; o < 96; o++) {
        const hard = Math.min(lineClear(o, 96, sub), shop ? lineClear(o, 96, shop) : Infinity)
        const score = [hard >= 2, lineClear(o, 96, h1) >= 2, lineClear(o, 24, sub) >= 0, Math.min(hard, 12)]
        if (!best || better(score, best.score)) best = { o, score }
      }
      if (best) setGridY(best.o)
    }
    const queue = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(run) }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(queue) : null
    ro?.observe(page)
    void document.fonts?.ready.then(queue)
    queue()
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); setGridY(null) }
  }, [pageRef, setGridY])
}

export default function Dashboard({ onNavigate }: Props) {
  const plan = usePlan()
  const coldChain = plan.has('cold_chain')
  const qc = useQueryClient()
  const pageRef = useRef<HTMLDivElement>(null)
  const [openWo, setOpenWo] = useState<number | null>(null)
  const [guidesOpen, setGuidesOpen] = useState(false)
  const [seg, setSeg] = useState<ShopSeg>('all')
  const opener = useRef<Opener | null>(null)

  // OT, fallas y regla: useBridge (gating de plan adentro).
  const bridge = useBridge({ paused: openWo != null })
  const orgQ = useQuery({ queryKey: ['org'], queryFn: getOrg })
  const pmQ = useQuery({ queryKey: ['maint', 'pm'], queryFn: () => getMaintBoard('pm') })
  const dotQ = useQuery({ queryKey: ['maint', 'dot'], queryFn: () => getMaintBoard('dot') })
  const lowQ = useQuery({ queryKey: ['low-stock'], queryFn: listLowStock })
  const poQ = useQuery({ queryKey: ['purchase-orders', ''], queryFn: () => listPurchaseOrders('') })
  const eventsQ = useQuery({
    queryKey: ['alert-events'],
    queryFn: () => listAlertEvents(8),
    refetchInterval: 60_000,
  })
  const setupQ = useQuery({ queryKey: ['setup-status'], queryFn: getSetupStatus })

  const now = useNow(60_000)
  const today = new Date(now)
  const c = dashCounts({ bridge, pm: pmQ, dot: dotQ, low: lowQ, po: poQ, now: today })
  const wos = bridge.woList.data?.workorders

  const refetchWos = () => { void qc.refetchQueries({ queryKey: ['workorders', ''], exact: true }) }
  const intake = useDefectIntake({
    wos,
    isError: bridge.woList.isError,
    error: bridge.woList.error,
    truncated: bridge.woList.truncated,
    refetch: refetchWos,
  }, today)

  const noHistory = useMissingHistory()

  useGridSnap(pageRef)

  // Refresh manual: todo lo de arriba. bridge.refetchAll() ya respeta el plan
  // (sin cold_chain nunca pide ['reefer'] ni ['alerts-settings']).
  const refetchAll = () => Promise.all([
    bridge.refetchAll(),
    pmQ.refetch(), dotQ.refetch(), lowQ.refetch(), poQ.refetch(), eventsQ.refetch(),
    setupQ.refetch(), orgQ.refetch(),
    qc.refetchQueries({ queryKey: ['defect-intake'], exact: true }),
  ])

  // ---- WoDrawer: abrir desde una sección y devolver el foco al cerrar ----
  const openWoFrom = (section: SectionId, woId: number, el?: HTMLElement | null) => {
    const active = document.activeElement
    opener.current = {
      el: el ?? (active instanceof HTMLElement && active !== document.body ? active : null),
      section,
      woId,
    }
    setOpenWo(woId)
  }
  const closeWo = () => {
    const from = opener.current
    setOpenWo(null)
    qc.invalidateQueries({ queryKey: ['workorders'] })
    if (!from) return
    // vaul devuelve el foco a quien lo tenía al abrir. Si ese nodo ya no está
    // (la fila se re-renderizó o salió de la lista), va a la fila de esa WO o
    // al título de la sección.
    let frames = 0
    const settle = () => {
      if (document.querySelector('.wo-drawer') && frames++ < DRAWER_WAIT_FRAMES) {
        requestAnimationFrame(settle)
        return
      }
      const ae = document.activeElement
      if (ae && ae !== document.body && ae.isConnected) return
      const target = (from.el?.isConnected ? from.el : null)
        ?? document.querySelector<HTMLElement>(`#${from.section} [data-wo="${from.woId}"]`)
        ?? document.getElementById(titleId(from.section))
      focusEl(target)
    }
    requestAnimationFrame(settle)
  }

  // ---- "Show in Shop floor" (Waiting on parts) ----
  const showWaiting = () => {
    setSeg('waiting')
    revealSection(SECTION.shop, false)
    // Dos frames: el segmentado ya se pintó con la opción nueva.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const root = document.getElementById(SECTION.shop)
      root?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"], .ck-seg-select select')
        ?.focus({ preventScroll: true })
    }))
    const n = wos ? shopView(wos, 'waiting', c, today).rows.length : 0
    announce(`Shop floor: showing ${fmtInt(n)} waiting on parts.`)
  }

  const shopName = orgQ.isError ? '' : (orgQ.data?.shop?.name ?? '').trim()
  const sub = (
    <>
      {shopName && <><strong>{shopName}</strong><span className="fx-sep" aria-hidden="true" /></>}
      <FreshText updatedAt={bridge.woList.dataUpdatedAt} isError={bridge.woList.isError} />
    </>
  )

  return (
    <div ref={pageRef} className="page page-wide fx-page dsh">
      <PageHead
        title="Dashboard"
        sub={sub}
        actions={(
          <>
            <Btn icon={<Icon name="book" size={18} />} onClick={() => setGuidesOpen(true)}>Guides</Btn>
            <RefreshButton onRefresh={refetchAll} />
          </>
        )}
      />

      <section className="dsh-bento" aria-labelledby="dsh-bento-title">
        <h2 className="sr-only" id="dsh-bento-title">Shop status</h2>
        <ActiveCard
          counts={c}
          wos={wos}
          truncated={bridge.woList.truncated}
          now={now}
          onRetry={refetchWos}
        />
        <DefectsCard intake={intake} onOpenWo={(id, el) => openWoFrom(SECTION.defects, id, el)} />
        <PmDotCard
          counts={c}
          onRetry={() => {
            if (pmQ.isError) void pmQ.refetch()
            if (dotQ.isError) void dotQ.refetch()
          }}
        />
        <WaitingCard counts={c} onRetry={refetchWos} onShowInShop={showWaiting} />
        <ReorderCard counts={c} onRetryLow={() => { void lowQ.refetch() }} />
        <NoTrend metrics={noHistory} />
      </section>

      <SetupStrip setup={setupQ.data} onNavigate={onNavigate} onGuides={() => setGuidesOpen(true)} />

      <Band bridge={bridge} onOpenWo={(id) => openWoFrom(SECTION.band, id)} />

      <ShopFloor
        bridge={bridge}
        counts={c}
        coldChain={coldChain}
        seg={seg}
        onSeg={setSeg}
        now={now}
        openWo={openWo}
        onOpen={(id, el) => openWoFrom(SECTION.shop, id, el)}
        onRetry={refetchWos}
      />

      <Alerts
        state={loadState(eventsQ)}
        events={eventsQ.data ?? NO_EVENTS}
        error={eventsQ.error}
        wos={wos ?? NO_WOS}
        onRetry={() => { void eventsQ.refetch() }}
        onOpenWo={(id, el) => openWoFrom(SECTION.alerts, id, el)}
      />

      <div id={LIVE_ID} className="sr-only" aria-live="polite" />

      <WoDrawer woId={openWo} mechanics={bridge.woList.data?.mechanics ?? []} onClose={closeWo} />
      <HelpCenter open={guidesOpen} onClose={() => setGuidesOpen(false)} onNavigate={onNavigate} />
    </div>
  )
}
