// El firebox (spec §9.3): el ÚNICO objeto oscuro del sitio. bg-anvil, rounded-[10px], borde
// anvil-line; desktop w-12 a alto completo, mobile ancho completo × 32 px. Núcleo = línea de
// 2 px brand-bright al 35 % en reposo; cada línea leída lo hace "flamear" (capa con halo
// pre-pintado que SOLO anima opacity, 160 ms; la anima useForge por ref). Mientras la
// factura arrastrada se solapa (data-armed) el núcleo queda encendido.
// Label mono "AI" faint arriba, fuera de la caja. Todo es decorativo: aria-hidden.
import type { CSSProperties, RefObject } from 'react'

// Halo 0 0 12px 2px brand-bright al 55 % (por token, sin hex).
const HALO: CSSProperties = {
  boxShadow: '0 0 12px 2px color-mix(in srgb, var(--color-brand-bright) 55%, transparent)',
}
// Geometría del núcleo: horizontal en mobile, vertical desde md (sin transforms: el flamazo
// anima opacity y nada más).
const CORE =
  'pointer-events-none absolute rounded-full bg-brand-bright left-3 right-3 top-1/2 -mt-px h-[2px] ' +
  'md:left-1/2 md:right-auto md:top-3 md:bottom-3 md:mt-0 md:-ml-px md:h-auto md:w-[2px]'

export function Firebox({
  label,
  boxRef,
  coreRef,
  flareRef,
  className = '',
}: {
  label: string
  boxRef: RefObject<HTMLDivElement>
  coreRef: RefObject<HTMLSpanElement>
  flareRef: RefObject<HTMLSpanElement>
  className?: string
}) {
  return (
    <div aria-hidden="true" className={`flex flex-col gap-1.5 md:relative md:items-center ${className}`}>
      {/* Desktop: el label flota sobre la caja, así la caja mide lo mismo que la WO. */}
      <span className="font-mono text-[11px] font-medium leading-none tracking-[0.12em] text-faint md:absolute md:-top-[19px]">
        {label}
      </span>
      <div
        ref={boxRef}
        data-armed="false"
        className="group relative h-8 w-full rounded-[10px] border border-anvil-line bg-anvil md:h-auto md:min-h-24 md:w-12 md:flex-1"
      >
        <span ref={coreRef} className={`${CORE} opacity-35 transition-opacity duration-150 group-data-[armed=true]:opacity-100`} />
        <span
          ref={flareRef}
          className={`${CORE} opacity-0 transition-opacity duration-150 group-data-[armed=true]:opacity-70`}
          style={HALO}
        />
      </div>
    </div>
  )
}
