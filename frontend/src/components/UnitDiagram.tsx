// Diagrama por unidad (v2.21): vista superior con el layout de ejes REAL de
// cada unidad (tractor 3 ejes, 2 ejes, camión rígido, tráiler, reefer,
// flatbed, chasis) — reemplaza al dibujo fijo de TruckDiagram.
//
// Muestra dos cosas a la vez:
//   - cada llanta con su última calificación del walkaround (good / fair /
//     bad / sin inspeccionar) y su posición (LF, 2LO…);
//   - cada pieza de carrocería pintada si tiene defectos abiertos (conteo por
//     zona de truckZones, el mismo contrato que tenía TruckDiagram).
// Con `onSelect` las llantas son botones (paso "tires" del walkaround). Con
// `keyboard={false}` solo responden al toque y al mouse: la pantalla ya tiene
// otro control equivalente de 44 px (los botones de posición de New DVIR) y
// las llantas del dibujo miden 22 px.
import type { KeyboardEvent } from 'react'
import type { UnitLayout } from '../api'
import { ZONE_LABEL, type ZoneId } from '../truckZones'
import {
  geometryFor, tireLabel, type Part, type TireMap, type TireShape,
} from '../unitGeometry'

interface Props {
  layout: UnitLayout
  tires?: TireMap
  zones?: Record<string, number>
  selected?: string
  onSelect?: (pos: string) => void
  /** Con onSelect: false = las llantas no entran en el orden del teclado. */
  keyboard?: boolean
  legend?: boolean
  className?: string
}

export default function UnitDiagram({
  layout, tires = {}, zones = {}, selected, onSelect, keyboard = true, legend = true,
  className = '',
}: Props) {
  const g = geometryFor(layout)
  const has = (z: ZoneId | null) => !!z && (zones[z] ?? 0) > 0
  // Defectos de llanta del DVIR (sin posición): si ninguna llanta tiene
  // calificación propia, el conteo por zona marca todas.
  const anyRated = g.tires.some((t) => tires[t.pos])
  const tireZoneHit = has('tires') && !anyRated

  const part = (p: Part, i: number) => {
    const cls = `${p.cls} ${p.zone ? `ud-z ${has(p.zone) ? 'has' : 'ok'}` : ''}`
    const title = p.zone
      ? `${ZONE_LABEL[p.zone]}: ${has(p.zone)
        ? `${zones[p.zone]} open defect${zones[p.zone] > 1 ? 's' : ''}`
        : 'no open defects'}`
      : undefined
    const el = p.shape === 'circle'
      ? <circle cx={p.x + p.w / 2} cy={p.y + p.h / 2} r={p.w / 2} />
      : <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} />
    return (
      <g key={i} className={cls}>
        {title && <title>{title}</title>}
        {el}
      </g>
    )
  }

  const tire = (t: TireShape) => {
    const st = tires[t.pos]
    const state = st ? `t-${st.rating}` : tireZoneHit ? 't-zone' : 't-none'
    const sel = selected === t.pos
    const label = tireLabel(t.pos, st)
    const interactive = !!onSelect
    const focusable = interactive && keyboard
    const onKey = (e: KeyboardEvent<SVGGElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onSelect?.(t.pos)
      }
    }
    return (
      <g key={t.pos}
        className={`ud-tire ${state} ${sel ? 'sel' : ''} ${interactive ? 'is-btn' : ''}`}
        {...(focusable ? {
          role: 'button', tabIndex: 0, 'aria-label': label,
          'aria-pressed': sel, onClick: () => onSelect?.(t.pos), onKeyDown: onKey,
        } : interactive ? { onClick: () => onSelect?.(t.pos) } : {})}>
        <title>{label}</title>
        {sel && (
          <rect className="ud-tire-ring" x={t.x - 3} y={t.y - 3}
            width={t.w + 6} height={t.h + 6} rx={6} />
        )}
        <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={t.r} />
        <text x={t.x + t.w / 2} y={t.y + t.h / 2 + 2.4}>{t.pos}</text>
      </g>
    )
  }

  const badges = (Object.keys(g.badges) as ZoneId[])
    .filter((z) => has(z) && !(z === 'tires' && anyRated))

  return (
    <div className={`unit-diagram ${className}`}>
      <span className="ud-front" aria-hidden="true">▲ Front</span>
      <svg viewBox={`0 0 ${g.width} ${g.height}`} className="ud-svg"
        role="img"
        aria-label={`${layout.label}, top view${onSelect && keyboard ? ', tap a tire to inspect it' : ''}`}>
        {g.parts.map(part)}
        {g.axles.map((a, i) => (
          <line key={i} className="ud-axle" x1={a.x1} y1={a.y} x2={a.x2} y2={a.y} />
        ))}
        {g.tires.map(tire)}
        {g.overlay.map((p, i) => part(p, 1000 + i))}
        {g.caption && (
          <text className="ud-caption" x={g.caption.x} y={g.caption.y + 3}>
            {g.caption.text}
          </text>
        )}
        {badges.map((z) => {
          const [x, y] = g.badges[z]!
          return (
            <g key={z} className="ud-badge">
              <circle cx={x} cy={y} r={8.5} />
              <text x={x} y={y + 3.2}>{zones[z]}</text>
            </g>
          )
        })}
      </svg>
      {legend && (
        <ul className="ud-legend">
          <li><i className="sw t-good" /> Good</li>
          <li><i className="sw t-fair" /> Fair</li>
          <li><i className="sw t-bad" /> Bad</li>
          <li><i className="sw t-none" /> Not inspected</li>
          {Object.values(zones).some((n) => n > 0) && (
            <li><i className="sw z-has" /> Open defect</li>
          )}
        </ul>
      )}
    </div>
  )
}
