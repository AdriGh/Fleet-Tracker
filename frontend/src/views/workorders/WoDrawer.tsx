// Drawer de detalle de una WO (§5.2 del rediseño fusión). Lo usan Work
// Orders, el perfil de unidad, Dashboard y Cold Chain: las props no cambian.
// Cabecera "WO #n" de 32 px con etapa, unidad y acciones; cada sección es un
// pozo en --surface-2 de radio 12; campos fx-*; botones Btn.
//
// Las Modals que se abren adentro (ConfirmDialog, el CreatePoModal del
// QuickBuy) se montan DENTRO de Drawer.Content con el ModalHost: mientras
// haya una, Esc cierra solo la Modal y un clic fuera del drawer no cierra
// nada. `modal` de vaul queda en su default y nunca cambia.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Drawer } from 'vaul'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addWoLine, createPartsRequest, deleteWoInvoiceFile, deleteWoLine, deleteWorkOrder,
  downloadWoInvoiceFile, fetchWoInvoiceThumbUrl, getOrg, getReefer, getWorkOrder,
  listFleet, listParts, patchWorkOrder, sendWoInvoice, uploadWoInvoiceFile,
  viewWoInvoiceFile,
  type NotifyChannel, type Part, type WorkOrder, type WoPriority, type WoStatus,
} from '../../api'
import {
  Btn, ConfirmDialog, Icon, PanelState, Pill, SourceBadge, WoStage,
} from '../../components/cockpit'
import WorkOrderInvoice from '../../components/WorkOrderInvoice'
import { fmtInt, fmtMoney, plural } from '../../cockpit/format'
import { useMediaQuery } from '../../cockpit/hooks'
import { ModalHostContext, type ModalHost } from '../../cockpit/modalHost'
import { stripRfMarker, withRfMarker } from '../../cockpit/reefer'
import { fmtServerDate, serverClock } from '../../cockpit/time'
import { WO_LABEL, isWaitingParts, woLabel, woNo } from '../../cockpit/wo'
import { usePerms } from '../../perms'
import { usePlan } from '../../plan'
import { notifyErr, notifyOk } from '../../toast'
import { MechanicName, PriorityMark } from './bits'
import { PartOptions } from './inputs'
import {
  CAMPAIGN_OPTS, PIPELINE, bestAlternative, errorLine, findPart, isNotFound, woTimeline,
} from './meta'
import { StageBar } from './StageBar'
import { WoOrigin } from './WoOrigin'
import { WoPhotos } from './WoPhotos'
import { WoStockBanner } from './WoStockBanner'

type Confirm = 'delete' | 'send' | 'remove-invoice' | null
type Keyed<T> = { id: number; v: T }

const XIcon = <Icon name="x" size={18} />
// Impresora: no está en el set de íconos compartido (Icon.tsx).
const PrintIcon = (
  <svg className="fx-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M6 14h12v7H6z" />
  </svg>
)

export function WoDrawer({ woId, mechanics, onClose }: {
  woId: number | null
  mechanics: string[]
  /** `deleted`: la WO se borró desde el drawer (la fila que lo abrió va a desaparecer). */
  onClose: (info?: { deleted?: boolean }) => void
}) {
  const qc = useQueryClient()
  const { can } = usePerms()
  const plan = usePlan()
  const coldChain = plan.has('cold_chain')
  const editable = can('maint.edit')
  // ≤560 la tabla de líneas no entra en 5 columnas (la descripción quedaba en
  // ~2 px): Kind y Qty × cost bajan a una sublínea de la descripción.
  const narrowLines = useMediaQuery('(max-width: 560px)')
  const lineCols = (narrowLines ? 2 : 4) + (editable ? 1 : 0)
  const canInvoice = can('wo.invoice')
  const open = woId != null

  // WO mostrada. Los vínculos "child of" / "linked" cambian de WO sin cerrar
  // el drawer; cada apertura vuelve a la WO pedida. Al cerrar se conserva la
  // última, así el panel no se vacía mientras sale.
  const [track, setTrack] = useState({ open, from: woId, id: woId })
  if (open && (!track.open || track.from !== woId)) {
    setTrack({ open: true, from: woId, id: woId })
  } else if (!open && track.open) {
    setTrack({ open: false, from: track.from, id: track.id })
  }
  const shownId = track.id
  const goLinked = (id: number) => setTrack((t) => ({ ...t, id }))

  const woQ = useQuery({
    queryKey: ['workorder', shownId],
    queryFn: () => getWorkOrder(shownId as number),
    enabled: open && shownId != null,
    retry: (n, e) => !isNotFound(e) && n < 2,
  })
  const wo = woQ.data ?? null

  const partsQ = useQuery({ queryKey: ['parts'], queryFn: listParts })
  const orgQ = useQuery({ queryKey: ['org'], queryFn: getOrg })
  const fleetQ = useQuery({ queryKey: ['fleet'], queryFn: listFleet })
  // Estado vivo de la falla: solo con cold_chain y solo para WOs de reefer.
  const reeferQ = useQuery({
    queryKey: ['reefer'],
    queryFn: getReefer,
    enabled: open && coldChain && wo?.source === 'reefer',
    staleTime: 60_000,
  })
  const laborRate = orgQ.data?.labor_rate ?? 0
  const catalog = partsQ.data?.parts ?? []
  const org = orgQ.data
  // Datos de la unidad para el documento, de la caché de /fleet.
  const unitInfo = (fleetQ.data ?? []).find((u) => u.unit === wo?.unit)
  const timeline = wo ? woTimeline(wo) : []

  // Host de Modals (§2.6 / cockpit/modalHost.ts).
  const [hostEl, setHostEl] = useState<HTMLDivElement | null>(null)
  const [childModals, setChildModals] = useState(0)
  const modalHost = useMemo<ModalHost>(() => ({
    container: hostEl,
    register: () => {
      setChildModals((n) => n + 1)
      return () => setChildModals((n) => n - 1)
    },
  }), [hostEl])
  const blocking = childModals > 0

  // Foco: al abrir va al título; al cerrar vuelve a quien abrió el drawer
  // (la fila, la tarjeta o el link de otra pantalla).
  const titleRef = useRef<HTMLHeadingElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!open) return
    const a = document.activeElement
    openerRef.current = a instanceof HTMLElement && a !== document.body ? a : null
  }, [open])

  const [confirm, setConfirm] = useState<Confirm>(null)
  const [lineKind, setLineKind] = useState<'part' | 'labor'>('part')
  const [linePart, setLinePart] = useState('')
  const [lineDesc, setLineDesc] = useState('')
  const [lineQty, setLineQty] = useState('1')
  const [lineCost, setLineCost] = useState('')
  const [pmMiles, setPmMiles] = useState('')
  const [busy, setBusy] = useState(false)
  const [showDoc, setShowDoc] = useState(false)
  const [editComplaintFor, setEditComplaintFor] = useState<number | null>(null)
  // Envío: canales apagados por defecto; el email nace con el Bill-To. Todo
  // queda atado a la WO que se estaba editando.
  const [channels, setChannels] = useState<Keyed<{ email: boolean; sms: boolean }> | null>(null)
  const [emailEdit, setEmailEdit] = useState<Keyed<string> | null>(null)
  const [phoneEdit, setPhoneEdit] = useState<Keyed<string> | null>(null)
  const [sending, setSending] = useState(false)
  // Factura original adjunta.
  const invFileRef = useRef<HTMLInputElement | null>(null)
  const [invBusy, setInvBusy] = useState(false)
  const [invThumb, setInvThumb] = useState<{ key: string; url: string } | null>(null)

  const ch = channels && wo && channels.id === wo.id ? channels.v : { email: false, sms: false }
  const billEmail = wo && org ? org.billing?.[wo.company]?.email ?? '' : ''
  const toEmail = emailEdit && wo && emailEdit.id === wo.id ? emailEdit.v : billEmail
  const toPhone = phoneEdit && wo && phoneEdit.id === wo.id ? phoneEdit.v : ''
  const canSend = (ch.email || ch.sms)
    && (!ch.email || !!toEmail.trim()) && (!ch.sms || !!toPhone.trim())

  // Miniatura de la factura (auth → blob). El estado guarda la clave del
  // archivo: una miniatura de otro archivo nunca se muestra.
  const thumbKey = wo?.has_invoice_file ? `${wo.id}:${wo.invoice_file_name ?? ''}` : null
  const thumbWoId = wo?.id ?? null
  useEffect(() => {
    if (!thumbKey || thumbWoId == null) return
    let alive = true
    let url: string | null = null
    fetchWoInvoiceThumbUrl(thumbWoId)
      .then((u) => {
        if (!alive) { URL.revokeObjectURL(u); return }
        url = u
        setInvThumb({ key: thumbKey, url: u })
      })
      .catch(() => { /* sin miniatura: queda el ícono */ })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [thumbKey, thumbWoId])
  const thumbUrl = invThumb && invThumb.key === thumbKey ? invThumb.url : null

  function refreshWo(updated: WorkOrder) {
    qc.setQueryData(['workorder', updated.id], updated)
    qc.invalidateQueries({ queryKey: ['workorders'] })
  }

  // Elegir un part# del catálogo autollena descripción + costo.
  function pickPart(pn: string) {
    setLinePart(pn)
    const hit = findPart(catalog, pn)
    if (hit) {
      if (!lineDesc.trim()) setLineDesc(hit.description)
      setLineCost(String(hit.cost))
    }
  }

  // Al pasar a labor sin costo, trae la tarifa del taller.
  function changeKind(kind: 'part' | 'labor') {
    setLineKind(kind)
    if (kind === 'labor') {
      setLinePart('')
      if (!lineCost.trim() && laborRate) setLineCost(String(laborRate))
    }
  }

  async function setStatus(s: WoStatus) {
    if (!wo) return
    setBusy(true)
    try {
      const patch: Partial<WorkOrder> = { status: s }
      const crossesCompleted = PIPELINE.indexOf(s) >= PIPELINE.indexOf('completed')
      if (crossesCompleted && wo.is_pm && pmMiles.trim()) patch.pm_miles = Number(pmMiles)
      const updated = await patchWorkOrder(wo.id, patch)
      refreshWo(updated)
      if (crossesCompleted && updated.is_pm && updated.pm_miles) {
        qc.invalidateQueries({ queryKey: ['pm'] })
        qc.invalidateQueries({ queryKey: ['maint'] })
        notifyOk('PM updated', `${updated.unit} · last PM ${fmtInt(updated.pm_miles)} mi`)
      } else {
        notifyOk(`WO #${woNo(updated)}: ${WO_LABEL[s]}`)
      }
      if (updated.telegram) {
        if (updated.telegram.simulated) notifyOk('Telegram (dry run)', 'Simulated, nothing sent')
        else if (updated.telegram.sent) notifyOk('Telegram sent', 'Shop group notified')
        else notifyErr('Telegram failed', updated.telegram.detail)
      }
    } catch (e) {
      // Las compuertas del pipeline llegan como 400 con el motivo exacto.
      notifyErr('Can’t move there yet', e)
    } finally {
      setBusy(false)
    }
  }

  async function addLine() {
    if (!wo || !lineDesc.trim()) return
    setBusy(true)
    try {
      const updated = await addWoLine(wo.id, {
        kind: lineKind, description: lineDesc.trim(),
        qty: Number(lineQty) || 1, unit_cost: Number(lineCost) || 0,
        part_number: lineKind === 'part' ? linePart.trim() : '',
      })
      refreshWo(updated)
      setLinePart(''); setLineDesc(''); setLineQty('1'); setLineCost('')
    } catch (e) {
      notifyErr('Couldn’t add the line', e)
    } finally {
      setBusy(false)
    }
  }

  async function removeLine(lineId: number) {
    if (!wo) return
    try {
      refreshWo(await deleteWoLine(wo.id, lineId))
    } catch (e) {
      notifyErr('Couldn’t delete the line', e)
    }
  }

  // Swap de una línea sin stock por la alternativa en stock (misma cantidad).
  async function swapLine(line: { id: number; qty: number }, alt: Part) {
    if (!wo) return
    try {
      await deleteWoLine(wo.id, line.id)
      const updated = await addWoLine(wo.id, {
        kind: 'part', description: alt.description || alt.part_number,
        qty: line.qty || 1, unit_cost: alt.cost || 0,
        part_number: alt.part_number,
      })
      refreshWo(updated)
      qc.invalidateQueries({ queryKey: ['parts'] })
      notifyOk('Swapped', `${alt.part_number} · in stock`)
    } catch (e) {
      notifyErr('Couldn’t swap the part', e)
    }
  }

  async function saveField(patch: Partial<WorkOrder>) {
    if (!wo) return
    try {
      refreshWo(await patchWorkOrder(wo.id, patch))
    } catch (e) {
      notifyErr('Couldn’t save', e)
    }
  }

  // Subir reemplaza la factura existente.
  async function uploadInvoiceFile(file: File | undefined) {
    if (!wo || !file) return
    setInvBusy(true)
    try {
      const r = await uploadWoInvoiceFile(wo.id, file)
      qc.setQueryData<WorkOrder>(['workorder', wo.id], (prev) =>
        prev ? { ...prev, has_invoice_file: true, invoice_file_name: r.invoice_file_name } : prev)
      qc.invalidateQueries({ queryKey: ['workorders'] })
      notifyOk('Invoice attached', r.invoice_file_name)
    } catch (e) {
      notifyErr('Couldn’t upload the invoice', e)
    } finally {
      setInvBusy(false)
      if (invFileRef.current) invFileRef.current.value = ''
    }
  }

  async function removeInvoiceFile() {
    if (!wo) return
    setInvBusy(true)
    try {
      await deleteWoInvoiceFile(wo.id)
      qc.setQueryData<WorkOrder>(['workorder', wo.id], (prev) =>
        prev ? { ...prev, has_invoice_file: false, invoice_file_name: null } : prev)
      qc.invalidateQueries({ queryKey: ['workorders'] })
      notifyOk('Invoice removed')
    } catch (e) {
      notifyErr('Couldn’t remove the invoice', e)
    } finally {
      setInvBusy(false)
    }
  }

  // Envía el estimate/invoice por email (real) y/o SMS.
  async function sendDoc() {
    if (!wo) return
    const list: NotifyChannel[] = []
    if (ch.email) list.push('email')
    if (ch.sms) list.push('sms')
    if (!list.length) return
    setSending(true)
    try {
      const r = await sendWoInvoice(wo.id, {
        channels: list, email: toEmail.trim(), phone: toPhone.trim(),
        unit_info: unitInfo
          ? { vin: unitInfo.vin, year: unitInfo.year, make: unitInfo.make, model: unitInfo.model }
          : {},
      })
      const parts: string[] = []
      const fmt = (c: { ok: boolean; simulated: boolean; to: string; error: string } | undefined,
        label: string) => {
        if (!c) return
        parts.push(c.ok
          ? (c.simulated ? `${label} simulated (dry run)` : `${label} sent to ${c.to}`)
          : `${label} failed: ${c.error}`)
      }
      fmt(r.results.email, 'Email')
      fmt(r.results.sms, 'SMS')
      const anyFail = (r.results.email && !r.results.email.ok)
        || (r.results.sms && !r.results.sms.ok)
      if (anyFail) {
        notifyErr('Send issue', new Error(parts.join(' · ')))
      } else {
        notifyOk('Document sent', parts.join(' · '))
        setChannels({ id: wo.id, v: { email: false, sms: false } })
      }
    } catch (e) {
      notifyErr('Couldn’t send', e)
    } finally {
      setSending(false)
    }
  }

  async function deleteWo() {
    if (!wo) return
    try {
      await deleteWorkOrder(wo.id)
      qc.invalidateQueries({ queryKey: ['workorders'] })
      notifyOk(`${woLabel(wo)} deleted`)
      setConfirm(null)
      onClose({ deleted: true })
    } catch (e) {
      notifyErr('Couldn’t delete', e)
      setConfirm(null)
    }
  }

  // --- Estado del panel -------------------------------------------------------
  const missing = !wo && woQ.isError && isNotFound(woQ.error)
  const state: 'loading' | 'error' | 'missing' | 'ready' = wo ? 'ready'
    : woQ.isError ? (missing ? 'missing' : 'error') : 'loading'
  const n = wo ? woNo(wo) : ''
  const docKind = wo?.status === 'invoiced' ? 'invoice' : 'estimate'
  const title = state === 'ready' && wo ? `WO #${n} · ${wo.unit}`
    : state === 'error' ? 'Couldn’t load this work order.'
      : state === 'missing' ? 'This work order no longer exists.'
        : 'Loading work order…'
  const description = state === 'ready' && wo
    ? [wo.company, `opened ${fmtServerDate(wo.created_at)}`, (wo.mechanic || '').trim() || 'Unassigned']
      .filter(Boolean).join(' · ')
    : state === 'error' ? (errorLine(woQ.error) || 'The server didn’t answer.')
      : state === 'missing' ? 'It may have been deleted.'
        : 'Loading work order…'
  const isReefer = wo?.source === 'reefer'
  const lines = wo?.lines ?? []
  const nLines = wo ? (wo.lines?.length ?? wo.n_lines ?? 0) : 0
  const beforeCompleted = wo ? PIPELINE.indexOf(wo.status) < PIPELINE.indexOf('completed') : false
  const campaignLabel = (key: string) => CAMPAIGN_OPTS.find((c) => c.key === key)?.label ?? key

  return (
    <>
      <Drawer.Root direction="right" open={open} dismissible handleOnly
        onOpenChange={(o) => { if (!o) onClose() }}>
        <Drawer.Portal>
          <Drawer.Overlay className="ud-overlay wov-overlay" />
          <Drawer.Content
            ref={setHostEl}
            className="ud-content wo-drawer ck-modal-host wov-drawer"
            onOpenAutoFocus={(e) => { e.preventDefault(); titleRef.current?.focus() }}
            onCloseAutoFocus={(e) => {
              e.preventDefault()
              const el = openerRef.current
              if (el && el.isConnected) el.focus()
            }}
            onEscapeKeyDown={(e) => { if (blocking) e.preventDefault() }}
            onPointerDownOutside={(e) => { if (blocking) e.preventDefault() }}
          >
            <ModalHostContext.Provider value={modalHost}>
              <Drawer.Handle className="wo-drawer-handle" />
              <header className="ud-head wov-dhead">
                <div className="wov-dhead-bar">
                  <Drawer.Title ref={titleRef} tabIndex={-1}
                    className={'wov-dhead-title' + (state === 'ready' ? '' : ' is-msg')
                      + (state === 'loading' ? ' sr-only' : '')}>
                    {state === 'ready' && wo ? (
                      <>
                        <span className="wov-dhead-k">WO</span>
                        <span className="wov-dhead-n">#{n}</span>
                        <span className="sr-only"> · {wo.unit}</span>
                      </>
                    ) : title}
                  </Drawer.Title>
                  {state === 'loading' && <span className="ck-skel wov-skel-title" aria-hidden="true" />}
                  <span className="wov-dhead-tools">
                    {wo && (
                      <button type="button" className="ck-iconbtn wov-iconbtn"
                        aria-label={`Print ${docKind}`} title={`Print ${docKind}`}
                        disabled={!org} onClick={() => setShowDoc(true)}>
                        {PrintIcon}
                      </button>
                    )}
                    <button type="button" className="ck-iconbtn wov-iconbtn"
                      aria-label="Close" onClick={() => onClose()}>
                      {XIcon}
                    </button>
                  </span>
                </div>
                {wo && (
                  <div className="wov-dhead-tags">
                    <span className="wov-dhead-unit" aria-hidden="true">{wo.unit}</span>
                    <WoStage status={wo.status} waitingParts={isWaitingParts(wo)} compact />
                    <SourceBadge source={wo.source} status={wo.status} />
                    {wo.priority === 'high' && <PriorityMark priority="high" />}
                    {wo.is_pm && <Pill tone="outline" size="sm">PM</Pill>}
                  </div>
                )}
                {wo?.links && (wo.links.parent || wo.links.children.length > 0) && (
                  <div className="wo-link-row wov-links">
                    {wo.links.parent && (
                      <button type="button" className="wo-link-chip wov-link"
                        title={`Open parent WO #${wo.links.parent.display_no}`}
                        onClick={() => goLinked(wo.links!.parent!.id)}>
                        <span className="wo-link-eyebrow">child of</span>
                        #{wo.links.parent.display_no} · {wo.links.parent.unit}
                      </button>
                    )}
                    {wo.links.children.filter((k) => k.id !== wo.id).map((k) => (
                      <button type="button" key={k.id} className="wo-link-chip wov-link"
                        title={`Open linked WO #${k.display_no}`}
                        onClick={() => goLinked(k.id)}>
                        <span className="wo-link-eyebrow">linked</span>
                        #{k.display_no} · {k.unit}
                      </button>
                    ))}
                  </div>
                )}
                <div className="wov-dhead-main">
                  <Drawer.Description
                    className={'wov-dhead-desc' + (state === 'loading' ? ' sr-only' : '')}>
                    {description}
                  </Drawer.Description>
                  {state === 'loading' && <span className="ck-skel wov-skel-desc" aria-hidden="true" />}
                  {wo && (
                    <div className="wov-dhead-total">
                      <span className="wov-dhead-sum ck-num">{fmtMoney(wo.total)}</span>
                      <span className="wov-dhead-lines">{plural(nLines, 'line')}</span>
                    </div>
                  )}
                </div>
              </header>

              <div className="ud-body wov-dbody">
                {state === 'loading' && <PanelState status="loading" what="work order" rows={6} />}
                {state === 'error' && (
                  <div className="wov-dstate">
                    <Btn size="sm" onClick={() => { void woQ.refetch() }}>Try again</Btn>
                    <Btn kind="quiet" size="sm" onClick={() => onClose()}>Close</Btn>
                  </div>
                )}
                {state === 'missing' && (
                  <div className="wov-dstate">
                    <Btn size="sm" onClick={() => onClose()}>Close</Btn>
                  </div>
                )}

                {wo && (
                  <>
                    <WoOrigin wo={wo} coldChain={coldChain}
                      reefer={{ data: reeferQ.data, isPending: reeferQ.isPending, isError: reeferQ.isError }} />

                    <StageBar wo={wo} busy={busy} editable={editable} canInvoice={canInvoice}
                      onGo={setStatus} onWaiting={(v) => saveField({ waiting_parts: v })} />

                    {/* Complaint (+ título). En reefer, el marcador [rf:CODE] no se
                        muestra ni se edita, y se conserva al guardar (dedupe). */}
                    <section className="ud-sec wov-sec" key={`c-${wo.id}`}>
                      <h3>Complaint</h3>
                      {editable ? (
                        <>
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Title</span>
                            <input className="fx-input" defaultValue={wo.title}
                              onBlur={(e) => {
                                const v = e.target.value.trim()
                                if (v && v !== wo.title) saveField({ title: v })
                              }} />
                          </label>
                          {isReefer ? (
                            editComplaintFor === wo.id ? (
                              <label className="fx-field wov-field">
                                <span className="fx-field-label">Complaint</span>
                                <textarea key={wo.id} className="fx-textarea wov-textarea" rows={5}
                                  autoFocus
                                  defaultValue={stripRfMarker(wo.complaint)}
                                  onBlur={(e) => {
                                    const v = e.target.value
                                    if (v !== stripRfMarker(wo.complaint)) {
                                      saveField({ complaint: withRfMarker(v, wo.complaint) })
                                    }
                                    setEditComplaintFor(null)
                                  }} />
                              </label>
                            ) : (
                              <>
                                <p className="wov-complaint">{stripRfMarker(wo.complaint) || '—'}</p>
                                <Btn kind="quiet" size="sm" className="wov-inline-btn"
                                  icon={<Icon name="pencil" size={16} />}
                                  onClick={() => setEditComplaintFor(wo.id)}>
                                  Edit complaint
                                </Btn>
                              </>
                            )
                          ) : (
                            <label className="fx-field wov-field">
                              <span className="fx-field-label">Complaint</span>
                              <textarea key={wo.id} className="fx-textarea wov-textarea" rows={3}
                                defaultValue={wo.complaint}
                                placeholder="Complaint / detail"
                                onBlur={(e) => {
                                  if (e.target.value !== wo.complaint) saveField({ complaint: e.target.value })
                                }} />
                            </label>
                          )}
                        </>
                      ) : (
                        <>
                          <p className="wov-ro-title">{wo.title}</p>
                          <p className="wov-complaint">{stripRfMarker(wo.complaint) || '—'}</p>
                        </>
                      )}
                    </section>

                    {/* Details */}
                    <section className="ud-sec wov-sec" key={`d-${wo.id}`}>
                      <h3>Details</h3>
                      {editable ? (
                        <div className="wov-details">
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Mechanic</span>
                            <input className="fx-input" list="wo-mechanics-d"
                              defaultValue={wo.mechanic} placeholder="Unassigned"
                              onBlur={(e) => {
                                if (e.target.value !== wo.mechanic) saveField({ mechanic: e.target.value })
                              }} />
                            <datalist id="wo-mechanics-d">
                              {mechanics.map((m) => <option key={m} value={m} />)}
                            </datalist>
                          </label>
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Priority</span>
                            <select className="fx-select" value={wo.priority}
                              onChange={(e) => saveField({ priority: e.target.value as WoPriority })}>
                              <option value="low">Low</option>
                              <option value="normal">Normal</option>
                              <option value="high">High</option>
                            </select>
                          </label>
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Campaign</span>
                            <select className="fx-select" value={wo.campaign}
                              onChange={(e) => saveField({ campaign: e.target.value })}>
                              {CAMPAIGN_OPTS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                            </select>
                          </label>
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Shop invoice #</span>
                            <input className="fx-input" defaultValue={wo.shop_invoice}
                              placeholder="external shop"
                              onBlur={(e) => {
                                if (e.target.value !== wo.shop_invoice) saveField({ shop_invoice: e.target.value })
                              }} />
                          </label>
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Customer PO #</span>
                            <input className="fx-input" defaultValue={wo.po_number}
                              placeholder="optional"
                              onBlur={(e) => {
                                if (e.target.value !== wo.po_number) saveField({ po_number: e.target.value })
                              }} />
                          </label>
                          <label className="fx-field wov-field">
                            <span className="fx-field-label">Authorizer</span>
                            <input className="fx-input" defaultValue={wo.authorizer}
                              placeholder="optional"
                              onBlur={(e) => {
                                if (e.target.value !== wo.authorizer) saveField({ authorizer: e.target.value })
                              }} />
                          </label>
                          {wo.is_pm && beforeCompleted && (
                            <label className="fx-field wov-field">
                              <span className="fx-field-label">Odometer at PM completion (mi)</span>
                              <input className="fx-input" type="number" inputMode="numeric"
                                value={pmMiles} placeholder="431850"
                                onChange={(e) => setPmMiles(e.target.value)} />
                            </label>
                          )}
                        </div>
                      ) : (
                        <dl className="wov-details wov-details--ro">
                          <div><dt className="ck-label">Mechanic</dt><dd><MechanicName name={wo.mechanic} /></dd></div>
                          <div><dt className="ck-label">Priority</dt><dd><PriorityMark priority={wo.priority} /></dd></div>
                          <div><dt className="ck-label">Campaign</dt><dd>{wo.campaign ? campaignLabel(wo.campaign) : 'None'}</dd></div>
                          <div><dt className="ck-label">Shop invoice #</dt><dd className="ck-code">{wo.shop_invoice || '—'}</dd></div>
                          <div><dt className="ck-label">Customer PO #</dt><dd className="ck-code">{wo.po_number || '—'}</dd></div>
                          <div><dt className="ck-label">Authorizer</dt><dd>{wo.authorizer || '—'}</dd></div>
                        </dl>
                      )}
                      {wo.invoice_number && (
                        <p className="fx-note wov-note">
                          Invoice #: <strong className="ck-code">{wo.invoice_number}</strong>
                          {' '}· format in Settings, Company
                        </p>
                      )}
                      {(wo.service_date || wo.mileage != null) && (
                        <p className="fx-note wov-note">
                          {[wo.service_date ? `Service ${fmtServerDate(wo.service_date)}` : '',
                            wo.mileage != null ? `${fmtInt(wo.mileage)} mi` : '']
                            .filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </section>

                    {/* Factura original adjunta: ver, descargar, quitar o subir. */}
                    {(wo.has_invoice_file || editable) && (
                      <section className="ud-sec wov-sec wo-srcinv-sec">
                        <h3>Source invoice</h3>
                        <div className="wo-srcinv">
                          {wo.has_invoice_file ? (
                            <div className="wo-srcinv-card">
                              <button type="button" className="wo-srcinv-thumb"
                                aria-label="View invoice" title="View invoice" disabled={invBusy}
                                onClick={() => viewWoInvoiceFile(wo.id)
                                  .catch((e) => notifyErr('Couldn’t open', e))}>
                                {thumbUrl ? (
                                  <img src={thumbUrl} alt="" />
                                ) : (
                                  <span className="wo-srcinv-thumb-ph">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
                                      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                                      <path d="M14 3v5h5M9 13h6M9 17h6" />
                                    </svg>
                                  </span>
                                )}
                                <span className="wo-srcinv-thumb-badge">
                                  {(wo.invoice_file_name?.split('.').pop() || 'DOC').toUpperCase()}
                                </span>
                              </button>
                              <div className="wo-srcinv-body">
                                <span className="wo-srcinv-eyebrow">Attached document</span>
                                <span className="wo-srcinv-name" title={wo.invoice_file_name ?? ''}>
                                  {wo.invoice_file_name}
                                </span>
                                <div className="wo-srcinv-actions">
                                  <Btn size="sm" disabled={invBusy}
                                    onClick={() => viewWoInvoiceFile(wo.id)
                                      .catch((e) => notifyErr('Couldn’t open', e))}>
                                    View
                                  </Btn>
                                  <Btn size="sm" disabled={invBusy}
                                    onClick={() => downloadWoInvoiceFile(
                                      wo.id, wo.invoice_file_name ?? `invoice-${wo.id}`)
                                      .catch((e) => notifyErr('Couldn’t download', e))}>
                                    Download
                                  </Btn>
                                  {editable && (
                                    <Btn kind="quiet" size="sm" loading={invBusy}
                                      onClick={() => setConfirm('remove-invoice')}>
                                      Remove
                                    </Btn>
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <button type="button" className="wo-srcinv-drop"
                              disabled={invBusy} onClick={() => invFileRef.current?.click()}>
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
                                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 16V4M7 9l5-5 5 5" />
                                <path d="M5 20h14" />
                              </svg>
                              <span className="wo-srcinv-drop-t">Attach invoice</span>
                              <span className="wo-srcinv-drop-s">PDF or photo of the original shop invoice</span>
                            </button>
                          )}
                          {editable && (
                            <input ref={invFileRef} type="file" hidden accept=".pdf,image/*"
                              onChange={(e) => uploadInvoiceFile(e.target.files?.[0])} />
                          )}
                        </div>
                      </section>
                    )}

                    {/* Parts & labor */}
                    <section className="ud-sec wov-sec">
                      <h3>Parts &amp; labor <span className="wov-sec-count">{lines.length}</span></h3>
                      {lines.length > 0 && (
                        <div className="wov-lines-wrap">
                          <table className="ck-table wov-lines">
                            <caption className="sr-only">Parts and labor lines</caption>
                            <colgroup>
                              {!narrowLines && <col style={{ width: 80 }} />}
                              <col />
                              {!narrowLines && <col style={{ width: 136 }} />}
                              <col style={{ width: narrowLines ? 92 : 100 }} />
                              {editable && <col style={{ width: 44 }} />}
                            </colgroup>
                            <thead>
                              <tr>
                                {!narrowLines && <th scope="col">Kind</th>}
                                <th scope="col">Description</th>
                                {!narrowLines && <th scope="col" className="num">Qty × cost</th>}
                                <th scope="col" className="num">Total</th>
                                {editable && <th scope="col"><span className="sr-only">Remove</span></th>}
                              </tr>
                            </thead>
                            <tbody>
                              {lines.map((ln) => {
                                // ¿Parte sin stock suficiente? Solo mientras la WO
                                // está activa: al facturar se consume.
                                const cp = ln.kind === 'part' && ln.part_number
                                  ? findPart(catalog, ln.part_number) : undefined
                                const short = !!cp && (cp.on_hand ?? 0) < (ln.qty || 1)
                                  && !['completed', 'invoiced'].includes(wo.status)
                                const alt = short && cp ? bestAlternative(catalog, cp) : null
                                const desc = ln.description || ''
                                return (
                                  <Fragment key={ln.id}>
                                    <tr className={short ? 'wov-line-short' : undefined}>
                                      {!narrowLines && <td className="wov-kind">{ln.kind === 'part' ? 'Part' : 'Labor'}</td>}
                                      <td className={narrowLines ? 'wov-line-stack' : undefined}
                                        title={[ln.part_number, desc].filter(Boolean).join(' · ')}>
                                        {ln.part_number && <span className="ck-code wov-pn">{ln.part_number}</span>}
                                        {desc}
                                        {narrowLines && (
                                          <span className="wov-line-sub ck-num">
                                            {ln.kind === 'part' ? 'Part' : 'Labor'} · {ln.qty} × {fmtMoney(ln.unit_cost)}
                                          </span>
                                        )}
                                      </td>
                                      {!narrowLines && <td className="num ck-num">{ln.qty} × {fmtMoney(ln.unit_cost)}</td>}
                                      <td className="num ck-num">{fmtMoney(ln.total)}</td>
                                      {editable && (
                                        <td className="wov-line-x">
                                          <button type="button" className="ck-iconbtn wov-iconbtn"
                                            aria-label={`Remove line ${desc || ln.part_number || ''}`.trim()}
                                            onClick={() => removeLine(ln.id)}>
                                            {XIcon}
                                          </button>
                                        </td>
                                      )}
                                    </tr>
                                    {short && cp && (
                                      <tr className="wov-banner-row">
                                        <td colSpan={lineCols}>
                                          <WoStockBanner part={cp} alt={alt} need={ln.qty || 1}
                                            readOnly={!editable}
                                            onSwap={(a) => swapLine(ln, a)}
                                            onBought={() => {
                                              qc.invalidateQueries({ queryKey: ['parts'] })
                                              qc.invalidateQueries({ queryKey: ['purchase-orders'] })
                                            }}
                                            onRequest={async () => {
                                              await createPartsRequest({
                                                part_number: cp.part_number,
                                                description: cp.description || cp.part_number,
                                                qty: ln.qty || 1,
                                                unit_cost: cp.cost || 0,
                                                vendor: cp.vendor_name || '',
                                                source: 'wo',
                                                source_ref: woLabel(wo),
                                              })
                                              qc.invalidateQueries({ queryKey: ['parts-requests'] })
                                              notifyOk('Parts request queued', `${cp.part_number} · see Purchasing`)
                                            }} />
                                        </td>
                                      </tr>
                                    )}
                                  </Fragment>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {editable && (
                        <div className="wov-line-add">
                          <select className="fx-select wov-line-kind" aria-label="Line type" value={lineKind}
                            onChange={(e) => changeKind(e.target.value as 'part' | 'labor')}>
                            <option value="part">Part</option>
                            <option value="labor">Labor</option>
                          </select>
                          {lineKind === 'part' && (
                            <input className="fx-input wov-line-pn" list="wo-drawer-parts"
                              aria-label="Part number" title="Part number (catalog)"
                              placeholder="Part #" value={linePart}
                              onChange={(e) => pickPart(e.target.value)} />
                          )}
                          <input className="fx-input wov-line-desc" aria-label="Description"
                            placeholder={lineKind === 'part' ? 'LED brake lamp' : 'Replace + test'}
                            value={lineDesc}
                            onChange={(e) => setLineDesc(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') addLine() }} />
                          <input className="fx-input wov-line-n" type="number" inputMode="decimal"
                            aria-label={lineKind === 'part' ? 'Quantity' : 'Hours'}
                            placeholder={lineKind === 'part' ? 'qty' : 'hrs'}
                            value={lineQty} onChange={(e) => setLineQty(e.target.value)} />
                          <input className="fx-input wov-line-n" type="number" inputMode="decimal"
                            aria-label={lineKind === 'part' ? 'Unit cost' : 'Hourly rate'}
                            placeholder="$" value={lineCost}
                            onChange={(e) => setLineCost(e.target.value)} />
                          <Btn size="sm" icon={<Icon name="plus" size={16} />} onClick={addLine}
                            disabled={busy || !lineDesc.trim()}>
                            Add
                          </Btn>
                          <PartOptions id="wo-drawer-parts" parts={catalog} />
                        </div>
                      )}
                      <div className="wov-total">
                        <span>Total</span>
                        <strong className="ck-num">{fmtMoney(wo.total)}</strong>
                      </div>
                    </section>

                    <WoPhotos woId={wo.id} />

                    {timeline.length > 0 && (
                      <section className="ud-sec wov-sec">
                        <h3>Activity <span className="wov-sec-count">{timeline.length}</span></h3>
                        <ol className="wov-timeline">
                          {timeline.map((ev, i) => {
                            const clock = serverClock(ev.when)
                            return (
                              <li key={`${ev.label}-${i}`} className={'wov-tl-row' + (ev.origin ? ' is-origin' : '')}>
                                <span className="wov-tl-dot" aria-hidden="true" />
                                <span className="wov-tl-when ck-num">
                                  {fmtServerDate(ev.when)}{clock ? ` · ${clock}` : ''}
                                </span>
                                <span className="wov-tl-text">
                                  {ev.label}
                                  {ev.sub && <span className="wov-tl-sub ck-code">{ev.sub}</span>}
                                </span>
                              </li>
                            )
                          })}
                        </ol>
                      </section>
                    )}

                    <section className="ud-sec wov-sec" key={`n-${wo.id}`}>
                      <h3>Notes</h3>
                      {editable ? (
                        <textarea className="fx-textarea wov-textarea" rows={3}
                          aria-label="Notes"
                          defaultValue={wo.notes}
                          placeholder="Internal notes, vendor, PO…"
                          onBlur={(e) => {
                            if (e.target.value !== wo.notes) saveField({ notes: e.target.value })
                          }} />
                      ) : (
                        <p className="wov-complaint">{wo.notes || '—'}</p>
                      )}
                    </section>

                    {canInvoice && (
                      <section className="ud-sec wov-sec">
                        <h3>Send to customer</h3>
                        <div className="wov-send">
                          <div className="wov-send-ch">
                            <label className="wov-check">
                              <input type="checkbox" checked={ch.email}
                                onChange={(e) => setChannels({ id: wo.id, v: { ...ch, email: e.target.checked } })} />
                              Email
                            </label>
                            <label className="wov-check">
                              <input type="checkbox" checked={ch.sms}
                                onChange={(e) => setChannels({ id: wo.id, v: { ...ch, sms: e.target.checked } })} />
                              SMS
                            </label>
                          </div>
                          {ch.email && (
                            <label className="fx-field wov-field">
                              <span className="fx-field-label">Recipient email</span>
                              <input className="fx-input" type="email" value={toEmail}
                                placeholder="customer@example.com"
                                onChange={(e) => setEmailEdit({ id: wo.id, v: e.target.value })} />
                            </label>
                          )}
                          {ch.sms && (
                            <label className="fx-field wov-field">
                              <span className="fx-field-label">Recipient phone</span>
                              <input className="fx-input" type="tel" value={toPhone}
                                placeholder="+1 901 555 0142"
                                onChange={(e) => setPhoneEdit({ id: wo.id, v: e.target.value })} />
                            </label>
                          )}
                          <div className="wov-send-actions">
                            <Btn kind="ink" size="sm" disabled={!canSend || sending}
                              loading={sending} onClick={() => setConfirm('send')}>
                              Send…
                            </Btn>
                          </div>
                          <p className="fx-note wov-note">
                            Email sends the full document; SMS sends a short summary.
                            Live or dry run status shows after sending.
                          </p>
                        </div>
                      </section>
                    )}

                    {editable && (
                      <section className="wov-danger" aria-label="Delete this work order">
                        <Btn kind="danger" onClick={() => setConfirm('delete')}>
                          Delete work order
                        </Btn>
                      </section>
                    )}
                  </>
                )}
              </div>

              {wo && (
                <>
                  <ConfirmDialog
                    open={confirm === 'send'}
                    title={`Send WO #${n} to the customer?`}
                    body="This sends a real message from your organization."
                    details={[
                      ...(ch.email ? [{ label: 'Email', after: toEmail.trim() }] : []),
                      ...(ch.sms ? [{ label: 'SMS', after: toPhone.trim() }] : []),
                    ]}
                    confirmLabel="Send"
                    onConfirm={async () => { await sendDoc(); setConfirm(null) }}
                    onCancel={() => setConfirm(null)}
                  />
                  <ConfirmDialog
                    open={confirm === 'delete'}
                    tone="danger"
                    title={`Delete WO #${n}?`}
                    body="This removes the work order and everything on it. It can’t be undone."
                    confirmLabel={`Delete WO #${n}`}
                    cancelLabel="Keep it"
                    onConfirm={deleteWo}
                    onCancel={() => setConfirm(null)}
                  />
                  <ConfirmDialog
                    open={confirm === 'remove-invoice'}
                    tone="danger"
                    title="Remove the attached invoice?"
                    body="The file is deleted from this work order. You can upload it again."
                    confirmLabel="Remove"
                    cancelLabel="Keep it"
                    onConfirm={async () => { await removeInvoiceFile(); setConfirm(null) }}
                    onCancel={() => setConfirm(null)}
                  />
                </>
              )}
            </ModalHostContext.Provider>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      {showDoc && wo && org && (
        <WorkOrderInvoice wo={wo} org={org} unit={unitInfo} onClose={() => setShowDoc(false)} />
      )}
    </>
  )
}
