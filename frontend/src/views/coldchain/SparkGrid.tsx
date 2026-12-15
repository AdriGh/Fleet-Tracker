import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { ReeferUnit } from '../../api'
import { fmtTemp } from '../../cockpit/format'
import { devTone } from '../../cockpit/reefer'
import { DAY_MS, excursionPath, excursions, gapLimit, linePath, linear, toPts, yDomain } from './chart'
import { HISTORY_STALE_MS, useReeferHistory } from './history'
import { stateClass } from './model'
import { useFetchSlot } from './sparkLimiter'

const W = 180
const H = 42

type CardProps = { unit: ReeferUnit; now: number; onOpen: (u: ReeferUnit) => void }

/** Mosaico de 24 h (spark / spark-top / spark-foot / now rt-*): botón, perezoso, radio 12 y --surface. */
function SparkCard({ unit: u, now, onOpen }: CardProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      const on = entries.some((e) => e.isIntersecting)
      setVisible(on)
      if (on) setSeen(true)
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Primero se pregunta sin habilitar (lee la caché). La primera carga pide
  // lugar en cuanto la tarjeta se vio; después solo se refresca si está a la
  // vista y los datos (o el error) tienen más de 60 s. Un pedido en curso
  // conserva su lugar hasta que termina.
  const [slot, setSlot] = useState(false)
  const { q, allowed } = useReeferHistory(u.id, slot)
  const fresh = q.data !== undefined && now - q.dataUpdatedAt <= HISTORY_STALE_MS
  const errorCooling = q.isError && now - q.errorUpdatedAt <= HISTORY_STALE_MS
  const firstLoad = q.data === undefined && !q.isError
  const need = allowed && (q.isFetching || (firstLoad ? seen : visible && !fresh && !errorCooling))
  const granted = useFetchSlot(need)
  if (granted !== slot) setSlot(granted)

  const tone = devTone(u)
  let body: ReactNode
  if (q.data === undefined && !q.isError) {
    body = <span className="ck-skel cc-spark-skel" />
  } else if (q.data === undefined) {
    body = <span className="spark-na">Couldn’t load</span>
  } else {
    let maxT = -Infinity
    for (const p of q.data.points) {
      const t = Date.parse(p.time)
      if (Number.isFinite(t)) maxT = Math.max(maxT, t)
    }
    const to = Math.max(now, maxT)
    const from = to - DAY_MS
    const pts = toPts(q.data.points, from, to)
    const domain = yDomain(pts, u.setpoint_f)
    if (pts.filter((p) => p.ret != null).length < 2 || !domain) {
      body = <span className="spark-na">No 24h history</span>
    } else {
      const gap = gapLimit(pts)
      const x = linear(from, to, 1, W - 1)
      const y = linear(domain.lo, domain.hi, H - 3, 3)
      const exc = excursions(pts, gap)
      const dots = exc.dots.map((p) => `M${x(p.t)} ${y(p.ret!)}h0.01`).join('')
      body = (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="spark-svg" aria-hidden="true" focusable="false">
          <path className="spk-set" fill="none" d={linePath(pts, 'sp', x, y, gap)} />
          <path className="spk-line cc-spk-line" fill="none" d={linePath(pts, 'ret', x, y, gap)} />
          <path className="cc-spk-exc" fill="none" d={excursionPath(exc.segments, x, y) + dots} />
        </svg>
      )
    }
  }

  return (
    <button ref={ref} type="button" className="cc-spark spark" onClick={() => onOpen(u)}>
      <span className="spark-top">
        <span className="spark-id">
          <strong>{u.unit}</strong>
          <small>{u.run_mode || u.state || '—'}</small>
        </span>
        <span className={`spark-state ${stateClass(u)}`} aria-hidden="true" />
      </span>
      {body}
      <span className="spark-foot">
        <span className={'now' + (tone ? ` rt-${tone}` : '')}>{fmtTemp(u.return_f)}</span>
        <span className="set">set {fmtTemp(u.setpoint_f)}</span>
      </span>
    </button>
  )
}

type Props = { units: ReeferUnit[]; now: number; onOpen: (u: ReeferUnit) => void }

/** Sección "Last 24 h · all units": grilla perezosa, 4 pedidos en vuelo como máximo. */
export function SparkGrid({ units, now, onOpen }: Props) {
  const headId = useId()
  return (
    <section className="cc-sparks" aria-labelledby={headId}>
      <div className="fx-section-head cc-sparks-head">
        <div className="fx-section-title">
          <h2 id={headId} className="fx-h2">Last 24 h · all units</h2>
          <span className="cc-panel-sub">Return air vs setpoint</span>
        </div>
      </div>
      <div className="spark-grid cc-spark-grid">
        {units.map((u) => <SparkCard key={u.id} unit={u} now={now} onOpen={onOpen} />)}
      </div>
    </section>
  )
}
