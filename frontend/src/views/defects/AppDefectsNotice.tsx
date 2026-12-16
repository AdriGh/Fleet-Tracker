// Aviso de la fase 1 (V5): los defectos de la app que nadie cerró ahora se
// ven en Defects. Se ve hasta que alguien lo cierra en este navegador (se
// guarda en localStorage). "Show them" deja la tabla solo con los de la app
// (sin los demás filtros), donde está "Close all for this unit".
import { useState } from 'react'
import { Btn, Icon } from '../../components/cockpit'
import '../../styles/defects-app.css'

const KEY = 'rigsmith.defects.app-notice.dismissed'

function wasDismissed(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function AppDefectsNotice({ count, canEdit, onShow, onDismissed }: {
  /** Grupos de la app abiertos (sin demo). */
  count: number
  /** Sin permiso para cerrar, el aviso no pide cerrarlos. */
  canEdit: boolean
  onShow: () => void
  /** Después de cerrarlo: a dónde va el foco. */
  onDismissed?: () => void
}) {
  const [dismissed, setDismissed] = useState(wasDismissed)
  if (dismissed || count <= 0) return null
  const dismiss = () => {
    try { localStorage.setItem(KEY, '1') } catch { /* sin almacenamiento: solo por esta visita */ }
    setDismissed(true)
    onDismissed?.()
  }
  return (
    <div className="fx-note fx-note--warn dfa-notice" role="note" aria-label="Defects from the Rigsmith app">
      <div className="dfa-notice-text">
        <Icon name="defects" size={18} />
        <p>
          {count === 1
            ? '1 defect reported in a walkaround in the Rigsmith app now shows here.'
            : `${count.toLocaleString('en-US')} defects reported in walkarounds in the Rigsmith app now show here.`}
          {canEdit && (count === 1
            ? ' Close it if it’s already repaired.'
            : ' Close the ones already repaired.')}
        </p>
      </div>
      <div className="dfa-notice-actions">
        <Btn size="sm" onClick={onShow}>{count === 1 ? 'Show it' : 'Show them'}</Btn>
        <Btn size="sm" kind="quiet" icon={<Icon name="x" size={16} />} onClick={dismiss}>
          Dismiss
        </Btn>
      </div>
    </div>
  )
}
