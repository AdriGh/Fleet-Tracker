// Las pestañas de la página DVIR (4.1): tablist con tabindex móvil. ←/→,
// Home y End mueven y eligen (activación automática: cada pestaña carga
// rápido); Tab entra al panel. Seleccionada = tinta con la raya de abajo.
import { useRef, type KeyboardEvent } from 'react'
import type { DvirTab } from '../../cockpit/nav'

export const DVIR_TABS: { id: DvirTab; label: string }[] = [
  { id: 'dvirs', label: 'DVIRs' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'daily', label: 'Daily reports' },
  { id: 'form', label: 'Form' },
]

export const tabId = (base: string, t: DvirTab) => `${base}-tab-${t}`
export const panelId = (base: string) => `${base}-panel`

export function DvirTabs({ value, onChange, idBase }: {
  value: DvirTab
  onChange: (t: DvirTab) => void
  idBase: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.max(0, DVIR_TABS.findIndex((t) => t.id === value))

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = DVIR_TABS.length
    const next = e.key === 'ArrowRight' ? (at + 1) % n
      : e.key === 'ArrowLeft' ? (at - 1 + n) % n
        : e.key === 'Home' ? 0
          : e.key === 'End' ? n - 1 : -1
    if (next < 0) return
    e.preventDefault()
    refs.current[next]?.focus()
    onChange(DVIR_TABS[next].id)
  }

  return (
    <div role="tablist" aria-label="DVIR" className="dvx-tabs" onKeyDown={onKeyDown}>
      {DVIR_TABS.map((t, i) => {
        const sel = i === at
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="tab"
            id={tabId(idBase, t.id)}
            aria-selected={sel}
            aria-controls={panelId(idBase)}
            tabIndex={sel ? 0 : -1}
            className="dvx-tab"
            onClick={() => { if (!sel) onChange(t.id) }}
          >
            <span className="ck-boldfix" data-text={t.label}>{t.label}</span>
          </button>
        )
      })}
    </div>
  )
}
