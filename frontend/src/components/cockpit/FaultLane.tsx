import { useState, type ReactNode } from 'react'
import type { FaultLink, FaultState } from '../../cockpit/bridge'
import { fmtTemp } from '../../cockpit/format'
import { useFreshIds, useNow } from '../../cockpit/hooks'
import { useNav } from '../../cockpit/nav'
import { SEV_LABEL } from '../../cockpit/reefer'
import { ageDays, fmtAgeDays, serverClock } from '../../cockpit/time'
import type { BridgeState } from '../../cockpit/useBridge'
import { isWaitingParts, woNo } from '../../cockpit/wo'
import { usePerms } from '../../perms'
import { notifyErr, notifyOk } from '../../toast'
import { Button } from '../ds'
import { ConfirmDialog } from './ConfirmDialog'
import { PanelState } from './PanelState'
import { Pill } from './Pill'
import { SourceBadge } from './SourceBadge'
import { WoStage } from './WoStage'

const WAIT_LONG_MS = 3 * 60_000

// RuleChip pasó a FaultTickets.tsx. FaultLane y Conduit quedan deprecados (fase C).

// ---- Conduit -----------------------------------------------------------------

type ConduitProps = {
  state: FaultState | 'idle'
  /** dataUpdatedAt: cada cambio dispara el bead (pending / unknown). */
  tick?: number
}

/** Conducto entre la falla y el taller (decorativo, aria-hidden). */
export function Conduit({ state, tick }: ConduitProps) {
  return (
    <span className={`ck-conduit ck-conduit--${state}`} aria-hidden="true">
      <span className="ck-conduit-line" />
      {state === 'linked' && <span className="ck-conduit-end" />}
      {(state === 'below_min' || state === 'rule_off') && <span className="ck-conduit-stop" />}
      {(state === 'pending' || state === 'unknown') && <span key={tick ?? 0} className="ck-conduit-bead" />}
      {state === 'idle' && <span className="ck-conduit-bead ck-conduit-bead--rest" />}
    </span>
  )
}

// ---- FaultLane ---------------------------------------------------------------

type FaultLaneProps = {
  bridge: BridgeState
  density: 'band' | 'page'
  max?: number
  unit?: string
  onOpenWo: (woId: number) => void
  onShowUnit?: (unit: string) => void
  overflow?: (hidden: number) => ReactNode
  className?: string
}

function SevPill({ sev }: { sev: number }) {
  const tone = sev === 3 ? 'danger' : sev === 2 ? 'warn' : 'neutral'
  const long = SEV_LABEL[sev]
  return (
    <Pill tone={tone} size="sm">
      Sev {sev}
      {long && <span className="ck-sev-long">· {long}</span>}
    </Pill>
  )
}

const CHIP: Record<Exclude<FaultState, 'linked'>, string> = {
  pending: '≤ 60 s',
  below_min: 'Below min',
  rule_off: 'Rule off',
  unknown: 'Unknown',
  simulated: 'Simulated',
  tracker: 'Tracker',
}

function snapshotOf(f: FaultLink): string {
  const u = f.unit
  return [
    u.setpoint_f != null ? `setpoint ${fmtTemp(u.setpoint_f)}` : null,
    u.return_f != null ? `return ${fmtTemp(u.return_f)}` : null,
    u.run_mode ? `mode ${u.run_mode}` : null,
  ].filter(Boolean).join(', ')
}

function confirmBody(f: FaultLink): string {
  const tail = 'We check this unit’s open work orders first, so this won’t duplicate one.'
  if (f.state === 'pending') return `The alert cycle hasn’t opened one yet. ${tail}`
  if (f.state === 'unknown') return `We couldn’t read the rule. ${tail}`
  return `This fault won’t open a work order by itself. ${tail}`
}

const linkStates = (faults: FaultLink[]) => new Map(faults.map((f) => [f.key, f.state] as const))

/**
 * Carril "falla de reefer → work order": COLD CHAIN · BRIDGE · SHOP.
 * `band` (Dashboard): filas de 44 px con eyebrows; las alarmas de tracker no
 * se muestran (las cuenta el pie de la pantalla). `page` (Cold Chain): filas
 * de 56 px con la acción del operador; las de tracker van al final.
 * Con `unit`, solo las fallas de esa unidad. Angosto: cada falla en 2 líneas.
 */
export function FaultLane({
  bridge, density, max, unit, onOpenWo, onShowUnit, overflow, className,
}: FaultLaneProps) {
  const { can } = usePerms()
  const nav = useNav()
  const now = useNow(10_000)
  const fresh = useFreshIds('workorders', bridge.woList.data?.workorders.map((w) => w.id))
  const [confirm, setConfirm] = useState<FaultLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState('')
  const [ownKey, setOwnKey] = useState<string | null>(null)

  let rows = unit ? bridge.faults.filter((f) => f.unit.unit === unit) : bridge.faults
  rows = density === 'band'
    ? rows.filter((f) => f.state !== 'tracker')
    : [...rows.filter((f) => f.state !== 'tracker'), ...rows.filter((f) => f.state === 'tracker')]

  // "WO #n opened for {unit} · fault {code}." cuando una fila pasa a linked
  // por polling (no las que abrió esta misma sesión desde el carril).
  const sig = rows.map((f) => `${f.key}=${f.state}`).join('|')
  const [prevSig, setPrevSig] = useState(sig)
  const [prevStates, setPrevStates] = useState(() => linkStates(rows))
  if (sig !== prevSig) {
    const opened = rows
      .filter((f) => f.state === 'linked' && f.wo && f.key !== ownKey)
      .filter((f) => { const before = prevStates.get(f.key); return before != null && before !== 'linked' })
      .map((f) => `WO #${woNo(f.wo!)} opened for ${f.unit.unit} · fault ${f.code}.`)
    setPrevSig(sig)
    setPrevStates(linkStates(rows))
    if (opened.length) setLive(opened.join(' '))
  }

  if (!bridge.enabled) return null

  const root = `ck-lane ck-lane--${density}${className ? ' ' + className : ''}`
  const reeferData = bridge.reefer.data
  const woData = bridge.woList.data
  if ((!reeferData && bridge.reefer.isError) || (!woData && bridge.woList.isError)) {
    const what = !reeferData && bridge.reefer.isError ? 'reefer status' : 'work orders'
    const error = !reeferData && bridge.reefer.isError ? bridge.reefer.error : bridge.woList.error
    return (
      <div className={root}>
        <PanelState status="error" what={what} error={error} onRetry={() => { void bridge.refetchAll() }} />
      </div>
    )
  }
  if (!reeferData || !woData) {
    return (
      <div className={root}>
        <PanelState status="loading" what="reefer faults" rows={unit ? 1 : 3} />
      </div>
    )
  }

  const shown = max != null && rows.length > max ? rows.slice(0, max) : rows
  const hidden = rows.length - shown.length
  const canCreate = can('maint.edit')
  const canRule = can('alerts.manage')
  const simulated = bridge.source === 'simulated'
  const tick = bridge.reefer.dataUpdatedAt

  const settingsBtn = canRule ? (
    <Button variant="quiet" size="sm" onClick={() => nav.navigate('settings')}>Settings →</Button>
  ) : null
  const createBtn = (f: FaultLink) => canCreate ? (
    <Button variant="ink" size="sm" onClick={() => setConfirm(f)}>Create work order</Button>
  ) : null

  const shop = (f: FaultLink): ReactNode => {
    switch (f.state) {
      case 'linked': {
        const wo = f.wo!
        const mech = (wo.mechanic || '').trim()
        return (
          <div className="ck-lane-line">
            <button type="button" className="ck-lane-wo" onClick={() => onOpenWo(wo.id)}>WO #{woNo(wo)}</button>
            <SourceBadge source="reefer" status={wo.status} compact fresh={fresh.has(wo.id)} />
            <WoStage compact status={wo.status} waitingParts={isWaitingParts(wo)} />
            <span className={'ck-lane-mech' + (mech ? '' : ' is-none')}>{mech || 'Unassigned'}</span>
            <span className="ck-lane-age">{fmtAgeDays(ageDays(wo.created_at))}</span>
          </div>
        )
      }
      case 'pending': {
        const since = bridge.pendingSince(f.key)
        if (since != null && now - since >= WAIT_LONG_MS) {
          return (
            <div className="ck-lane-line">
              <span className="ck-lane-text">Still waiting on the alert cycle</span>
              {createBtn(f)}
            </div>
          )
        }
        return (
          <>
            <div className="ck-lane-line"><span className="ck-lane-text">Waiting for the next alert cycle</span></div>
            {density === 'page' && (
              <div className="ck-lane-sub">The rule opens a work order within one alert cycle (≤ 60 s).</div>
            )}
          </>
        )
      }
      case 'below_min':
        return (
          <div className="ck-lane-line">
            <span className="ck-lane-text">
              Severity {f.sev} is below your minimum ({bridge.rule.minSeverity}). No work order.
            </span>
            {createBtn(f)}
          </div>
        )
      case 'rule_off':
        return (
          <div className="ck-lane-line">
            <span className="ck-lane-text">Rule is off · logged, no work order.</span>
            {settingsBtn}
            {createBtn(f)}
          </div>
        )
      case 'unknown':
        return (
          <div className="ck-lane-line">
            <span className="ck-lane-text">Rule status unavailable</span>
            {createBtn(f)}
          </div>
        )
      case 'simulated':
        return <div className="ck-lane-line"><span className="ck-lane-text">Simulated data · no work orders are created.</span></div>
      case 'tracker':
        return <div className="ck-lane-line"><span className="ck-lane-text">Tracker alert · doesn’t open work orders.</span></div>
    }
  }

  const emptyShop = (): ReactNode => {
    if (simulated) return <span className="ck-lane-text">Simulated data · no work orders are created.</span>
    const r = bridge.rule
    if (r.status === 'on') {
      return <span className="ck-lane-text">Auto work orders: On · severity ≥ {r.minSeverity} · within one alert cycle (≤ 60 s)</span>
    }
    if (r.status === 'off') {
      return (
        <>
          <span className="ck-lane-text">Auto work orders: Off · faults are logged without a work order</span>
          {settingsBtn}
        </>
      )
    }
    return <span className="ck-lane-text">Rule status unavailable</span>
  }

  const create = async () => {
    const f = confirm
    if (!f) return
    setBusy(true)
    try {
      const res = await bridge.createFromFault(f)
      const n = woNo(res.wo)
      const msg = res.status === 'existing'
        ? `WO #${n} is already open for this fault.`
        : `WO #${n} opened for ${f.unit.unit}.`
      notifyOk(msg)
      setLive(msg)
      setOwnKey(f.key)
      setConfirm(null)
      if (res.status === 'existing') onOpenWo(res.wo.id)
    } catch (e) {
      notifyErr('Couldn’t create the work order', e)
      setLive('Couldn’t create the work order.')
    } finally {
      setBusy(false)
    }
  }

  const snap = confirm ? snapshotOf(confirm) : ''
  const desc = (f: FaultLink) => (f.alarm.description || '').trim()
  const action = (f: FaultLink) => (f.alarm.operator_action || '').trim()

  return (
    <div className={root}>
      {density === 'band' && (
        <div className="ck-lane-head" aria-hidden="true">
          <span className="ck-eyebrow">COLD CHAIN</span>
          <span className="ck-eyebrow">BRIDGE</span>
          <span className="ck-eyebrow">SHOP</span>
        </div>
      )}
      <ul className="ck-lane-rows">
        {shown.length === 0 ? (
          <li className="ck-lane-row ck-lane-row--idle">
            <div className="ck-lane-cell ck-lane-cc">
              <div className="ck-lane-line">
                <span className="ck-lane-text">{density === 'page' ? 'No open faults.' : 'No reefer faults right now.'}</span>
              </div>
            </div>
            <div className="ck-lane-cell ck-lane-bridge">
              <div className="ck-lane-line"><Conduit state="idle" /></div>
            </div>
            <div className="ck-lane-cell ck-lane-shop">
              <div className="ck-lane-line">{emptyShop()}</div>
            </div>
          </li>
        ) : shown.map((f) => {
          const d = desc(f)
          const a = action(f)
          return (
            <li key={f.key} className={`ck-lane-row ck-lane-row--${f.state}`}>
              <div className="ck-lane-cell ck-lane-cc">
                <div className="ck-lane-line">
                  <SevPill sev={f.sev} />
                  {onShowUnit ? (
                    <button type="button" className="ck-lane-unit" onClick={() => onShowUnit(f.unit.unit)}>
                      {f.unit.unit}
                    </button>
                  ) : (
                    <span className="ck-lane-unit">{f.unit.unit}</span>
                  )}
                  {f.code && <span className="ck-lane-code">{f.code}</span>}
                  {d && <span className="ck-lane-desc" title={a ? `${d} · ${a}` : d}>{d}</span>}
                </div>
                {density === 'page' && a && <div className="ck-lane-sub">Operator action: {a}</div>}
              </div>
              <div className="ck-lane-cell ck-lane-bridge">
                <div className="ck-lane-line">
                  <Conduit state={f.state} tick={tick} />
                  <span className="ck-lane-chip">
                    {f.state === 'linked' ? (serverClock(f.wo?.created_at) ?? '—') : CHIP[f.state]}
                  </span>
                </div>
              </div>
              <div className="ck-lane-cell ck-lane-shop">{shop(f)}</div>
            </li>
          )
        })}
      </ul>
      {hidden > 0 && overflow && <div className="ck-lane-more">{overflow(hidden)}</div>}
      <p className="sr-only" role="status">{live}</p>
      <ConfirmDialog
        open={confirm != null}
        title={confirm ? `Create a work order for ${confirm.unit.unit}?` : ''}
        body={confirm ? confirmBody(confirm) : undefined}
        details={confirm ? [
          { label: 'Fault', after: desc(confirm) ? `${confirm.code} · ${desc(confirm)}` : confirm.code },
          { label: 'Priority', after: confirm.sev >= 3 ? 'High (severity 3)' : `Normal (severity ${confirm.sev})` },
          ...(snap ? [{ label: 'Snapshot', after: snap }] : []),
        ] : undefined}
        confirmLabel="Create work order"
        tone="neutral"
        busy={busy}
        onConfirm={create}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
