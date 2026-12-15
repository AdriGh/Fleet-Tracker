// Origen de la WO en el drawer (primera sección cuando hay origen).
// Reefer: pozo con la falla, el snapshot del momento en que se abrió, la
// acción del operador y "LIVE NOW" desde ['reefer'] (solo con cold_chain).
// El desvío va en texto con el chip fx-dev (sin escala). Defect: badge +
// primera línea del complaint. Scan: badge + archivo.
import type { ReeferResponse, WorkOrder } from '../../api'
import { PlanBadge } from '../../components/PlanGate'
import { Icon, SourceBadge } from '../../components/cockpit'
import { fmtAgo, fmtTemp } from '../../cockpit/format'
import { useNow } from '../../cockpit/hooks'
import { useNav } from '../../cockpit/nav'
import { feedSource, sourceLabel, stripRfMarker } from '../../cockpit/reefer'
import { tzAgoMs } from '../../cockpit/time'
import { originOf } from '../../cockpit/wo'
import { DevChip } from './bits'
import { faultInfo, openedHow } from './meta'

type ReeferState = {
  data?: ReeferResponse
  isPending: boolean
  isError: boolean
}

export function WoOrigin({ wo, coldChain, reefer }: {
  wo: WorkOrder
  coldChain: boolean
  reefer: ReeferState
}) {
  const origin = originOf(wo)
  if (origin === 'manual') return null
  if (origin === 'reefer') return <ReeferOrigin wo={wo} coldChain={coldChain} reefer={reefer} />
  const first = stripRfMarker(wo.complaint || '').split('\n').map((l) => l.trim()).find(Boolean)
  return (
    <section className="wov-origin" aria-label="Origin">
      <SourceBadge source={wo.source} status={wo.status} />
      {origin === 'defect' && first && <span className="wov-origin-text">{first}</span>}
      {origin === 'scan' && wo.invoice_file_name && (
        <span className="wov-origin-text ck-code">{wo.invoice_file_name}</span>
      )}
    </section>
  )
}

function ReeferOrigin({ wo, coldChain, reefer }: {
  wo: WorkOrder
  coldChain: boolean
  reefer: ReeferState
}) {
  const nav = useNav()
  const f = faultInfo(wo)
  const diag = f?.diag
  const how = openedHow(wo.complaint)
  // Con return y setpoint, el desvío va en su propia línea:
  // "Return {temp} · {chip} vs setpoint {temp}".
  const both = f?.sp != null && f.ret != null
  const snap = [
    !both && f?.sp != null ? `Setpoint ${fmtTemp(f.sp)}` : null,
    !both && f?.ret != null ? `Return ${fmtTemp(f.ret)}` : null,
    f?.supply != null ? `Supply ${fmtTemp(f.supply)}` : null,
    f?.mode ? `Mode ${f.mode}` : null,
  ].filter(Boolean).join(' · ')
  return (
    <section className="wov-origin wov-origin--reefer" aria-label="Origin">
      <div className="wov-origin-grid">
        <div className="wov-origin-col">
          <span className="ck-label">FAULT</span>
          <span className="ck-code wov-fault-code">{diag?.code ?? '—'}</span>
          {diag?.desc && <span className="wov-origin-text">{diag.desc}</span>}
        </div>
        <div className="wov-origin-col">
          <span className="ck-label">SNAPSHOT AT FAULT</span>
          <span className="wov-origin-help">From when the work order opened</span>
          {both && (
            <span className="wov-origin-text wov-devline">
              <span className="ck-num">Return {fmtTemp(f.ret)}</span>
              <DevChip setpoint={f.sp} value={f.ret} />
              <span className="ck-num">vs setpoint {fmtTemp(f.sp)}</span>
            </span>
          )}
          {(snap || !both) && <span className="wov-origin-text ck-num">{snap || '—'}</span>}
        </div>
        <div className="wov-origin-col">
          <span className="ck-label">OPERATOR ACTION</span>
          <span className="wov-origin-text">{diag?.action || '—'}</span>
        </div>
        <div className="wov-origin-col">
          <span className="ck-label">LIVE NOW</span>
          <LiveNow wo={wo} code={diag?.code ?? null} coldChain={coldChain} reefer={reefer} />
        </div>
      </div>
      <div className="wov-origin-foot">
        <span>Source: {sourceLabel(diag?.source)}{how ? ` · ${how}` : ''}</span>
        {coldChain && (
          <button type="button" className="fx-link"
            onClick={() => nav.navigate('coldchain', { kind: 'reefer-unit', unit: wo.unit })}>
            View unit in Cold Chain
            <Icon name="arrowRight" size={16} />
          </button>
        )}
      </div>
    </section>
  )
}

function LiveNow({ wo, code, coldChain, reefer }: {
  wo: WorkOrder
  code: string | null
  coldChain: boolean
  reefer: ReeferState
}) {
  const now = useNow(10_000)
  if (!coldChain) {
    return (
      <span className="wov-live">
        <PlanBadge feature="cold_chain" />
        <span className="ck-muted">Live reefer status</span>
      </span>
    )
  }
  if (reefer.isPending) return <span className="wov-live ck-faint">Loading…</span>
  const src = feedSource(reefer.data, false)
  if (reefer.isError || src === 'unavailable') {
    return <span className="wov-live ck-faint">Live status unavailable</span>
  }
  if (src === 'simulated') return <span className="wov-live ck-muted">Demo data</span>
  const u = reefer.data?.units.find((x) => x.unit === wo.unit)
  if (!u) return <span className="wov-live ck-muted">Not reporting now</span>
  const active = code != null && (u.alarms ?? []).some((a) => String(a.code).trim() === code)
  const ago = tzAgoMs(u.updated, now)
  return (
    <span className="wov-live">
      <span className="wov-devline">
        <span className="ck-num">Return {fmtTemp(u.return_f)}</span>
        <DevChip setpoint={u.setpoint_f} value={u.return_f} />
        <span className="ck-num">vs setpoint {fmtTemp(u.setpoint_f)}</span>
      </span>
      <span className={active ? 'wov-live-fault' : 'ck-muted'}>
        {active ? `Fault ${code} still active` : 'Fault cleared'}
      </span>
      {ago != null && <span className="ck-faint">Updated {fmtAgo(ago)}</span>}
    </span>
  )
}
