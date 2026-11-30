// Marca Rigsmith (handoff jul-2026): R facetada itálica −7° (el rig) + llave combinada
// como asta (el smith). Colores SOLO por tokens (spec §7.3):
//   tone 'ink' (default): R var(--color-ink), llave var(--color-brand)
//   tone 'paper' (solo fondos oscuros): R var(--color-surface-2), llave var(--color-brand-bright)
// Ratchet (.rs-wrench en styles.css): hover del .rs-logo = 1 ciclo; `auto` = 3 ciclos al
// montar/activarse; `playKey` > 0: cada cambio remonta el SVG y reproduce 1 ciclo (también
// con `auto`). Ese ciclo es un estilo inline que se retira al terminar (animationend): si
// quedara, le ganaría al :hover y la marca no volvería a ratchetear al pasar el cursor.
// Con efectos reducidos el CSS global lo deja quieto.
// Uso:
//   <Logo />                                        // lockup nav/footer
//   <RigsmithMark className="h-28 w-28" auto={inView} playKey={clicks} />
//   // chispas desde el anillo hex:
//   const r = markEl.getBoundingClientRect()
//   sparks({ x: r.left + MARK_HEX_RING.x * r.width, y: r.top + MARK_HEX_RING.y * r.height }, { count: 6 })
import { useState, type CSSProperties } from 'react'

/** Centro del anillo hex como fracción del cuadro de la marca (para disparar chispas). */
export const MARK_HEX_RING = { x: 0.283, y: 0.75 } as const

type Tone = 'ink' | 'paper'

const ONCE: CSSProperties = { animation: 'rsRatchet 1.6s cubic-bezier(0.34, 1.56, 0.64, 1) 1' }

function MarkSvg({
  className = '',
  tone = 'ink',
  once = false,
  decorative = false,
}: {
  className?: string
  tone?: Tone
  once?: boolean
  decorative?: boolean
}) {
  const r = tone === 'paper' ? 'fill-surface-2' : 'fill-ink'
  const w = tone === 'paper' ? 'fill-brand-bright' : 'fill-brand'
  // El ciclo único ya corrió: sin estilo inline (cada playKey nuevo remonta y lo reinicia).
  // Con el puntero encima no hay ciclo extra: el :hover usa la misma animation-name.
  const [spent, setSpent] = useState(false)
  const playing = once && !spent
  return (
    <svg
      viewBox="0 0 200 200"
      className={`block ${className}`}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'Rigsmith' })}
    >
      <g transform="translate(8 0) skewX(-7)">
        <path
          className={r}
          d="M88 34 H130 Q154 34 154 57 V79 Q154 96 136 101 L164 152 L138 160 L110 104 H88 V82 H118 Q128 82 128 73 V63 Q128 56 118 56 H88 Z"
        />
        <g
          className="rs-wrench"
          style={playing ? ONCE : undefined}
          onAnimationEnd={
            playing
              ? (e) => {
                  if (e.animationName === 'rsRatchet') setSpent(true)
                }
              : undefined
          }
        >
          <path
            className={w}
            fillRule="evenodd"
            transform="rotate(-45 65 40)"
            d="M51 58 L51 36 L58 26 L72 26 L79 36 L79 58 Z M58 26 H72 V43 Q72 50 65 50 Q58 50 58 43 Z"
          />
          <path className={w} d="M57 50 H74 L71.5 136 H59.5 Z" />
          <path
            className={w}
            fillRule="evenodd"
            d="M67 133 L81.7 141.5 V158.5 L67 167 L52.3 158.5 V141.5 Z M67 141 L74.8 145.5 V154.5 L67 159 L59.2 154.5 V145.5 Z"
          />
        </g>
      </g>
    </svg>
  )
}

/** Marca sola, tamaño libre. `auto` fuerza el ratchet sin hover (3 ciclos, finito). */
export function RigsmithMark({
  className = 'h-9 w-9',
  auto = false,
  tone = 'ink',
  playKey,
}: {
  className?: string
  auto?: boolean
  tone?: Tone
  playKey?: number
}) {
  return (
    <span className={`rs-logo ${auto ? 'rs-logo-auto' : ''} inline-block`}>
      <MarkSvg key={playKey ?? 0} className={className} tone={tone} once={!!playKey} />
    </span>
  )
}

/** Lockup de nav/footer: marca + wordmark Space Grotesk bold tracking −0.03em. */
export default function Logo({
  withWordmark = true,
  className = '',
  tone = 'ink',
}: {
  withWordmark?: boolean
  className?: string
  tone?: Tone
}) {
  return (
    <span className={`rs-logo inline-flex items-center gap-2 ${className}`}>
      <MarkSvg className="-my-1 h-9 w-9" tone={tone} decorative={withWordmark} />
      {withWordmark && (
        <span
          className={`font-display text-[17px] font-bold tracking-[-0.03em] ${tone === 'paper' ? 'text-surface-2' : 'text-ink'}`}
        >
          Rigsmith
        </span>
      )}
    </span>
  )
}
