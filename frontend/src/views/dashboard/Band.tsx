// Banda roja "Reefer faults → work orders" (§4.6). Sin plan cold_chain no
// pinta nada; sin feed real (cargando, error, sin feed o demo de respaldo)
// es una franja neutra; con feed live o simulator, la banda completa.
import type { ReactNode } from 'react'
import { fmtInt } from '../../cockpit/format'
import { useNav } from '../../cockpit/nav'
import { isLiveFeed } from '../../cockpit/reefer'
import type { BridgeState } from '../../cockpit/useBridge'
import { Btn, FaultTickets, Icon, Pill, RuleChip } from '../../components/cockpit'
import { SECTION, titleId } from './dashData'

const TITLE = titleId(SECTION.band)

/** Mediana de cierre con números grandes y unidades en <small>: "3 h 40 min". */
function medianNode(ms: number | null): ReactNode {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  const totalMin = Math.max(1, Math.round(ms / 60_000))
  if (totalMin < 60) return <>{totalMin}<small> min</small></>
  const totalH = Math.floor(totalMin / 60)
  const min = totalMin % 60
  if (totalH < 24) {
    return min ? <>{totalH}<small> h </small>{min}<small> min</small></> : <>{totalH}<small> h</small></>
  }
  const d = Math.floor(totalH / 24)
  const h = totalH % 24
  return h ? <>{d}<small> d </small>{h}<small> h</small></> : <>{d}<small> d</small></>
}

type StripProps = { title: ReactNode; body?: ReactNode; action?: ReactNode; loading?: boolean }

/** Franja neutra (64 px): nunca un rojo que después desaparece. */
function Strip({ title, body, action, loading }: StripProps) {
  return (
    <section
      className="fx-tile dsh-strip"
      id={SECTION.band}
      aria-labelledby={TITLE}
      aria-busy={loading || undefined}
    >
      <h2 className="sr-only" id={TITLE} tabIndex={-1}>Reefer faults</h2>
      <Icon name="coldchain" size={20} className="dsh-strip-ico" />
      <div className="dsh-strip-text">
        <p className="dsh-strip-t">{title}</p>
        {body && <p className="dsh-strip-d">{body}</p>}
      </div>
      {loading && <span className="ck-skel dsh-strip-skel" aria-hidden="true" />}
      {action != null && <div className="dsh-strip-action">{action}</div>}
    </section>
  )
}

type BandProps = {
  bridge: BridgeState
  onOpenWo: (woId: number) => void
}

export function Band({ bridge, onOpenWo }: BandProps) {
  const nav = useNav()
  if (!bridge.enabled) return null

  const toColdChain = (
    <button type="button" className="fx-link" onClick={() => nav.navigate('coldchain')}>
      Cold Chain<Icon name="arrowRight" size={16} />
    </button>
  )
  const data = bridge.reefer.data
  if (!data) {
    if (bridge.reefer.isError) {
      return (
        <Strip
          title="Couldn’t load reefer status."
          action={<Btn size="sm" onClick={() => { void bridge.refetchAll() }}>Try again</Btn>}
        />
      )
    }
    return <Strip title="Checking the reefer feed…" loading />
  }
  if (!isLiveFeed(data)) {
    return data.available ? (
      <Strip title="Demo reefer data · not a live feed." action={toColdChain} />
    ) : (
      <Strip
        title="No live reefer feed connected."
        body="Faults and their work orders show up here once one is connected."
        action={toColdChain}
      />
    )
  }

  const loop = bridge.loop
  const woReady = !!bridge.woList.data
  return (
    <section className="dsh-band" id={SECTION.band} aria-labelledby={TITLE}>
      <div className="dsh-band-mark" aria-hidden="true"><Icon name="snow" /></div>
      <div className="dsh-band-head">
        <div className="dsh-band-title">
          <h2 className="dsh-band-h" id={TITLE} tabIndex={-1}>
            <span>Reefer faults</span>{' '}
            <svg className="dsh-band-arrow" viewBox="0 0 48 24" aria-hidden="true" focusable="false">
              <path d="M2 12h40M33 4l9 8-9 8" />
            </svg>{' '}
            <span className="sr-only">to </span><span>work orders</span>
          </h2>
          <RuleChip rule={bridge.rule} tone="band" />
          {bridge.source === 'simulator' && <Pill tone="outline" className="dsh-band-pill">Simulator</Pill>}
        </div>
        <dl className="dsh-band-stats">
          <div>
            <dt>Closed in 30 days</dt>
            <dd>{woReady ? fmtInt(loop.closed30d) : '—'}</dd>
          </div>
          <div>
            <dt>Median time to close</dt>
            <dd>{woReady ? medianNode(loop.medianCloseMs) : '—'}</dd>
          </div>
        </dl>
        {woReady && loop.truncated && <p className="dsh-band-note">From the latest 200 work orders</p>}
      </div>
      <FaultTickets
        bridge={bridge}
        tone="band"
        max={4}
        onOpenWo={onOpenWo}
        onShowUnit={(u) => nav.navigate('coldchain', { kind: 'reefer-unit', unit: u })}
        overflow={(n) => (
          <button type="button" className="fx-link dsh-band-more" onClick={() => nav.navigate('coldchain')}>
            +{fmtInt(n)} more in Cold Chain<Icon name="arrowRight" size={16} />
          </button>
        )}
      />
    </section>
  )
}
