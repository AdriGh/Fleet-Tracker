// Evidencia fotográfica del drawer (sin cambios de comportamiento): Before
// = como se encontró, After = trabajo terminado; con fotos de los dos lados
// aparece el comparador. Restyle fusión: pozos de radio 12 (workorders.css).
import { useState } from 'react'
import type { EvidencePhoto } from '../../api'
import EvidenceGallery, {
  useEvidenceList, useEvidencePhotoUrl,
} from '../../components/EvidenceGallery'

export function WoPhotos({ woId }: { woId: number }) {
  const listQ = useEvidenceList('wo', woId)
  const photos = listQ.data ?? []
  const before = photos.filter((p) => p.phase === 'before')
  const after = photos.filter((p) => p.phase === 'after')
  return (
    <section className="ud-sec wov-sec">
      <h3>
        {/* Cámara: no está en el set de íconos compartido. */}
        <svg className="fx-ico" viewBox="0 0 24 24" width="16" height="16" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true">
          <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
          <circle cx="12" cy="13" r="3.2" />
        </svg>
        Photos
        <span className="wov-sec-count">{photos.length}</span>
      </h3>
      <div className="wo-photos">
        <div className="wo-photos-col">
          <span className="ck-label">Before · as found</span>
          <EvidenceGallery parent="wo" parentId={woId} phase="before"
            addLabel="Add before" />
        </div>
        <div className="wo-photos-col">
          <span className="ck-label">After · work done</span>
          <EvidenceGallery parent="wo" parentId={woId} phase="after"
            addLabel="Add after" />
        </div>
      </div>
      {before.length > 0 && after.length > 0 && (
        <BeforeAfter before={before[before.length - 1]}
          after={after[after.length - 1]} />
      )}
    </section>
  )
}

// Comparador antes/después (portado del prototipo del board): dos imágenes
// superpuestas, la de arriba recortada con clip-path; el divisor lo mueve
// un <input type="range"> invisible que cubre todo el área (accesible con
// teclado gratis). Usa la última foto de cada fase.
function BeforeAfter({ before, after }: {
  before: EvidencePhoto
  after: EvidencePhoto
}) {
  const [pos, setPos] = useState(50)
  const beforeQ = useEvidencePhotoUrl(before.id)
  const afterQ = useEvidencePhotoUrl(after.id)
  if (!beforeQ.data || !afterQ.data) return null
  return (
    <div className="ev-ba">
      <img src={afterQ.data} alt="After" />
      <div className="ev-ba-clip"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <img src={beforeQ.data} alt="Before" />
      </div>
      <span className="ev-ba-tag is-before">BEFORE</span>
      <span className="ev-ba-tag is-after">AFTER</span>
      <div className="ev-ba-bar" style={{ left: `${pos}%` }}
        aria-hidden="true">
        <span className="ev-ba-knob">⇔</span>
      </div>
      <input type="range" min={2} max={98} value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare before and after" />
    </div>
  )
}
