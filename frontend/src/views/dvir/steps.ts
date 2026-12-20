// Lo que se lee de cada paso de un DVIR, para el cajón y la hoja impresa (y,
// con `okOverBadTires`, también para la revisión de New DVIR).
import type { EvidencePhoto } from '../../api'
import type { DvirDetail, DvirStep } from '../../dvirApi'
import type { TireMap } from '../../unitGeometry'
import { fmtMiles } from './format'

export const live = (photos: EvidencePhoto[]) => photos.filter((p) => !p.redacted)
export const tombs = (photos: EvidencePhoto[]) => photos.filter((p) => p.redacted)

/** Una foto de un defecto que es parte del DVIR firmado: la pasó el envío y
 * lleva candado. Las que se suman después al defecto ("Add photo" en Defects
 * o en la OT) no llevan candado y no son del registro firmado. Un server sin
 * el campo `locked` las toma como del DVIR, como hasta ahora. */
export const signedPhoto = (p: EvidencePhoto) => p.locked !== false
export const addedLater = (photos: EvidencePhoto[]) => photos.filter((p) => !signedPhoto(p))

/** Las fotos de un paso: las suyas y las que pasaron a su defecto al enviar.
 * Las sumadas al defecto después de firmar no entran (el cajón las muestra
 * aparte y la hoja impresa no las lleva). */
export function stepPhotos(dv: DvirDetail, s: DvirStep): EvidencePhoto[] {
  const moved = dv.defects.filter((d) => d.walkaround_step_id === s.id)
    .flatMap((d) => d.photos.filter(signedPhoto))
  const seen = new Set<number>()
  return [...s.photos, ...moved].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
}

/** Cuántas posiciones nombra `okOverBadTires`; el resto va en "+N more". */
const BAD_TIRES_NAMED = 4

/**
 * Un paso de la categoría Tires que no es el mapa de llantas, marcado OK en
 * una inspección cuyo mapa tiene llantas en Bad: no se lee como un OK limpio.
 * Devuelve lo que se muestra en lugar de "OK" ("Bad tires: 2LO, 2LI · marked
 * OK": las posiciones de `bad`, que llegan en el orden del recorrido, y lo
 * que respondió el chofer), o '' si el paso se lee como siempre. Es solo cómo
 * se lee: no cambia lo guardado ni suma defectos (sigue habiendo uno por
 * llanta en Bad).
 */
export function okOverBadTires(
  step: { type: string; category?: string }, verdict: string | null, bad: string[],
): string {
  if (step.type === 'tires' || step.category !== 'Tires') return ''
  if (verdict !== 'ok' || !bad.length) return ''
  const named = bad.slice(0, BAD_TIRES_NAMED).join(', ')
  const more = bad.length > BAD_TIRES_NAMED ? ` +${bad.length - BAD_TIRES_NAMED} more` : ''
  return `Bad tires: ${named}${more} · marked OK`
}

/** Lo que se ve de un paso en una línea: "OK", "Defect", la lectura o la firma. */
export function stepOutcome(
  dv: DvirDetail, s: DvirStep,
): { mark: 'ok' | 'defect' | 'none'; text: string } {
  if (s.type === 'tires') {
    const t = s.tires ?? []
    const bad = t.filter((x) => x.rating === 'bad').length
    const fair = t.filter((x) => x.rating === 'fair').length
    const text = t.length === 0 ? 'Not rated'
      : [`${t.length} rated`, bad ? `${bad} bad` : '', fair ? `${fair} fair` : ''].filter(Boolean).join(' · ')
    return { mark: bad ? 'defect' : t.length ? 'ok' : 'none', text }
  }
  if (s.type === 'read') {
    const n = Number(s.value)
    return s.value && Number.isFinite(n)
      ? { mark: 'ok', text: fmtMiles(n) } : { mark: 'none', text: 'Not entered' }
  }
  if (s.type === 'sign') {
    // Una firma quitada con "Redact" no es "Not signed" (como en la app).
    if (live(s.photos).length) return { mark: 'ok', text: 'Signed' }
    return { mark: 'none', text: tombs(s.photos).length ? 'Signature removed' : 'Not signed' }
  }
  if (s.verdict === 'defect') return { mark: 'defect', text: 'Defect' }
  // Un OK en llantas con llantas en Bad en el mapa va como defecto y las nombra.
  const overBad = okOverBadTires(s, s.verdict, badTiresOf(dv))
  if (overBad) return { mark: 'defect', text: overBad }
  if (s.verdict === 'ok') return { mark: 'ok', text: 'OK' }
  return { mark: 'none', text: 'Not marked' }
}

/** Las posiciones con la llanta en Bad, en el orden del recorrido (sin el
 * layout guardado, en el que se guardaron). */
function badTiresOf(dv: DvirDetail): string[] {
  const map = tireMapOf(dv)
  return (dv.layout?.walk ?? Object.keys(map)).filter((p) => map[p]?.rating === 'bad')
}

/** El mapa de llantas de la corrida, para el diagrama. */
export function tireMapOf(dv: DvirDetail): TireMap {
  const map: TireMap = {}
  for (const s of dv.steps) {
    for (const t of s.tires ?? []) map[t.pos] = { rating: t.rating, tread: t.tread }
  }
  return map
}
