// Detalle de un DVIR (fase 3 de la fusión DVIR + walkaround, 4.3): cajón
// ancho que lee GET /api/dvirs/{id}. Encabezado (quién firmó, cuándo, cuánto
// tardó, odómetro, quién lo cargó), los pasos con sus fotos (también las de
// los pasos OK y la firma, que antes no se veían en ningún lado), las llantas
// de esa corrida sobre el diagrama, los defectos con su estado y su historia
// ("Close…" y "Reopen…" con maint.edit) y las lápidas de las fotos quitadas
// con "Redact". "Print" imprime la hoja de auditoría (DvirSheet, @media print).
//
// Se abre desde cualquier pantalla con useNav().openDvir(id): la lista DVIRs,
// el final de New DVIR, el perfil de la unidad y Defects. Mismo patrón que el
// cajón de la OT: los diálogos (cerrar, reabrir, ver una foto, "Redact") se
// montan DENTRO del cajón con el ModalHost, y mientras hay uno abierto el
// cajón no se cierra con Esc ni con un clic afuera.
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Drawer } from 'vaul'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  authStatus, errorStatus, listDefects, listOpenDefects, type Defect, type EvidencePhoto,
} from '../../api'
import { getDvir, type DvirDefect, type DvirDetail, type DvirStep } from '../../dvirApi'
import {
  displayDetail, eventWhen, normUnit, resolutionLabel,
} from '../../appDefects'
import { normKey } from '../../defectGroups'
import { useNav } from '../../cockpit/nav'
import { ModalHostContext, type ModalHost } from '../../cockpit/modalHost'
import { usePerms } from '../../perms'
import { notifyOk } from '../../toast'
import { Btn, Icon, PanelState, Pill } from '../../components/cockpit'
import Modal from '../../components/Modal'
import UnitDiagram from '../../components/UnitDiagram'
import { RedactPhotoDialog } from '../../components/RedactPhotoDialog'
import { useEvidencePhotoUrl } from '../../components/EvidenceGallery'
import { DefectChangeDialog } from '../../components/defects/DefectChangeDialog'
import { DefectHistory } from '../../components/defects/DefectHistory'
import { DefectWhat } from '../../components/defects/DefectWhat'
import {
  closeGroupChange, reopenChange, type DefectChange,
} from '../../components/defects/defectChange'
import { DvirSheet } from './DvirSheet'
import { addedLater, live, signedPhoto, stepOutcome, stepPhotos, tireMapOf, tombs } from './steps'
import {
  defectsState, fmtDuration, fmtWhen, kindLabel, plural, resultLabel, signerText,
} from './format'
import '../../styles/workorders.css'
import '../../styles/dvir-f2.css'
import '../../styles/dvir-f3.css'

const XIcon = <Icon name="x" size={18} />
// Impresora: no está en el set de íconos compartido (Icon.tsx).
const PrintIcon = (
  <svg className="fx-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M6 14h12v7H6z" />
  </svg>
)
// Cámara tachada: la lápida de una foto quitada con "Redact".
const NoPhotoIcon = (
  <svg className="fx-ico" viewBox="0 0 24 24" width="16" height="16" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
    <path d="M3 3l18 18" />
  </svg>
)

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** "Dec 15, 2026" en la hora de quien mira (redacted_at trae zona). */
function localDay(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

// ---- Grupos de la app para "Close…" y "Reopen…" ----------------------------
// Un defecto de la app es parte de un grupo (los re-reportes de lo mismo en
// la misma unidad, 2.4). Desde el detalle se cierra el grupo entero, igual que
// en Defects; se reabre el cierre entero. La clave es la del backend
// (app_defects.group_key): la llanta por posición; lo demás por el texto.
const TIRE_RX = /^Tires - ([A-Za-z0-9]{1,6}):/
const groupIdsOf = (r: Defect): number[] =>
  r.ids?.length ? r.ids : typeof r.id === 'number' ? [r.id] : []

function groupKeyOf(unit: string, detail: string): string {
  const raw = (detail ?? '').trim()
  const m = TIRE_RX.exec(raw)
  return `${normUnit(unit)}|${m ? `tire:${m[1].toUpperCase()}` : normKey(displayDetail(raw))}`
}

/** La fila del grupo con la forma de open-defects (lo que usa el diálogo). */
function groupRow(dv: DvirDetail, d: DvirDefect, members: Defect[], status: 'Open' | 'Resolved'): Defect {
  const ids = [...new Set([d.id, ...members.map((m) => m.id!).filter((x) => typeof x === 'number')])]
    .sort((a, b) => b - a)
  return {
    id: ids[0], ids, reports: ids.length, source: 'walkaround',
    opened_at: d.opened_at, resolution: d.resolution, resolved_at: d.resolved_at,
    date_label: '', block_date: dv.fleet_day ?? '', company: dv.company, driver: dv.driver,
    unit: dv.unit, unit_kind: dv.unit_kind, dvir_type: '', status, detail: d.detail,
    mechanic: '', mechanic_notes: '', dvir_id: dv.id, category: d.category, tire_pos: d.tire_pos,
  }
}

// ---- Fotos: miniatura, visor y lápidas -----------------------------------
function Thumb({ photo, label, onOpen, signature }: {
  photo: EvidencePhoto
  label: string
  onOpen: (el: HTMLButtonElement) => void
  signature?: boolean
}) {
  const q = useEvidencePhotoUrl(photo.id)
  // Si el archivo no se puede leer, se dice en la miniatura (no un cuadro vacío).
  const name = q.isError ? `${label} (image not available)` : label
  return (
    <button type="button" className={`dvd-thumb${signature ? ' is-sign' : ''}`}
      aria-label={name} title={name}
      onClick={(e) => onOpen(e.currentTarget)}>
      {q.data
        ? <img src={q.data} alt="" />
        : q.isError
          ? <span className="dvd-thumb-ph is-err" aria-hidden="true">No image</span>
          : <span className="dvd-thumb-ph" aria-hidden="true" />}
      {photo.locked && !signature && (
        <span className="dvr-lock" aria-hidden="true"><Icon name="lock" size={16} /></span>
      )}
    </button>
  )
}

function Tombstones({ photos }: { photos: EvidencePhoto[] }) {
  if (photos.length === 0) return null
  return (
    <ul className="dvr-tombs dvd-tombs" aria-label="Removed photos">
      {photos.map((t) => (
        <li key={t.id} className="dvr-tomb">
          {NoPhotoIcon}
          <span>
            Photo removed by <b>{t.redacted_by_name || 'an admin'}</b>
            {t.redacted_at ? ` on ${localDay(t.redacted_at)}` : ''}
            {t.redact_reason ? `: ${t.redact_reason}` : ''}
          </span>
        </li>
      ))}
    </ul>
  )
}

type Viewing = { photo: EvidencePhoto; title: string; sign: boolean; opener: HTMLElement | null }

/** Visor de una foto dentro del cajón (Modal con el ModalHost): foco en Close,
 * Tab atrapado y, al cerrar, el foco vuelve a la miniatura. */
function PhotoViewer({ viewing, canRedact, onRedact, onClose }: {
  viewing: Viewing
  canRedact: boolean
  onRedact: () => void
  onClose: () => void
}) {
  const { photo, title, sign } = viewing
  const q = useEvidencePhotoUrl(photo.id)
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const modal = rootRef.current?.closest<HTMLElement>('.modal') ?? null
    modal?.querySelector<HTMLElement>('[data-dvd-close]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !modal) return
      const items = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !modal.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !modal.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <Modal title={title} onClose={onClose} width={880} className="fx-modal dvd-viewer">
      <div className="dvd-viewer-body" ref={rootRef}>
        <div className={`dvd-viewer-photo${sign ? ' is-sign' : ''}`}>
          {q.data ? <img src={q.data} alt={title} />
            : q.isError ? <p className="dvd-muted">Couldn&rsquo;t load the photo.</p>
              : <span className="dvd-thumb-ph" aria-hidden="true" />}
        </div>
        <p className="dvd-viewer-cap">
          <span>{photo.filename}</span>
          <span>{localDay(photo.uploaded_at) || ''}</span>
        </p>
        {photo.locked && (
          <p className="dvd-viewer-lock">
            <Icon name="lock" size={16} />
            <span>
              Part of a signed DVIR: it can&rsquo;t be deleted.
              {canRedact ? '' : ' An admin can redact it.'}
            </span>
          </p>
        )}
        <div className="dvd-viewer-actions">
          {canRedact && photo.locked && (
            <Btn kind="danger" onClick={onRedact}>Redact photo…</Btn>
          )}
          <Btn data-dvd-close="" onClick={onClose}>Close</Btn>
        </div>
      </div>
    </Modal>
  )
}

// ---- Cajón ---------------------------------------------------------------
export function DvirDrawer({ id, onClose }: {
  id: number | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { can } = usePerms()
  const canEdit = can('maint.edit')
  const canRedact = can('settings.manage')
  const { openUnit } = useNav()
  const open = id != null
  // El último DVIR abierto sigue a la vista mientras el cajón se cierra.
  const [shownId, setShownId] = useState<number | null>(id)
  if (id != null && id !== shownId) setShownId(id)

  const q = useQuery({
    queryKey: ['dvir', shownId],
    queryFn: () => getDvir(shownId!),
    enabled: shownId != null,
    retry: (n, e) => errorStatus(e) !== 404 && n < 1,
  })
  const dv = q.data && q.data.id === shownId ? q.data : null
  const notFound = q.isError && errorStatus(q.error) === 404

  // Host de Modals (cockpit/modalHost.ts): los diálogos viven en el cajón.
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

  // Foco: al abrir va al título; al cerrar vuelve a quien abrió el cajón.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!open) return
    const a = document.activeElement
    openerRef.current = a instanceof HTMLElement && a !== document.body ? a : null
  }, [open])

  const [viewing, setViewing] = useState<Viewing | null>(null)
  const [redacting, setRedacting] = useState<EvidencePhoto | null>(null)
  const [change, setChange] = useState<DefectChange | null>(null)
  const [preparing, setPreparing] = useState<number | null>(null)
  const [history, setHistory] = useState<Record<number, boolean>>({})
  const defectsHeadRef = useRef<HTMLHeadingElement>(null)
  const uid = useId().replace(/:/g, '')
  const meQ = useQuery({
    queryKey: ['auth-status'], queryFn: authStatus, staleTime: 5 * 60_000,
    enabled: redacting != null,
  })

  // Al cambiar de DVIR (o al cerrar) se olvidan el visor y la historia abierta.
  const [lastShown, setLastShown] = useState(shownId)
  if (lastShown !== shownId) {
    setLastShown(shownId)
    setViewing(null)
    setHistory({})
  }

  const view = (photo: EvidencePhoto, title: string, opener: HTMLElement | null, sign = false) =>
    setViewing({ photo, title, sign, opener })
  const closeViewer = () => {
    const opener = viewing?.opener
    setViewing(null)
    requestAnimationFrame(() => { if (opener?.isConnected) opener.focus() })
  }

  /** "Close…" y "Reopen…": el grupo entero, como en Defects. Cerrar toma
   * el grupo de open-defects que contiene este defecto (los ids los arma el
   * backend, con todas las grafías de la unidad). Reabrir toma el cierre
   * entero: los reportes resueltos de la unidad con la misma clave y la
   * misma hora de cierre. Sin la lista, el defecto solo y el diálogo lo dice. */
  async function startChange(d: DvirDefect, mode: 'close' | 'reopen') {
    if (!dv || preparing != null) return
    setPreparing(d.id)
    const key = groupKeyOf(dv.unit, d.detail)
    let members: Defect[] = []
    let partial = false
    try {
      if (mode === 'close') {
        const rows = await qc.fetchQuery({
          queryKey: ['open-defects'], queryFn: listOpenDefects, staleTime: 10_000,
        })
        const group = rows.find((r) => r.source === 'walkaround' && groupIdsOf(r).includes(d.id))
        members = group ? groupIdsOf(group).map((id) => ({ ...group, id })) : []
        // No está en la lista (otra pestaña lo cerró recién): el defecto solo.
        partial = !group
      } else {
        const rows = await qc.fetchQuery({
          queryKey: ['db-defects', 'app-resolved', dv.unit],
          queryFn: () => listDefects({ status: 'resolved', unit: dv.unit }),
          staleTime: 10_000,
        })
        members = rows.filter((r) => r.source === 'walkaround' && typeof r.id === 'number'
          && groupKeyOf(r.unit, r.detail) === key
          && (r.resolved_at ?? '') === (d.resolved_at ?? ''))
      }
    } catch {
      // Sin la lista, el defecto solo: el backend igual cierra o reabre ese.
      members = []
      partial = true
    } finally {
      setPreparing(null)
    }
    const row = groupRow(dv, d, members, mode === 'close' ? 'Open' : 'Resolved')
    const change = mode === 'close' ? closeGroupChange(dv.unit, row) : reopenChange(row, dv.unit)
    setChange(partial ? { ...change, partial } : change)
  }

  const state: 'loading' | 'error' | 'ready' = dv ? 'ready' : q.isError ? 'error' : 'loading'
  const unitName = dv ? `${kindLabel(dv.unit_kind)} ${dv.unit}` : ''
  const duration = dv ? fmtDuration(dv.started_at, dv.signed_at) : ''
  const description = dv
    ? [
      signerText(dv),
      fmtWhen(dv.signed_at),
      duration,
      dv.odometer != null ? `Odometer ${dv.odometer.toLocaleString('en-US')}` : '',
      dv.source === 'app' ? 'App' : dv.source,
    ].filter(Boolean).join(' · ')
    : notFound ? 'It may have been removed, or the link is old.'
      : q.isError ? 'Check the connection and try again.' : 'Loading the DVIR…'
  const title = dv ? `DVIR #${dv.id}` : notFound ? 'DVIR not found' : q.isError ? 'Couldn’t load the DVIR' : 'DVIR'
  const tireMap = dv ? tireMapOf(dv) : {}
  const hasTires = !!dv?.layout && dv.steps.some((s) => s.type === 'tires')
  const notGood = dv
    ? dv.steps.flatMap((s) => s.tires ?? []).filter((t) => t.rating !== 'good')
    : []
  const defectOfStep = (s: DvirStep) => dv?.defects.filter((d) => d.walkaround_step_id === s.id) ?? []
  const goToDefect = (defectId: number) => {
    const el = document.getElementById(`${uid}-def-${defectId}`)
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
    el?.focus({ preventScroll: true })
  }

  return (
    <>
      <Drawer.Root direction="right" open={open} dismissible handleOnly
        onOpenChange={(o) => { if (!o) onClose() }}>
        <Drawer.Portal>
          <Drawer.Overlay className="ud-overlay wov-overlay" />
          <Drawer.Content
            ref={setHostEl}
            className="ud-content wo-drawer ck-modal-host wov-drawer dvd-drawer"
            onOpenAutoFocus={(e) => { e.preventDefault(); titleRef.current?.focus() }}
            onCloseAutoFocus={(e) => {
              e.preventDefault()
              // Si quien lo abrió ya no está (New DVIR terminó, o se abrió el
              // perfil de la unidad), el foco va al título de la pantalla.
              const el = openerRef.current
              if (el && el.isConnected) el.focus()
              else {
                const main = document.getElementById('main')
                const head = main?.querySelector<HTMLElement>('h1[tabindex]')
                ;(head ?? main)?.focus({ preventScroll: true })
              }
            }}
            onEscapeKeyDown={(e) => { if (blocking) e.preventDefault() }}
            onPointerDownOutside={(e) => { if (blocking) e.preventDefault() }}
          >
            <ModalHostContext.Provider value={modalHost}>
              <Drawer.Handle className="wo-drawer-handle" />
              <header className="ud-head wov-dhead dvd-head">
                <div className="wov-dhead-bar">
                  <Drawer.Title ref={titleRef} tabIndex={-1}
                    className={'wov-dhead-title' + (state === 'ready' ? '' : ' is-msg')}>
                    {dv ? (
                      <>
                        <span className="wov-dhead-k">DVIR</span>
                        <span className="wov-dhead-n">#{dv.id}</span>
                        <span className="dvd-head-unit">{unitName}</span>
                      </>
                    ) : title}
                  </Drawer.Title>
                  <span className="wov-dhead-tools">
                    {dv && (
                      <button type="button" className="ck-iconbtn wov-iconbtn dvd-iconbtn"
                        aria-label={`Print DVIR #${dv.id}`} title="Print"
                        onClick={() => window.print()}>
                        {PrintIcon}
                      </button>
                    )}
                    <button type="button" className="ck-iconbtn wov-iconbtn dvd-iconbtn"
                      aria-label="Close" onClick={() => onClose()}>
                      {XIcon}
                    </button>
                  </span>
                </div>
                <Drawer.Description className="wov-dhead-desc dvd-desc">
                  {description}
                </Drawer.Description>
                {dv && (
                  <div className="dvd-head-tags">
                    <Pill tone={dv.result === 'safe' || dv.defects_count === 0 ? 'ok' : 'neutral'}>
                      Result: {resultLabel(dv)}
                    </Pill>
                    {defectsState(dv) && (
                      <Pill tone={dv.open_defects > 0 ? 'warn' : 'outline'}>{defectsState(dv)}</Pill>
                    )}
                    <button type="button" className="ck-link dvd-unit-link"
                      onClick={() => { const u = dv.unit; onClose(); openUnit(u) }}>
                      {unitName} profile
                    </button>
                  </div>
                )}
              </header>

              <div className="dvd-body">
                {state === 'loading' && (
                  <PanelState status="loading" what="the DVIR" rows={8} />
                )}
                {state === 'error' && (
                  notFound ? (
                    <div className="fx-empty dvx-empty">
                      <p className="fx-empty-title">This DVIR doesn&rsquo;t exist</p>
                      <p className="fx-empty-body">It may have been removed. The list of DVIRs has the current ones.</p>
                    </div>
                  ) : (
                    <PanelState status="error" what="the DVIR" error={q.error}
                      onRetry={() => void q.refetch()} />
                  )
                )}
                {dv && (
                  <>
                    {(dv.withdrawn || dv.merged_into != null) && (
                      <p className="fx-note dvd-flag" role="note">
                        {dv.merged_into != null
                          ? <>Merged into DVIR #{dv.merged_into}.</>
                          : 'Withdrawn: it doesn’t count as a DVIR.'}
                      </p>
                    )}

                    {/* ---- Pasos ---- */}
                    <section className="dvd-sec" aria-labelledby={`${uid}-steps`}>
                      <h3 className="dvd-h" id={`${uid}-steps`}>
                        Steps <span className="dvd-h-sub">{dv.workflow_name}</span>
                      </h3>
                      {dv.steps.length === 0 ? (
                        <p className="dvd-muted">This DVIR has no steps.</p>
                      ) : (
                        <ol className="dvd-steps">
                          {dv.steps.map((s) => {
                            const out = stepOutcome(s)
                            const photos = stepPhotos(dv, s)
                            const shown = live(photos)
                            const linked = defectOfStep(s)
                            const isSign = s.type === 'sign'
                            return (
                              <li key={s.id} className={`dvd-step is-${out.mark}`}>
                                <span className="dvd-mark" aria-hidden="true">
                                  {out.mark === 'ok' ? '✓' : out.mark === 'defect' ? '✗' : '–'}
                                </span>
                                <div className="dvd-step-main">
                                  <p className="dvd-step-label">
                                    {s.label}
                                    <span className="sr-only">: {out.text}</span>
                                  </p>
                                  {s.note && s.type !== 'tires' && (
                                    <p className="dvd-step-note">&ldquo;{s.note}&rdquo;</p>
                                  )}
                                  {shown.length > 0 && (
                                    <div className={`dvd-thumbs${isSign ? ' is-sign' : ''}`}>
                                      {shown.map((p, k) => (
                                        <Thumb key={p.id} photo={p} signature={isSign}
                                          label={isSign ? `Open the signature of ${dv.driver}`
                                            : `Open photo ${k + 1} of ${shown.length}: ${s.label}`}
                                          onOpen={(el) => view(p, isSign ? `Signature of ${dv.driver}` : s.label, el, isSign)} />
                                      ))}
                                    </div>
                                  )}
                                  <Tombstones photos={tombs(photos)} />
                                </div>
                                <div className="dvd-step-side">
                                  <span className={`dvd-outcome is-${out.mark}`} aria-hidden="true">{out.text}</span>
                                  {shown.length > 0 && !isSign && (
                                    <span className="dvd-step-meta">{plural(shown.length, 'photo')}</span>
                                  )}
                                  {linked.map((d) => (
                                    <button key={d.id} type="button" className="ck-link dvd-deflink"
                                      onClick={() => goToDefect(d.id)}>
                                      Defect #{d.id} · {d.status === 'open' ? 'Open' : resolutionLabel(d.resolution)}
                                    </button>
                                  ))}
                                </div>
                              </li>
                            )
                          })}
                        </ol>
                      )}
                    </section>

                    {/* ---- Llantas ---- */}
                    {hasTires && dv.layout && (
                      <section className="dvd-sec" aria-labelledby={`${uid}-tires`}>
                        <h3 className="dvd-h" id={`${uid}-tires`}>
                          Tires <span className="dvd-h-sub">{dv.layout.label}</span>
                        </h3>
                        <div className="dvd-tires">
                          <UnitDiagram layout={dv.layout} tires={tireMap} className="dvd-diagram" />
                          <div className="dvd-tire-list">
                            {Object.keys(tireMap).length === 0 ? (
                              <p className="dvd-muted">No tire was rated.</p>
                            ) : notGood.length === 0 ? (
                              <p className="dvd-muted">All {Object.keys(tireMap).length} tires rated Good.</p>
                            ) : (
                              <table className="ck-table dvd-tire-table">
                                <caption className="sr-only">Tires not rated Good</caption>
                                <thead>
                                  <tr><th scope="col">Tire</th><th scope="col">Condition</th><th scope="col">Tread</th></tr>
                                </thead>
                                <tbody>
                                  {notGood.map((t) => (
                                    <tr key={t.pos}>
                                      <td className="ck-num">{t.pos}</td>
                                      <td>
                                        {t.rating === 'bad' ? 'Bad' : 'Fair'}
                                        {t.note ? <span className="dvd-tire-note"> · {t.note}</span> : null}
                                      </td>
                                      <td className="ck-num">{t.tread != null ? `${t.tread}/32"` : '—'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </div>
                      </section>
                    )}

                    {/* ---- Defectos ---- */}
                    <section className="dvd-sec" aria-labelledby={`${uid}-defects`}>
                      <h3 className="dvd-h" id={`${uid}-defects`} ref={defectsHeadRef} tabIndex={-1}>
                        Defects <span className="dvd-h-sub">{dv.defects.length || 'none'}</span>
                      </h3>
                      {dv.defects.length === 0 ? (
                        <p className="dvd-muted">No defects: the driver marked everything OK.</p>
                      ) : (
                        <ul className="dvd-defects">
                          {dv.defects.map((d) => {
                            const isOpen = d.status === 'open'
                            // Las del DVIR firmado y, aparte, las sumadas después.
                            const photos = d.photos.filter(signedPhoto)
                            const shown = live(photos)
                            const later = addedLater(d.photos)
                            const laterShown = live(later)
                            const histId = `${uid}-hist-${d.id}`
                            return (
                              <li key={d.id} id={`${uid}-def-${d.id}`} tabIndex={-1}
                                className="dvd-defect">
                                <div className="dvd-defect-top">
                                  <span className="dvd-defect-no">#{d.id}</span>
                                  <p className="dvd-defect-what" id={`${uid}-what-${d.id}`}>
                                    <DefectWhat detail={d.detail} />
                                  </p>
                                </div>
                                <div className="dvd-defect-meta">
                                  {isOpen
                                    ? <Pill tone="warn" size="sm">Open</Pill>
                                    : <Pill tone={d.resolution === 'repaired' ? 'ok' : 'outline'} size="sm">
                                      {resolutionLabel(d.resolution)}
                                    </Pill>}
                                  {!isOpen && d.resolved_at && (
                                    <span className="dvd-when">Closed {eventWhen(d.resolved_at)}</span>
                                  )}
                                </div>
                                {shown.length > 0 && (
                                  <div className="dvd-thumbs">
                                    {shown.map((p, k) => (
                                      <Thumb key={p.id} photo={p}
                                        label={`Open photo ${k + 1} of ${shown.length} of defect #${d.id}`}
                                        onOpen={(el) => view(p, `Defect #${d.id}`, el)} />
                                    ))}
                                  </div>
                                )}
                                <Tombstones photos={tombs(photos)} />
                                {later.length > 0 && (
                                  <div className="dvd-later">
                                    <p className="dvd-later-h" id={`${uid}-later-${d.id}`}>
                                      Added after signing
                                      <span className="dvd-later-sub"> · not part of the signed DVIR</span>
                                    </p>
                                    {laterShown.length > 0 && (
                                      <div className="dvd-thumbs">
                                        {laterShown.map((p, k) => (
                                          <Thumb key={p.id} photo={p}
                                            label={`Open photo ${k + 1} of ${laterShown.length} added after signing to defect #${d.id}`}
                                            onOpen={(el) => view(p, `Defect #${d.id} · added after signing`, el)} />
                                        ))}
                                      </div>
                                    )}
                                    <Tombstones photos={tombs(later)} />
                                  </div>
                                )}
                                <div className="dvd-defect-actions">
                                  <Btn kind="quiet" aria-expanded={!!history[d.id]} aria-controls={histId}
                                    aria-describedby={`${uid}-what-${d.id}`}
                                    onClick={() => setHistory((h) => ({ ...h, [d.id]: !h[d.id] }))}>
                                    History
                                  </Btn>
                                  {canEdit && (
                                    <Btn aria-haspopup="dialog" aria-describedby={`${uid}-what-${d.id}`}
                                      loading={preparing === d.id}
                                      onClick={() => void startChange(d, isOpen ? 'close' : 'reopen')}>
                                      {isOpen ? 'Close…' : 'Reopen…'}
                                    </Btn>
                                  )}
                                </div>
                                {history[d.id] && (
                                  <DefectHistory ids={[d.id]} id={histId} />
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </section>
                  </>
                )}
              </div>

              {viewing && (
                <PhotoViewer viewing={viewing} canRedact={canRedact}
                  onClose={closeViewer}
                  onRedact={() => {
                    const p = viewing.photo
                    setViewing(null)
                    setRedacting(p)
                  }} />
              )}
              {redacting && (
                <RedactPhotoDialog photo={redacting}
                  adminName={meQ.data?.user?.name || 'an admin'}
                  onStale={() => void qc.invalidateQueries({ queryKey: ['dvir', shownId] })}
                  fallbackFocus={() => titleRef.current}
                  onClose={() => setRedacting(null)}
                  onDone={async () => {
                    await Promise.all([
                      qc.invalidateQueries({ queryKey: ['dvir', shownId] }),
                      qc.invalidateQueries({ queryKey: ['evidence'] }),
                      qc.invalidateQueries({ queryKey: ['evidence-counts'] }),
                    ])
                    setRedacting(null)
                    notifyOk('Photo redacted', 'The file is gone. The record keeps who, when and why.')
                  }} />
              )}
              {change && (
                <DefectChangeDialog change={change}
                  fallbackFocus={() => defectsHeadRef.current}
                  onClose={() => setChange(null)} />
              )}
            </ModalHostContext.Provider>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      {open && dv && <DvirSheet dvir={dv} />}
    </>
  )
}
