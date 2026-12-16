// Galería de evidencia fotográfica (v2.14, elemento 01 del board): grid de
// thumbnails + subir varios + lightbox + borrar. Reutilizable: la misma
// galería vive en la fila de defecto (DefectsPage) y en el drawer de la WO
// (con `phase` para separar Before/After).
//
// Las imágenes bajan por fetch → blob → objectURL (patrón UnitPhoto: un
// <img src="/api/..."> pelado no pasa por el wrapper de fetch de api.ts) y
// el objectURL se cachea por sesión con react-query.
//
// Fase 2 de la fusión DVIR + walkaround: una foto que es parte de un DVIR
// firmado (`locked`) no se borra (sin ✕, con un candado); el admin la
// puede quitar con "Redact" desde el visor, con un motivo. Las quitadas
// quedan como lápida: "Photo removed by <admin> on <fecha>: <motivo>".
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  authStatus, deleteEvidencePhoto, errorStatus, fetchEvidencePhotoUrl,
  listEvidencePhotos, uploadEvidencePhotos,
  type EvidenceParent, type EvidencePhase, type EvidencePhoto,
} from '../api'
import { notifyErr, notifyOk } from '../toast'
import { usePerms } from '../perms'
import { fmtServerDate } from '../cockpit/time'
import { Btn, Icon } from './cockpit'
import { RedactPhotoDialog } from './RedactPhotoDialog'
import '../styles/dvir-f2.css'

// La lista trae también las lápidas (include_redacted); cada hook elige su
// parte con `select` sobre la misma caché. Una lápida no es una foto: no
// cuenta ni entra en el comparador Before/After.
const livePhotos = (all: EvidencePhoto[]) => all.filter((p) => !p.redacted)
const redactedPhotos = (all: EvidencePhoto[]) => all.filter((p) => p.redacted)
const listAll = (parent: EvidenceParent, parentId: number) =>
  listEvidencePhotos(parent, parentId, true)

// Hooks exportados para que otros consumidores (el comparador Before/After
// del WoDrawer) compartan exactamente la misma caché que la galería.
export function useEvidenceList(
  parent: EvidenceParent, parentId: number, enabled = true,
) {
  return useQuery({
    queryKey: ['evidence', parent, parentId],
    queryFn: () => listAll(parent, parentId),
    enabled,
    select: livePhotos,
  })
}

function useEvidenceTombstones(parent: EvidenceParent, parentId: number) {
  return useQuery({
    queryKey: ['evidence', parent, parentId],
    queryFn: () => listAll(parent, parentId),
    select: redactedPhotos,
  })
}

/** "Dec 15, 2026" en la hora de quien mira (redacted_at trae zona). */
function localDay(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
}

// Cámara tachada (no está en el set de íconos compartido): la lápida.
const NoPhotoIcon = (
  <svg className="fx-ico" viewBox="0 0 24 24" width="16" height="16" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
    <path d="M3 3l18 18" />
  </svg>
)

export function useEvidencePhotoUrl(photoId: number | null) {
  return useQuery({
    queryKey: ['evidence-photo', photoId],
    queryFn: () => fetchEvidencePhotoUrl(photoId!),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    enabled: photoId != null,
  })
}

function Thumb({ photo, onOpen, onDelete }: {
  photo: EvidencePhoto
  onOpen: () => void
  onDelete?: () => void
}) {
  const q = useEvidencePhotoUrl(photo.id)
  const label = photo.note || photo.filename
  return (
    <span className="ev-thumb-wrap">
      <button type="button" className="ev-thumb" onClick={onOpen}
        title={photo.locked ? `${label} · part of a signed DVIR` : label}
        aria-label={`Open photo: ${label}${photo.locked ? ' (part of a signed DVIR)' : ''}`}>
        {q.data ? (
          <img src={q.data} alt={label} />
        ) : (
          <span className="ev-thumb-ph" aria-hidden="true" />
        )}
        {photo.phase !== 'report' && (
          <span className={`ev-phase p-${photo.phase}`}>{photo.phase}</span>
        )}
        {photo.locked && (
          <span className="dvr-lock" aria-hidden="true">
            <Icon name="lock" size={16} />
          </span>
        )}
      </button>
      {/* Una foto de un DVIR firmado no se borra: solo "Redact" (admin). */}
      {onDelete && !photo.locked && (
        <button type="button" className="ev-del" title="Delete photo"
          aria-label="Delete photo"
          onClick={(e) => { e.stopPropagation(); onDelete() }}>
          ✕
        </button>
      )}
    </span>
  )
}

const LB_FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

// Lightbox por portal: el WoDrawer (vaul) transforma su contenido y un
// position:fixed adentro quedaría atrapado en el panel — en <body> cubre
// la pantalla de verdad. Click fuera de la barra o Esc cierran. El foco
// entra al visor (botón Close), Tab queda adentro y al cerrar vuelve a la
// miniatura. Una foto bloqueada lo dice en una barra del tema (AA sobre la
// superficie, no sobre la foto) y ahí el admin tiene "Redact".
function Lightbox({ photo, onClose, onRedact }: {
  photo: EvidencePhoto
  onClose: () => void
  onRedact?: () => void
}) {
  const q = useEvidencePhotoUrl(photo.id)
  const boxRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return }
      if (e.key !== 'Tab' || !boxRef.current) return
      const items = Array.from(boxRef.current.querySelectorAll<HTMLElement>(LB_FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !boxRef.current.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !boxRef.current.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    return () => { if (opener && opener.isConnected) opener.focus() }
  }, [])
  const label = photo.note || photo.filename
  return createPortal(
    <div className="ev-lightbox" role="dialog" aria-modal="true"
      aria-label={`Photo: ${label}`} onClick={onClose}>
      <div className="ev-lightbox-inner" ref={boxRef}>
        <div className="dvr-lb-photo">
          {q.data && <img src={q.data} alt={label} />}
          <button ref={closeRef} type="button" className="dvr-lb-close"
            aria-label="Close photo"
            onClick={(e) => { e.stopPropagation(); onClose() }}>
            <Icon name="x" size={20} />
          </button>
          <div className="ev-lightbox-cap">
            <strong>{photo.filename}</strong>
            {photo.phase !== 'report' && (
              <span className={`ev-phase p-${photo.phase}`}>{photo.phase}</span>
            )}
            <span className="ev-lightbox-date mono">
              {fmtServerDate(photo.uploaded_at)}
            </span>
            {photo.note && <span className="ev-lightbox-note">{photo.note}</span>}
          </div>
        </div>
        {photo.locked && (
          <div className="dvr-lb-bar" onClick={(e) => e.stopPropagation()}>
            <p>
              <Icon name="lock" size={16} />
              <span>
                Part of a signed DVIR: it can&rsquo;t be deleted.
                {onRedact ? '' : ' An admin can redact it.'}
              </span>
            </p>
            {onRedact && (
              <Btn kind="danger" size="sm" className="dvr-t44" onClick={onRedact}>
                Redact photo…
              </Btn>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default function EvidenceGallery({
  parent, parentId, phase, addLabel,
}: {
  parent: EvidenceParent
  parentId: number
  /** Si viene, la galería muestra y sube SOLO esa fase (Before/After). */
  phase?: EvidencePhase
  addLabel?: string
}) {
  const qc = useQueryClient()
  const { can } = usePerms()
  const canEdit = can('maint.edit')
  // "Redact" es solo del admin (settings.manage en el backend).
  const canRedact = can('settings.manage')
  const listQ = useEvidenceList(parent, parentId)
  const photos = (listQ.data ?? [])
    .filter((p) => !phase || p.phase === phase)
  const tombQ = useEvidenceTombstones(parent, parentId)
  const tombs = (tombQ.data ?? [])
    .filter((p) => !phase || p.phase === phase)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const tombsRef = useRef<HTMLUListElement | null>(null)
  const addRef = useRef<HTMLButtonElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [lightbox, setLightbox] = useState<EvidencePhoto | null>(null)
  const [redacting, setRedacting] = useState<EvidencePhoto | null>(null)
  // El nombre del admin para anticipar el texto de la lápida.
  const meQ = useQuery({
    queryKey: ['auth-status'], queryFn: authStatus, staleTime: 5 * 60_000,
    enabled: redacting != null,
  })

  function refresh() {
    qc.invalidateQueries({ queryKey: ['evidence', parent, parentId] })
    // Los chips de la lista de defectos comparten este prefijo de caché.
    qc.invalidateQueries({ queryKey: ['evidence-counts'] })
  }

  async function onPick(list: FileList | null) {
    if (!list || list.length === 0) return
    setBusy(true)
    try {
      await uploadEvidencePhotos(parent, parentId, [...list],
        phase ?? 'report')
      refresh()
      notifyOk(list.length > 1
        ? `${list.length} photos added` : 'Photo added')
    } catch (e) {
      notifyErr("Couldn't upload photo", e)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function onDelete(p: EvidencePhoto) {
    if (!window.confirm('Delete this photo?')) return
    try {
      await deleteEvidencePhoto(p.id)
      if (lightbox?.id === p.id) setLightbox(null)
      refresh()
    } catch (e) {
      // 409: ya es parte de un DVIR firmado o se quitó con "Redact" (la
      // lista estaba vieja: se refresca); 403: es de un walkaround de otra
      // persona. El texto del backend va en el toast.
      notifyErr("Couldn't delete photo", e)
      if (errorStatus(e) === 409) refresh()
    }
  }

  function openRedact(p: EvidencePhoto) {
    // El visor se cierra antes: el foco vuelve a la miniatura y de ahí lo
    // toma el diálogo (y vuelve ahí, o a la lápida, al cerrar).
    setLightbox(null)
    setRedacting(p)
  }

  return (
    <div className="ev-gallery">
      {photos.map((p) => (
        <Thumb key={p.id} photo={p} onOpen={() => setLightbox(p)}
          onDelete={canEdit ? () => onDelete(p) : undefined} />
      ))}
      {canEdit && (
        <button type="button" className="ev-add" disabled={busy} ref={addRef}
          onClick={() => fileRef.current?.click()}
          title="JPG, PNG or WEBP · max 12 MB each">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
            width="16" height="16" aria-hidden="true">
            <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
            <circle cx="12" cy="13" r="3.2" />
          </svg>
          <span>{busy ? 'Uploading…' : (addLabel ?? 'Add photo')}</span>
        </button>
      )}
      {!canEdit && photos.length === 0 && (
        <span className="ev-empty">No photos</span>
      )}
      <input ref={fileRef} type="file" hidden multiple
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={(e) => onPick(e.target.files)} />
      {tombs.length > 0 && (
        <ul className="dvr-tombs" aria-label="Removed photos" tabIndex={-1}
          ref={tombsRef}>
          {tombs.map((t) => (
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
      )}
      {lightbox && (
        <Lightbox photo={lightbox} onClose={() => setLightbox(null)}
          onRedact={canRedact && lightbox.locked
            ? () => openRedact(lightbox) : undefined} />
      )}
      {redacting && (
        <RedactPhotoDialog photo={redacting}
          // El mismo nombre que va a mostrar la lápida (el backend usa el
          // nombre del usuario; sin nombre, "an admin").
          adminName={meQ.data?.user?.name || 'an admin'}
          onStale={refresh}
          fallbackFocus={() => tombsRef.current ?? addRef.current}
          onClose={() => setRedacting(null)}
          onDone={async () => {
            // Se cierra con la lista ya refrescada: la miniatura ya no está
            // y el foco cae en la lápida nueva.
            await Promise.all([
              qc.invalidateQueries({ queryKey: ['evidence', parent, parentId] }),
              qc.invalidateQueries({ queryKey: ['evidence-counts'] }),
            ])
            setRedacting(null)
            notifyOk('Photo redacted', 'The file is gone. The record keeps who, when and why.')
          }} />
      )}
    </div>
  )
}
