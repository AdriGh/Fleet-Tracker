import type { ReactNode } from 'react'
import { fmtInt } from '../../cockpit/format'

export type SplitSeg = {
  key: string
  value: number
  /** Texto de la leyenda, después del conteo en negrita: "PM", "Over 3 d". */
  label: string
  /** m1 = --mark-1 · m2 = --mark-2 · hollow = sin relleno, borde interior (se distingue por forma). */
  tone: 'm1' | 'm2' | 'hollow'
  /** Con onClick, la entrada de la leyenda es un botón con este nombre accesible. */
  onClick?: () => void
  name?: string
}

type SplitBarProps = {
  segments: SplitSeg[]
  /** Nombre de la figura cuando la leyenda no tiene botones (role="img"). */
  label?: string
  /** Algo al final de la leyenda, p. ej. "+2 undated". */
  extra?: ReactNode
  /** Los segmentos en 0 siguen en la leyenda (no en la barra): en una métrica
      de dos partes, "0 DOT" también se lee. */
  legendZero?: boolean
}

/**
 * Parte de un todo (§4.4.2-4.4.3): barra de 8 px con segmentos proporcionales
 * (mínimo 12 px) y su leyenda debajo. Los segmentos en 0 se omiten (de la
 * leyenda también, salvo con legendZero). Sin botones es una figura
 * (role="img"); con botones, la barra es decorativa y cada entrada de la
 * leyenda lleva su propio nombre.
 */
export function SplitBar({ segments, label, extra, legendZero = false }: SplitBarProps) {
  const drawn = segments.filter((s) => s.value > 0)
  const segs = legendZero ? segments : drawn
  const interactive = segs.some((s) => s.onClick)
  const bar = (
    <span className="dsh-split-bar" aria-hidden="true">
      {drawn.map((s) => (
        <i key={s.key} className={`dsh-mk dsh-mk--${s.tone}`} style={{ flexGrow: s.value }} />
      ))}
    </span>
  )
  const entry = (s: SplitSeg) => (
    <>
      <i className={`dsh-sw dsh-mk dsh-mk--${s.tone}`} aria-hidden="true" />
      <strong>{fmtInt(s.value)}</strong>&nbsp;{s.label}
    </>
  )

  if (interactive) {
    return (
      <div className="dsh-split">
        {bar}
        <span className="dsh-split-legend">
          {segs.map((s) => (s.onClick ? (
            <button
              key={s.key}
              type="button"
              className={'dsh-split-item dsh-split-btn' + (s.value ? '' : ' is-zero')}
              style={{ flexGrow: s.value }}
              aria-label={s.name}
              onClick={s.onClick}
            >
              {entry(s)}
            </button>
          ) : (
            <span key={s.key} className={'dsh-split-item' + (s.value ? '' : ' is-zero')} style={{ flexGrow: s.value }}>
              {entry(s)}
            </span>
          )))}
          {extra != null && <span className="dsh-split-extra">{extra}</span>}
        </span>
      </div>
    )
  }

  return (
    <div className="dsh-split" role="img" aria-label={label}>
      {bar}
      <span className="dsh-split-legend" aria-hidden="true">
        {segs.map((s) => (
          <span key={s.key} className={'dsh-split-item' + (s.value ? '' : ' is-zero')} style={{ flexGrow: s.value }}>
            {entry(s)}
          </span>
        ))}
        {extra != null && <span className="dsh-split-extra">{extra}</span>}
      </span>
    </div>
  )
}
