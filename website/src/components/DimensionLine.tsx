// Cota de plano (spec §7.3), HTML/CSS puro: tick · línea `control` · label mono
// `faint` centrado (el hueco alrededor del label es su halo) · línea · tick.
// Uso:
//   <DimensionLine label="≤ 60 s · one alert cycle" className="w-full" />
//   <DimensionLine label={<span ref={chronoRef}>0.0 s</span>} />      // label vivo por ref
//   <DimensionLine orientation="v" label="440" className="h-40" />     // vertical: darle alto
// El componente ocupa el ancho (h) o el alto (v) que le dé el contenedor.
import type { ReactNode } from 'react'

export function DimensionLine({
  label,
  orientation = 'h',
  className = '',
}: {
  label: ReactNode
  orientation?: 'h' | 'v'
  className?: string
}) {
  const text = 'whitespace-nowrap font-mono text-[11px] leading-none text-faint tnum'
  if (orientation === 'v') {
    return (
      <div className={`flex min-h-16 flex-col items-center ${className}`}>
        <span aria-hidden="true" className="h-px w-[9px] flex-none bg-control" />
        <span aria-hidden="true" className="w-px flex-1 bg-control" />
        <span className={`py-1.5 ${text}`}>{label}</span>
        <span aria-hidden="true" className="w-px flex-1 bg-control" />
        <span aria-hidden="true" className="h-px w-[9px] flex-none bg-control" />
      </div>
    )
  }
  return (
    <div className={`flex min-w-0 items-center ${className}`}>
      <span aria-hidden="true" className="h-[9px] w-px flex-none bg-control" />
      <span aria-hidden="true" className="h-px min-w-3 flex-1 bg-control" />
      <span className={`px-2 ${text}`}>{label}</span>
      <span aria-hidden="true" className="h-px min-w-3 flex-1 bg-control" />
      <span aria-hidden="true" className="h-[9px] w-px flex-none bg-control" />
    </div>
  )
}

export default DimensionLine
