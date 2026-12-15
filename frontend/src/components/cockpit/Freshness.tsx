import { useState } from 'react'
import { fmtAgo } from '../../cockpit/format'
import { useMediaQuery, useNow } from '../../cockpit/hooks'
import { Btn } from './Btn'
import { Icon } from './Icon'

type FreshTextProps = {
  updatedAt: number
  isError?: boolean
  staleAfterMs?: number
}

/**
 * Texto de frescura para el subtítulo: "Updated 40 s ago". Stale y error van
 * en ámbar y se anuncian en una región polite. Sin LED ni "LIVE".
 */
export function FreshText({ updatedAt, isError, staleAfterMs = 180_000 }: FreshTextProps) {
  const now = useNow(10_000)
  const ago = updatedAt > 0 ? Math.max(0, now - updatedAt) : 0
  const stale = updatedAt > 0 && ago >= staleAfterMs
  let text: string
  if (isError) text = updatedAt > 0 ? `Couldn’t refresh · last update ${fmtAgo(ago)}` : 'Couldn’t refresh'
  else if (updatedAt === 0) text = 'Loading…'
  else if (ago < 10_000) text = 'Updated just now'
  else if (!stale) text = `Updated ${fmtAgo(ago)}`
  else text = `Stale · updated ${fmtAgo(ago)}`
  return (
    <>
      <span className={'ck-fresh-text' + (isError ? ' is-error' : stale ? ' is-stale' : '')}>{text}</span>
      <span className="sr-only" role="status">{isError ? 'Couldn’t refresh' : stale ? 'Stale' : ''}</span>
    </>
  )
}

type RefreshButtonProps = {
  onRefresh: () => Promise<unknown> | void
  label?: string
}

/**
 * Btn outline con ícono que da media vuelta por clic. El refetch de fondo no
 * lo deshabilita: solo un refresh manual pendiente (aria-busy). Con
 * movimiento reducido, el texto pasa a "Updating…".
 */
export function RefreshButton({ onRefresh, label = 'Refresh' }: RefreshButtonProps) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [manual, setManual] = useState(false)
  const [turns, setTurns] = useState(0)

  const refresh = async () => {
    if (manual) return
    setManual(true)
    setTurns((n) => n + 1)
    try {
      await onRefresh()
    } finally {
      setManual(false)
    }
  }

  return (
    <Btn
      loading={manual}
      onClick={refresh}
      icon={(
        <span key={turns} className={'fx-btn-ico' + (turns > 0 && !reduced ? ' fx-spin-half' : '')}>
          <Icon name="refresh" size={18} />
        </span>
      )}
    >
      {manual && reduced ? 'Updating…' : label}
    </Btn>
  )
}

type FreshnessProps = {
  updatedAt: number
  fetching?: boolean
  isError?: boolean
  staleAfterMs?: number
  /** @deprecated Ya no se pinta ("LIVE" se fue con la cabina). */
  live?: boolean
  onRefresh?: () => Promise<unknown> | void
}

/** Compatibilidad: FreshText + RefreshButton en línea (y "Try again" con error). */
export function Freshness({ updatedAt, fetching, isError, staleAfterMs, onRefresh }: FreshnessProps) {
  return (
    <span className="ck-fresh" data-fetching={fetching ? '' : undefined}>
      <FreshText updatedAt={updatedAt} isError={isError} staleAfterMs={staleAfterMs} />
      {onRefresh && <RefreshButton onRefresh={onRefresh} label={isError ? 'Try again' : 'Refresh'} />}
    </span>
  )
}
