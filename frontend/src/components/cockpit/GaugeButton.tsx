import { useEffect, useState, type ReactNode } from 'react'
import { usePlateReveal } from '../../cockpit/hooks'
import { StatCard, type StatTone } from '../ds'

type GaugeButtonProps = {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: StatTone
  progress?: number
  splitTone?: StatTone
  state?: 'ready' | 'loading' | 'error'
  pressed?: boolean
  onClick?: () => void
  ariaLabel?: string
  controls?: string
}

const PULSE_MS = 3600   // 3 × 1,2 s

/**
 * Medidor de la placa (hijo directo de StatCluster). Con onClick es un
 * <button class="ck-gauge"> (aria-pressed solo si `pressed` está definido);
 * sin onClick, el StatCard solo. Cargando: esqueletos; error: '—' + "Couldn’t
 * load" en neutral (nunca 0). Si el tono cambia, el LED pulsa 3 veces; en la
 * primera carga de la sesión, los ticks se encienden escalonados (Reveal).
 */
export function GaugeButton({
  label, value, sub, tone = 'neutral', progress, splitTone, state = 'ready',
  pressed, onClick, ariaLabel, controls,
}: GaugeButtonProps) {
  const shownTone: StatTone = state === 'error' ? 'neutral' : tone

  // Pulse: solo cuando un medidor ya listo cambia de tono (no al cargar).
  const [prev, setPrev] = useState({ tone: shownTone, state })
  const [pulse, setPulse] = useState(0)
  if (prev.tone !== shownTone || prev.state !== state) {
    if (prev.state === 'ready' && state === 'ready') setPulse((p) => Math.abs(p) + 1)
    setPrev({ tone: shownTone, state })
  }
  useEffect(() => {
    if (pulse <= 0) return
    const id = window.setTimeout(() => setPulse((p) => (p === pulse ? -p : p)), PULSE_MS)
    return () => window.clearTimeout(id)
  }, [pulse])

  const reveal = usePlateReveal(state === 'ready')
  const fx = (pulse > 0 ? ' ck-gauge--pulse' : '') + (reveal ? ' ck-gauge--reveal' : '')

  const shownValue = state === 'loading' ? <span className="ck-skel ck-skel--value" />
    : state === 'error' ? '—' : value
  const shownSub = state === 'loading' ? <span className="ck-skel ck-skel--sub" />
    : state === 'error' ? <span className="ck-gauge-err">Couldn’t load</span> : sub

  if (!onClick) {
    return (
      <StatCard
        label={label}
        value={shownValue}
        sub={shownSub}
        tone={shownTone}
        progress={state === 'ready' ? progress : undefined}
        splitTone={state === 'ready' ? splitTone : undefined}
        className={fx.trim() || undefined}
        role={ariaLabel ? 'group' : undefined}
        aria-label={ariaLabel}
        aria-busy={state === 'loading' ? true : undefined}
      />
    )
  }

  return (
    <button
      type="button"
      className={'ck-gauge' + fx}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      aria-controls={controls}
      aria-busy={state === 'loading' ? true : undefined}
      onClick={onClick}
    >
      <StatCard
        label={label}
        value={shownValue}
        sub={shownSub}
        tone={shownTone}
        progress={state === 'ready' ? progress : undefined}
        splitTone={state === 'ready' ? splitTone : undefined}
      />
    </button>
  )
}
