// "Create work order" desde una falla de reefer (sale de FaultLane, §4.6):
// confirmación, alta con bridge.createFromFault, toasts y región viva.
import { useState } from 'react'
import type { FaultLink } from '../../cockpit/bridge'
import { fmtTemp } from '../../cockpit/format'
import type { BridgeState } from '../../cockpit/useBridge'
import { woNo } from '../../cockpit/wo'
import { notifyErr, notifyOk } from '../../toast'

/** Texto de la regla "falla → WO" (title del RuleChip). */
export const RULE_TITLE = (n: number) =>
  `A fault at or above severity ${n} opens a work order within one alert cycle (≤ 60 s). No duplicates while one is open for the same unit and fault.`

/** Descripción de la alarma, sin espacios a los costados ('' si no tiene). */
export const faultDesc = (f: FaultLink) => (f.alarm.description || '').trim()

/** Acción sugerida al operador ('' si no tiene). */
export const faultAction = (f: FaultLink) => (f.alarm.operator_action || '').trim()

function snapshotOf(f: FaultLink): string {
  const u = f.unit
  return [
    u.setpoint_f != null ? `setpoint ${fmtTemp(u.setpoint_f)}` : null,
    u.return_f != null ? `return ${fmtTemp(u.return_f)}` : null,
    u.run_mode ? `mode ${u.run_mode}` : null,
  ].filter(Boolean).join(', ')
}

/** Título, cuerpo y detalles de la confirmación (los de FaultLane). */
export function faultConfirm(f: FaultLink): {
  title: string
  body: string
  details: { label: string; after: string }[]
} {
  const tail = 'We check this unit’s open work orders first, so this won’t duplicate one.'
  const body = f.state === 'pending' ? `The alert cycle hasn’t opened one yet. ${tail}`
    : f.state === 'unknown' ? `We couldn’t read the rule. ${tail}`
      : `This fault won’t open a work order by itself. ${tail}`
  const d = faultDesc(f)
  const snap = snapshotOf(f)
  return {
    title: `Create a work order for ${f.unit.unit}?`,
    body,
    details: [
      { label: 'Fault', after: d ? `${f.code} · ${d}` : f.code },
      { label: 'Priority', after: f.sev >= 3 ? 'High (severity 3)' : `Normal (severity ${f.sev})` },
      ...(snap ? [{ label: 'Snapshot', after: snap }] : []),
    ],
  }
}

export interface FaultCreate {
  /** Falla en confirmación (null = cerrada). */
  confirm: FaultLink | null
  ask: (f: FaultLink) => void
  cancel: () => void
  create: () => Promise<void>
  busy: boolean
  /** Último mensaje para la región viva (role="status"). */
  live: string
  announce: (msg: string) => void
  /** Falla que abrió esta sesión: su paso a linked no se vuelve a anunciar. */
  ownKey: string | null
}

/**
 * Estado y acción de "Create work order". Si ya había una WO abierta para la
 * falla, avisa y la abre con `opts.onOpenWo`.
 */
export function useFaultCreate(
  bridge: BridgeState,
  opts?: { onOpenWo?: (woId: number) => void },
): FaultCreate {
  const [confirm, setConfirm] = useState<FaultLink | null>(null)
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState('')
  const [ownKey, setOwnKey] = useState<string | null>(null)

  const create = async () => {
    const f = confirm
    if (!f) return
    setBusy(true)
    try {
      const res = await bridge.createFromFault(f)
      const n = woNo(res.wo)
      const msg = res.status === 'existing'
        ? `WO #${n} is already open for this fault.`
        : `WO #${n} opened for ${f.unit.unit}.`
      notifyOk(msg)
      setLive(msg)
      setOwnKey(f.key)
      setConfirm(null)
      if (res.status === 'existing') opts?.onOpenWo?.(res.wo.id)
    } catch (e) {
      notifyErr('Couldn’t create the work order', e)
      setLive('Couldn’t create the work order.')
    } finally {
      setBusy(false)
    }
  }

  return {
    confirm,
    ask: setConfirm,
    cancel: () => setConfirm(null),
    create,
    busy,
    live,
    announce: setLive,
    ownKey,
  }
}
