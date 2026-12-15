import { useState, type ReactNode } from 'react'
import { useIsFetching } from '@tanstack/react-query'
import type { BridgeRule, FaultLink, FaultState } from '../../cockpit/bridge'
import { fmtAgo, fmtDelta, fmtTemp } from '../../cockpit/format'
import { useFreshIds, useNow } from '../../cockpit/hooks'
import { useNav } from '../../cockpit/nav'
import { SEV_LABEL, devOf, devTone } from '../../cockpit/reefer'
import { ageDays, serverClock, serverDay } from '../../cockpit/time'
import type { BridgeState } from '../../cockpit/useBridge'
import { WO_LABEL, isWaitingParts, woNo } from '../../cockpit/wo'
import type { ReeferUnit, WorkOrder } from '../../api'
import { usePerms } from '../../perms'
import { Btn } from './Btn'
import { ConfirmDialog } from './ConfirmDialog'
import { Icon } from './Icon'
import { MechAvatar } from './MechAvatar'
import { NewChip } from './NewChip'
import { PanelState } from './PanelState'
import { WoStage } from './WoStage'
import { RULE_TITLE, faultAction, faultConfirm, faultDesc, useFaultCreate } from './faultCreate'

const WAIT_LONG_MS = 3 * 60_000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// ---- RuleChip -------------------------------------------------------------------

type RuleChipProps = { rule: BridgeRule; tone?: 'band' | 'plain' }

/**
 * "Auto work orders: On / Off / Unknown". El punto distingue por forma: lleno
 * con halo, hueco o "?". Sin plan (locked) no pinta nada; mientras los ajustes
 * de alertas cargan (unknown), tampoco.
 */
export function RuleChip({ rule, tone = 'plain' }: RuleChipProps) {
  const loading = useIsFetching({ queryKey: ['alerts-settings'] }) > 0
  if (rule.status === 'locked') return null
  if (rule.status === 'unknown' && loading) return null
  const word = rule.status === 'on' ? 'On' : rule.status === 'off' ? 'Off' : 'Unknown'
  return (
    <span
      className={`fx-rule fx-rule--${rule.status}${tone === 'band' ? ' fx-rule--band' : ''}`}
      title={RULE_TITLE(rule.minSeverity)}
    >
      {rule.status === 'unknown' ? (
        <svg className="fx-ico fx-rule-q" width={16} height={16} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 16.6h.01" />
        </svg>
      ) : (
        <span className="fx-rule-dot" aria-hidden="true" />
      )}
      <span>Auto work orders: <strong>{word}</strong></span>
    </span>
  )
}

// ---- Piezas del ticket --------------------------------------------------------------

/** "2:14 a.m." desde 'HH:MM' literal del servidor. */
function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`
}

/** "since 2:14 a.m." si la WO es de hoy; si no, "since Dec 9" (fecha literal). */
function sinceWo(wo: WorkOrder): string | null {
  const day = serverDay(wo.created_at)
  if (!day) return null
  const clock = serverClock(wo.created_at)
  if (ageDays(wo.created_at) === 0 && clock) return `since ${clock12(clock)}`
  const [, mm, dd] = day.split('-').map(Number)
  return `since ${MONTHS[mm - 1]} ${dd}`
}

/** "42.3°F" → número y unidad, para la cifra grande. */
function splitTemp(s: string): [string, string] {
  return s.endsWith('°F') ? [s.slice(0, -2), '°F'] : [s, '']
}

type Reading = { k: string; big: string; unit: string; dev?: { text: string; tone: 'warn' | 'danger'; up: boolean }; ref?: string }

/** La primera lectura que aplique (§4.6): desvío, combustible bajo, puerta abierta, retorno. */
function readingOf(u: ReeferUnit): Reading | null {
  const tone = devTone(u)
  const setpoint = u.setpoint_f != null ? `setpoint ${fmtTemp(u.setpoint_f)}` : undefined
  if ((tone === 'warn' || tone === 'danger') && u.return_f != null) {
    const d = devOf(u) ?? 0
    const [big, unit] = splitTemp(fmtTemp(u.return_f))
    return { k: 'Return', big, unit, dev: { text: fmtDelta(d), tone, up: d >= 0 }, ref: setpoint }
  }
  if (u.fuel_pct != null && u.fuel_pct < 25) {
    return { k: 'Fuel', big: String(Math.round(u.fuel_pct)), unit: '%', ref: 'below 25%' }
  }
  if ((u.door || '').trim().toLowerCase().startsWith('open')) {
    return { k: 'Door', big: 'Open', unit: '' }
  }
  if (u.return_f != null) {
    const [big, unit] = splitTemp(fmtTemp(u.return_f))
    return { k: 'Return', big, unit, ref: setpoint }
  }
  return null
}

const linkStates = (faults: FaultLink[]) => new Map(faults.map((f) => [f.key, f.state] as const))

// ---- FaultTickets --------------------------------------------------------------------

type FaultTicketsProps = {
  bridge: BridgeState
  tone: 'band' | 'plain'
  size?: 'regular' | 'compact'
  max?: number
  unit?: string
  /** Bajo cada falla, "Operator action: …" (Cold Chain). */
  showOperatorAction?: boolean
  onOpenWo: (woId: number) => void
  onShowUnit?: (unit: string) => void
  overflow?: (hidden: number) => ReactNode
}

/**
 * Fallas de reefer → work orders como tickets troquelados (§4.6): placa SEV,
 * unidad y falla, lectura, y el talón con la WO (o lo que falta). `band`
 * (Dashboard) no muestra las de tracker; `plain` las pone al final. Con
 * `unit`, solo las fallas de esa unidad.
 */
export function FaultTickets({
  bridge, tone, size = 'regular', max, unit, showOperatorAction, onOpenWo, onShowUnit, overflow,
}: FaultTicketsProps) {
  const { can } = usePerms()
  const nav = useNav()
  const now = useNow(10_000)
  const fresh = useFreshIds('workorders', bridge.woList.data?.workorders.map((w) => w.id))
  const fc = useFaultCreate(bridge, { onOpenWo })

  let rows = unit ? bridge.faults.filter((f) => f.unit.unit === unit) : bridge.faults
  rows = tone === 'band'
    ? rows.filter((f) => f.state !== 'tracker')
    : [...rows.filter((f) => f.state !== 'tracker'), ...rows.filter((f) => f.state === 'tracker')]

  // "WO #n opened for {unit} · fault {code}." cuando una falla pasa a linked
  // por polling (no la que abrió esta misma sesión desde el ticket).
  const sig = rows.map((f) => `${f.key}=${f.state}`).join('|')
  const [prevSig, setPrevSig] = useState(sig)
  const [prevStates, setPrevStates] = useState<Map<string, FaultState>>(() => linkStates(rows))
  if (sig !== prevSig) {
    const opened = rows
      .filter((f) => f.state === 'linked' && f.wo && f.key !== fc.ownKey)
      .filter((f) => { const before = prevStates.get(f.key); return before != null && before !== 'linked' })
      .map((f) => `WO #${woNo(f.wo!)} opened for ${f.unit.unit} · fault ${f.code}.`)
    setPrevSig(sig)
    setPrevStates(linkStates(rows))
    if (opened.length) fc.announce(opened.join(' '))
  }

  if (!bridge.enabled) return null

  const compact = size === 'compact'
  const root = `fx-tks fx-tks--${tone}${compact ? ' fx-tks--compact' : ''}`
  const reeferData = bridge.reefer.data
  const woData = bridge.woList.data
  if ((!reeferData && bridge.reefer.isError) || (!woData && bridge.woList.isError)) {
    const reeferErr = !reeferData && bridge.reefer.isError
    return (
      <div className={`fx-tks-state fx-tks-state--${tone}`}>
        <PanelState
          status="error"
          what={reeferErr ? 'reefer status' : 'work orders'}
          error={reeferErr ? bridge.reefer.error : bridge.woList.error}
          onRetry={() => { void bridge.refetchAll() }}
        />
      </div>
    )
  }
  if (!reeferData || !woData) {
    return (
      <div className={`fx-tks-state fx-tks-state--${tone}`}>
        <PanelState status="loading" what="reefer faults" rows={unit ? 1 : 3} />
      </div>
    )
  }

  const shown = max != null && rows.length > max ? rows.slice(0, max) : rows
  const hidden = rows.length - shown.length
  const canCreate = can('maint.edit')
  const canRule = can('alerts.manage')

  const settingsLink = canRule ? (
    <button type="button" className="fx-link-quiet" onClick={() => nav.navigate('settings')}>Settings</button>
  ) : null
  const createBtn = (f: FaultLink) => canCreate ? (
    <Btn kind="ink" size="sm" onClick={() => fc.ask(f)}>Create work order</Btn>
  ) : null

  const stub = (f: FaultLink): ReactNode => {
    if (f.state === 'linked' && f.wo) {
      const wo = f.wo
      const n = woNo(wo)
      const mech = (wo.mechanic || '').trim()
      const waiting = isWaitingParts(wo)
      const stage = WO_LABEL[wo.status] + (waiting ? ', waiting on parts' : '')
      return (
        <button
          type="button"
          className="fx-stub"
          aria-label={`WO #${n}, ${stage}, ${mech || 'Unassigned'}. Open work order.`}
          onClick={() => onOpenWo(wo.id)}
        >
          <span className="fx-stub-top">
            <span className="fx-stub-no"><span className="fx-stub-k">WO</span>#{n}</span>
            <Icon name="arrowRight" size={20} className="fx-stub-go" />
          </span>
          <span className="fx-stub-row">
            <WoStage compact status={wo.status} waitingParts={waiting} />
            <MechAvatar name={mech} />
            {fresh.has(wo.id) && <NewChip />}
          </span>
        </button>
      )
    }
    let title: string
    let detail: string | null = null
    let actions: ReactNode = null
    switch (f.state) {
      case 'pending': {
        const since = bridge.pendingSince(f.key)
        if (since != null && now - since >= WAIT_LONG_MS) {
          title = 'Still waiting on the alert cycle'
          actions = createBtn(f)
        } else {
          title = 'Opening a work order…'
          detail = 'Within one alert cycle (≤ 60 s)'
        }
        break
      }
      case 'below_min':
        title = `Severity ${f.sev} is below your minimum (${bridge.rule.minSeverity}).`
        detail = 'No work order.'
        actions = createBtn(f)
        break
      case 'rule_off': {
        title = 'Rule is off · logged, no work order.'
        const create = createBtn(f)
        actions = settingsLink || create ? <>{settingsLink}{create}</> : null
        break
      }
      case 'unknown':
        title = 'Rule status unavailable'
        actions = createBtn(f)
        break
      case 'simulated':
        title = 'Simulated data · no work orders are created.'
        break
      default:
        title = 'Tracker alert · doesn’t open work orders.'
    }
    return (
      <div className="fx-stub">
        <p className="fx-stub-t">{title}</p>
        {detail && <p className="fx-stub-d">{detail}</p>}
        {actions != null && <div className="fx-stub-actions">{actions}</div>}
      </div>
    )
  }

  const ruleSummary = (): ReactNode => {
    if (bridge.source === 'simulated') return 'Simulated data · no work orders are created.'
    const r = bridge.rule
    if (r.status === 'on') return `Auto work orders: On · severity ≥ ${r.minSeverity} · within one alert cycle (≤ 60 s)`
    if (r.status === 'off') {
      return <>Auto work orders: Off · faults are logged without a work order{settingsLink}</>
    }
    return 'Rule status unavailable'
  }

  const c = fc.confirm ? faultConfirm(fc.confirm) : null

  return (
    <div className="fx-tks-wrap">
      {shown.length === 0 ? (
        <div className={root}>
          <div className="fx-tk-empty">
            <p className="fx-tk-empty-t">{tone === 'band' ? 'No reefer faults right now.' : 'No open faults.'}</p>
            <p className="fx-tk-empty-d">{ruleSummary()}</p>
          </div>
        </div>
      ) : (
        <ol className={root}>
          {shown.map((f) => {
            const d = faultDesc(f)
            const a = faultAction(f)
            const sevWord = SEV_LABEL[f.sev] ?? ''
            const read = compact ? null : readingOf(f.unit)
            const since = f.state === 'linked' && f.wo ? sinceWo(f.wo)
              : f.state === 'pending' && bridge.pendingSince(f.key) != null
                ? `seen ${fmtAgo(Math.max(0, now - bridge.pendingSince(f.key)!))}`
                : null
            const sevClass = f.sev >= 3 ? 3 : f.sev === 2 ? 2 : 1
            return (
              <li key={f.key} className="fx-tk-li">
                <article
                  className={`fx-tk fx-tk--${tone}${read ? '' : ' fx-tk--noread'}`}
                  aria-label={`${f.unit.unit}: ${d || f.code || 'Fault'}, severity ${f.sev}${sevWord ? ', ' + sevWord : ''}`}
                >
                  <div className={`fx-sev fx-sev--${sevClass}`} aria-hidden="true">
                    <span className="fx-sev-k">SEV</span>
                    <span className="fx-sev-n">{f.sev}</span>
                    {sevWord && <span className="fx-sev-w">{sevWord}</span>}
                  </div>
                  <div className="fx-tk-unit">
                    {onShowUnit ? (
                      <button type="button" className="fx-tk-unit-name fx-tk-unit-btn" onClick={() => onShowUnit(f.unit.unit)}>
                        {f.unit.unit}
                      </button>
                    ) : (
                      <p className="fx-tk-unit-name">{f.unit.unit}</p>
                    )}
                    <p className="fx-tk-fault">
                      {d || f.code || 'Fault'}
                      {d && f.code && <> <span className="fx-tk-code">· {f.code}</span></>}
                    </p>
                    {since && (
                      <p className="fx-tk-since"><Icon name="clock" size={16} />{since}</p>
                    )}
                    {showOperatorAction && a && <p className="fx-tk-action">Operator action: {a}</p>}
                  </div>
                  {read && (
                    <div className="fx-tk-read">
                      <p className="fx-tk-k">{read.k}</p>
                      <p className="fx-tk-val">
                        <span className="fx-tk-big">
                          {read.big}
                          {read.unit && <span className="fx-tk-u">{read.unit}</span>}
                        </span>
                        {read.dev && (
                          <span className={`fx-dev fx-dev--${read.dev.tone}`}>
                            <Icon name={read.dev.up ? 'arrowUp' : 'arrowDown'} size={16} />
                            {read.dev.text}
                            <span className="sr-only">{read.dev.up ? ' over setpoint' : ' under setpoint'}</span>
                          </span>
                        )}
                      </p>
                      {read.ref && <p className="fx-tk-ref">{read.ref}</p>}
                    </div>
                  )}
                  {stub(f)}
                  {f.state === 'linked' && (
                    <span className="fx-conduit" aria-hidden="true"><Icon name="arrowRight" size={16} /></span>
                  )}
                </article>
              </li>
            )
          })}
        </ol>
      )}
      {hidden > 0 && overflow && <div className="fx-tks-more">{overflow(hidden)}</div>}
      <p className="sr-only" role="status">{fc.live}</p>
      <ConfirmDialog
        open={c != null}
        title={c?.title ?? ''}
        body={c?.body}
        details={c?.details}
        confirmLabel="Create work order"
        tone="neutral"
        busy={fc.busy}
        onConfirm={fc.create}
        onCancel={fc.cancel}
      />
    </div>
  )
}
