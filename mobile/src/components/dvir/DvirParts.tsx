// Piezas de los DVIR que comparten My unit, My DVIRs y su detalle (fase 4
// de la fusión DVIR): cómo se nombra la unidad, el chip del resultado, el de
// cada defecto y la celda "Last DVIR".
//
// Lo reportado ya está en el taller: "2 defects" no va en rojo (como los
// problemas reportados de My unit); un defecto abierto espera al taller
// (ámbar, con el reloj) y uno cerrado va en verde.
import { router } from 'expo-router'
import { View } from 'react-native'

import {
  Cell, ListRow, SectionHeader, Txt, type IconName, type Status,
} from '@/components/ui'
import type { DvirDefect, DvirPhoto, DvirSummary } from '@/lib/api'
import { makeStyles, sizes, sp } from '@/lib/theme'
import { signedWhen } from '@/lib/when'

const NB = '\u00a0'

export type Chip = { status: Status; label: string; icon?: IconName }

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** "Truck 305" o "Trailer 4127", como los chips de My unit. */
export function unitLabel(unit: string, kind: string): string {
  return `${kind === 'trailer' ? 'Trailer' : 'Truck'}${NB}${unit}`
}

/** "No defects" o "2 defects". */
export function resultChip(d: Pick<DvirSummary, 'result' | 'defects_count'>): Chip {
  if (d.result !== 'defects') return { status: 'ok', label: 'No defects' }
  return {
    status: 'neutral', icon: 'defects',
    label: d.defects_count > 0 ? plural(d.defects_count, 'defect') : 'Defects',
  }
}

/** Qué pasó con los defectos: "1 open" o "closed" (ninguno abierto). */
export function openText(d: Pick<DvirSummary, 'result' | 'status' | 'open_defects'>): string {
  if (d.result !== 'defects') return ''
  return d.status !== 'resolved' && d.open_defects > 0 ? `${d.open_defects} open` : 'closed'
}

const RESOLUTION: Record<string, string> = {
  repaired: 'Repaired', not_needed: 'No repair needed', duplicate: 'Duplicate',
}

/** El estado de un defecto, con las palabras de la web. */
export function defectChip(d: Pick<DvirDefect, 'status' | 'resolution'>): Chip {
  if (d.status === 'open') return { status: 'warn', label: 'Open', icon: 'clock' }
  return { status: 'ok', label: RESOLUTION[d.resolution] ?? 'Closed' }
}

/** "2 photos", "1 photo · 1 removed" (quitada con Redact) o ''. */
/** Una foto de un defecto que es parte del DVIR firmado: las que el taller
 * suma después de firmar no llevan candado (`locked: false`) y no se cuentan
 * como del DVIR. Un server sin el campo las cuenta, como hasta ahora. */
export const signedPhoto = (p: DvirPhoto) => p.locked !== false

export function photosText(photos: DvirPhoto[] | undefined): string {
  const all = photos ?? []
  const removed = all.filter((p) => p.redacted).length
  const kept = all.length - removed
  return [kept ? plural(kept, 'photo') : '', removed ? `${removed} removed` : '']
    .filter(Boolean).join(' · ')
}

/** El detalle de un DVIR (la misma ruta para el chofer y el personal). */
export function openDvir(id: number) {
  router.push({ pathname: '/dvirs/[id]', params: { id: String(id) } })
}

const useStyles = makeStyles(() => ({
  line: { minHeight: sizes.row, justifyContent: 'center', paddingHorizontal: sp[4] },
}))

/** Lo que carga "Last DVIR": `list` null es un servidor anterior (sin la
 * ruta): la celda no se muestra. */
export type DvirList = { list: DvirSummary[] | null }

/** "Last DVIR" en My unit (propuesta 5.3): el más nuevo de la unidad, con
 * cuándo se firmó y sus defectos ("Today 7:42 AM", "2 defects"). Tocarlo
 * abre el detalle. `onAll` (el chofer) suma "My DVIRs" a la cabecera;
 * `showDriver` (el personal) nombra al chofer. */
export function LastDvirCell({ state, unit, empty, showDriver, onAll }: {
  state: { data: DvirList | null; error: string; reload: () => void }
  unit: string
  empty: string
  showDriver?: boolean
  onAll?: () => void
}) {
  const st = useStyles()
  const { data, error, reload } = state
  if (data && data.list === null) return null
  const last = data?.list?.find((d) => d.unit === unit)
  const all = onAll && data ? { label: 'My DVIRs', onPress: onAll } : undefined
  let body
  if (!data) {
    body = error ? (
      <View style={st.line}>
        <Txt v="meta">Couldn’t load the last DVIR.</Txt>
      </View>
    ) : (
      <View style={st.line} aria-busy>
        <Txt v="meta" accessibilityLiveRegion="polite">Loading…</Txt>
      </View>
    )
  } else if (!last) {
    body = (
      <View style={st.line}>
        <Txt v="meta">{empty}</Txt>
      </View>
    )
  } else {
    const when = signedWhen(last.signed_at, last.fleet_day)
    const chip = resultChip(last)
    const open = openText(last)
    const meta = [`DVIR #${last.id}`, showDriver ? last.driver : '', open]
      .filter(Boolean).join(' · ')
    body = (
      <ListRow title={when} titleTabular meta={meta} status={chip} chevron last
        accessibilityLabel={`${when}, ${chip.label}, ${meta}`}
        accessibilityHint="Opens the DVIR"
        onPress={() => openDvir(last.id)} />
    )
  }
  return (
    <Cell pad={0} gap={0}>
      <SectionHeader inset title="Last DVIR"
        action={!data && error ? { label: 'Try again', onPress: reload } : all} />
      {body}
    </Cell>
  )
}
