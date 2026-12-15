import { fmtDelta, fmtTemp } from '../../cockpit/format'

type DeviationScaleProps = {
  setpoint: number | null
  value: number | null
  compact?: boolean
  label?: string
}

const RANGE = 10   // ±10 °F

/**
 * Escala de desvío contra el setpoint (±10 °F): pista, banda ±2, marcas ±5,
 * marca del setpoint y aguja (tinta / warn / danger). Fuera de rango, la aguja
 * queda clavada en el borde con un chevron. Sin datos, la pista va punteada.
 */
export function DeviationScale({ setpoint, value, compact, label = 'Return' }: DeviationScaleProps) {
  const w = compact ? 72 : 120
  const h = compact ? 10 : 14
  const pad = compact ? 3 : 4
  const half = w / 2 - pad
  const x = (d: number) => Math.round(w / 2 + (Math.max(-RANGE, Math.min(RANGE, d)) / RANGE) * half) + 0.5
  const mid = h / 2
  const hasData = setpoint != null && value != null
  const dev = hasData ? value - setpoint : null
  const abs = dev == null ? 0 : Math.abs(dev)
  const tone = abs <= 2 ? '' : abs <= 5 ? ' is-warn' : ' is-danger'
  const status = abs <= 2 ? 'in range' : abs <= 5 ? 'drifting' : 'out of range'
  const aria = dev != null
    ? `${label} ${fmtTemp(value)}, ${fmtDelta(dev)} off setpoint ${fmtTemp(setpoint)}, ${status}`
    : value != null ? `${label} ${fmtTemp(value)}, no setpoint` : `${label}: no reading`
  const bandTop = Math.round(h * 0.2)
  const bandH = h - bandTop * 2
  const markTop = Math.round(h * 0.3)
  const pinned = dev != null && abs > RANGE
  const nx = dev == null ? 0 : x(dev)
  return (
    <svg className="ck-dev" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={aria}>
      {hasData && (
        <>
          <rect className="ck-dev-band" x={x(-2)} y={bandTop} width={x(2) - x(-2)} height={bandH} />
          <line className="ck-dev-band-edge" x1={x(-2)} x2={x(-2)} y1={bandTop} y2={bandTop + bandH} />
          <line className="ck-dev-band-edge" x1={x(2)} x2={x(2)} y1={bandTop} y2={bandTop + bandH} />
        </>
      )}
      <line className={'ck-dev-track' + (hasData ? '' : ' is-empty')} x1={x(-RANGE)} x2={x(RANGE)} y1={mid} y2={mid} />
      <line className="ck-dev-mark" x1={x(-5)} x2={x(-5)} y1={markTop} y2={h - markTop} />
      <line className="ck-dev-mark" x1={x(5)} x2={x(5)} y1={markTop} y2={h - markTop} />
      {setpoint != null && <line className="ck-dev-sp" x1={x(0)} x2={x(0)} y1={1} y2={h - 1} />}
      {dev != null && (
        <line className={'ck-dev-needle' + tone} x1={nx} x2={nx} y1={0} y2={h} />
      )}
      {pinned && (
        dev > 0
          ? <path className="ck-dev-chev" d={`M${w - pad + 1} ${mid - 3}L${w} ${mid}L${w - pad + 1} ${mid + 3}Z`} />
          : <path className="ck-dev-chev" d={`M${pad - 1} ${mid - 3}L0 ${mid}L${pad - 1} ${mid + 3}Z`} />
      )}
    </svg>
  )
}
