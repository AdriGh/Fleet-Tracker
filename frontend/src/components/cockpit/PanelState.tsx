import type { ReactNode } from 'react'
import { Btn } from './Btn'

type PanelStateProps = {
  status: 'loading' | 'error' | 'empty' | 'ready'
  what: string
  rows?: number
  error?: unknown
  onRetry?: () => void
  empty?: { title: string; body?: string; action?: ReactNode }
  children?: ReactNode
}

// Primera línea del error, ≤140 caracteres.
function errorLine(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const line = raw.split('\n')[0].trim()
  return line.length > 140 ? line.slice(0, 139) + '…' : line
}

/**
 * Estados de un panel: esqueleto estático de bloques (aparece a los 150 ms;
 * "Loading…" a los 1,5 s), error con "Try again" (nunca ceros), vacío o los
 * children.
 */
export function PanelState({ status, what, rows = 6, error, onRetry, empty, children }: PanelStateProps) {
  if (status === 'ready') return <>{children}</>
  const err = status === 'error' ? errorLine(error) : ''
  return (
    <div className={`ck-state ck-state--${status}`} role="status" aria-live="polite">
      {status === 'loading' && (
        <>
          {Array.from({ length: rows }, (_, i) => <span key={i} className="ck-skel-row" />)}
          <p className="ck-state-wait">Loading…</p>
        </>
      )}
      {status === 'error' && (
        <>
          <p className="ck-state-title">Couldn’t load {what}.</p>
          {err && <p className="ck-state-err">{err}</p>}
          {onRetry && (
            <Btn size="sm" className="ck-state-action" onClick={onRetry}>Try again</Btn>
          )}
        </>
      )}
      {status === 'empty' && (
        <>
          <p className="ck-state-title">{empty?.title ?? `No ${what}.`}</p>
          {empty?.body && <p className="ck-state-body">{empty.body}</p>}
          {empty?.action != null && <div className="ck-state-action">{empty.action}</div>}
        </>
      )}
    </div>
  )
}
