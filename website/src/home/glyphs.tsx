// Glifos chicos de los videos del Home (HeroBackdrop, DemoReel): SVG inline con currentColor,
// siempre aria-hidden. Play y pausa son los mismos trazos que Play/Pause (weight "fill") de
// @phosphor-icons (MIT), que ya usa /features: importar el ícono de phosphor traería sus 6 pesos
// al JS inicial de `/` (~0.6 KB gzip cada uno); acá va solo el trazo.
// Uso: <PlayGlyph size={18} className="flex-none" />  ·  <PlusGlyph className="size-4" />

type GlyphProps = { size?: number; className?: string }

export function PlayGlyph({ size = 16, className = '' }: GlyphProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 256 256" width={size} height={size} fill="currentColor" className={className}>
      <path d="M240,128a15.74,15.74,0,0,1-7.6,13.51L88.32,229.65a16,16,0,0,1-16.2.3A15.86,15.86,0,0,1,64,216.13V39.87a15.86,15.86,0,0,1,8.12-13.82,16,16,0,0,1,16.2.3L232.4,114.49A15.74,15.74,0,0,1,240,128Z" />
    </svg>
  )
}

export function PauseGlyph({ size = 16, className = '' }: GlyphProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 256 256" width={size} height={size} fill="currentColor" className={className}>
      <path d="M216,48V208a16,16,0,0,1-16,16H160a16,16,0,0,1-16-16V48a16,16,0,0,1,16-16h40A16,16,0,0,1,216,48ZM96,32H56A16,16,0,0,0,40,48V208a16,16,0,0,0,16,16H96a16,16,0,0,0,16-16V48A16,16,0,0,0,96,32Z" />
    </svg>
  )
}

/** "+" del <details> (mismo trazo que el PlusIcon del FAQ de /pricing): rota 45° al abrir. */
export function PlusGlyph({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" className={className}>
      <path d="M8 2.75v10.5M2.75 8h10.5" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" />
    </svg>
  )
}
