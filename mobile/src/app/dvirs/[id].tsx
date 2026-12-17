// Un DVIR, de solo lectura (fase 4 de la fusión DVIR, propuesta 5.4):
// cuándo se firmó, el resultado, los pasos con lo que se marcó y la firma, y
// los defectos con su estado en el taller. El chofer ve solo los suyos
// (/api/me/dvirs/{id}); el personal, cualquiera del taller (/api/dvirs/{id}).
//
// Las fotos se cuentan pero no se abren: el chofer no tiene una ruta para
// bajarlas (pregunta abierta de la fase 2) y la app no inventa una. La web
// las muestra. Las de un paso con defecto pasaron al defecto al enviar: el
// paso las cuenta igual.
//
// Pantalla del stack, encima de las pestañas: "Back" fijo abajo, en la
// ActionBar, porque el detalle puede ser largo.
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import {
  defectChip, photosText, resultChip, signedPhoto, unitLabel,
} from '@/components/dvir/DvirParts'
import {
  Button, Cell, EmptyState, ErrorState, Icon, KeyValue, ListRow, LoadingState, Screen,
  ScreenHeader, SectionHeader, StatusChip, Txt, type IconName,
} from '@/components/ui'
import type { DvirDefect, DvirDetail, DvirStep } from '@/lib/api'
import { defectText } from '@/lib/defectText'
import { okOverBadTires } from '@/lib/okOverBadTires'
import { useSession } from '@/lib/session'
import { makeStyles, sp, useTheme } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'
import { usePullToRefresh } from '@/lib/usePullToRefresh'
import { dayWord, parseInstant, signedLine } from '@/lib/when'

// Cada paso dice su estado con palabras, como la revisión de la inspección:
// el ícono acompaña y no es lo único que lo dice.
type Lead = { icon: IconName; tone: 'ok' | 'urgent' | 'missing'; word: string }
const LEAD_OK: Lead = { icon: 'check', tone: 'ok', word: 'OK' }
const LEAD_DEFECT: Lead = { icon: 'defects', tone: 'urgent', word: 'Defect' }
const LEAD_NONE: Lead = { icon: 'circleDashed', tone: 'missing', word: 'Not checked' }

const useStyles = makeStyles(() => ({
  result: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: sp[3] },
  facts: { paddingHorizontal: sp[4] },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[2], padding: sp[4] },
  noteIcon: { paddingTop: 2 },
  grow: { flex: 1 },
}))

/** Lo que dice la fila de un paso. `extra` son sus defectos: las fotos que
 * les pasó el envío son del paso (las sumadas después de firmar, no).
 * `badTires` son las llantas en Bad del mapa de este DVIR. */
function stepLine(
  step: DvirStep, walk: number, extra: DvirDefect[], badTires: string[],
): { lead: Lead; meta: string } {
  const photos = photosText([...step.photos,
    ...extra.flatMap((d) => d.photos.filter(signedPhoto))])
  if (step.type === 'tires') {
    const rated = step.tires ?? []
    if (!rated.length) return { lead: LEAD_NONE, meta: LEAD_NONE.word }
    const bad = rated.filter((t) => t.rating === 'bad').length
    const fair = rated.filter((t) => t.rating === 'fair').length
    const meta = [walk ? `${rated.length}/${walk} rated` : `${rated.length} rated`,
      bad ? `${bad} bad` : '', fair ? `${fair} fair` : '', photos].filter(Boolean).join(' · ')
    return { lead: bad ? LEAD_DEFECT : LEAD_OK, meta }
  }
  if (step.type === 'read') {
    const n = Number(step.value)
    return n > 0
      ? { lead: LEAD_OK, meta: `${n.toLocaleString('en-US')} mi` }
      : { lead: LEAD_NONE, meta: 'Not entered' }
  }
  if (step.type === 'sign') {
    return step.photos.some((p) => !p.redacted)
      ? { lead: LEAD_OK, meta: 'Signed' }
      : { lead: LEAD_NONE, meta: step.photos.length ? 'Signature removed' : 'Not signed' }
  }
  // Un OK en llantas con llantas en Bad en el mapa va como defecto y las nombra.
  const overBad = okOverBadTires(step, step.verdict, badTires)
  const lead = step.verdict === 'defect' || overBad ? LEAD_DEFECT
    : step.verdict === 'ok' ? LEAD_OK : LEAD_NONE
  return { lead, meta: [overBad || lead.word, step.note.trim(), photos].filter(Boolean).join(' · ') }
}

function Detail({ dv }: { dv: DvirDetail }) {
  const t = useTheme()
  const st = useStyles()
  const chip = resultChip(dv)
  const open = dv.defects.filter((d) => d.status === 'open').length
  const resultNote = dv.result !== 'defects' ? ''
    : open ? `${open} open, waiting for the shop` : 'All closed by the shop'
  const walk = dv.layout?.walk.length ?? 0
  // Las llantas en Bad del mapa, en el orden del recorrido (sin el layout
  // guardado, en el que se guardaron).
  const rated = dv.steps.flatMap((s) => s.tires ?? [])
  const badTires = (dv.layout?.walk ?? [...new Set(rated.map((x) => x.pos))])
    .filter((p) => rated.some((x) => x.pos === p && x.rating === 'bad'))
  // Fotos de los pasos (sin la firma) y de los defectos: no se repiten, las
  // de un paso con defecto se movieron al defecto. Las que el taller sumó
  // después de firmar no son del DVIR.
  const allPhotos = [
    ...dv.steps.filter((s) => s.type !== 'sign').flatMap((s) => s.photos),
    ...dv.defects.flatMap((d) => d.photos.filter(signedPhoto)),
  ]
  const photoCount = photosText(allPhotos)
  const facts = [
    { label: 'Driver', value: dv.driver },
    { label: 'Entered by', value: dv.entered_by },
    { label: 'Trailer', value: dv.trailer ? unitLabel(dv.trailer, 'trailer') : '' },
    { label: 'Odometer', value: dv.odometer != null ? `${dv.odometer.toLocaleString('en-US')} mi` : '' },
    { label: 'Form', value: dv.workflow_name },
    { label: 'Photos', value: photoCount },
  ].filter((f) => f.value)
  return (
    <>
      <View style={st.result}>
        <StatusChip status={chip.status} label={chip.label} icon={chip.icon} />
        {resultNote ? <Txt v="meta">{resultNote}</Txt> : null}
      </View>

      {facts.length > 0 && (
        <Cell pad={0} gap={0}>
          <View style={st.facts}>
            {facts.map((f, i) => (
              <KeyValue key={f.label} label={f.label} value={f.value}
                tabular={f.label === 'Odometer'} last={i === facts.length - 1} />
            ))}
          </View>
        </Cell>
      )}

      {dv.steps.length > 0 && (
        <Cell pad={0} gap={0}>
          <SectionHeader inset title="Steps" detail={`${dv.steps.length}`} />
          {dv.steps.map((s, i) => {
            const { lead, meta } = stepLine(s, walk,
              dv.defects.filter((d) => d.walkaround_step_id === s.id), badTires)
            return (
              <ListRow key={s.id} title={s.label} leading={lead.icon} leadingTone={lead.tone}
                meta={meta} metaTone={lead === LEAD_DEFECT ? 'red' : 'ink2'}
                accessibilityLabel={`${s.label}, ${meta}`}
                last={i === dv.steps.length - 1} />
            )
          })}
        </Cell>
      )}

      {dv.defects.length > 0 && (
        <Cell pad={0} gap={0}>
          <SectionHeader inset title="Defects" detail={open ? `${open} open` : 'all closed'} />
          {dv.defects.map((d, i) => {
            const dChip = defectChip(d)
            const closed = parseInstant(d.resolved_at)
            const meta = [d.status === 'open' ? '' : closed ? `Closed ${dayWord(closed)}` : '',
              photosText(d.photos.filter(signedPhoto))].filter(Boolean).join(' · ')
            const detail = defectText(d.detail)
            return (
              <ListRow key={d.id} plain title={detail} titleLines={3} meta={meta || undefined}
                status={dChip}
                accessibilityLabel={[detail, dChip.label, meta].filter(Boolean).join(', ')}
                last={i === dv.defects.length - 1} />
            )
          })}
        </Cell>
      )}

      {photoCount ? (
        <View style={st.note}>
          <View style={st.noteIcon}>
            <Icon name="camera" size={16} color={t.c.ink2} />
          </View>
          <Txt v="meta" style={st.grow}>
            Photos and the signature are saved with the DVIR. They can’t be opened in the app
            yet: the shop sees them on the web.
          </Txt>
        </View>
      ) : null}
    </>
  )
}

export default function DvirScreen() {
  const params = useLocalSearchParams<{ id?: string }>()
  const id = Number(params.id)
  const valid = Number.isInteger(id) && id > 0
  const { ready, session, isDriver, api } = useSession()
  // `dv` null = un servidor anterior sin la ruta (lo dice la pantalla).
  const q = useAsync(session && valid ? () => api.dvir(id).then((dv) => ({ dv })) : null,
    [api, session, id, valid])
  const pull = usePullToRefresh(q.reload, q.loading)

  if (ready && !session) return <Redirect href="/" />

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  const dv = q.data?.dv && q.data.dv.id === id ? q.data.dv : null
  const notFound = !valid || /^DVIR not found\.?$/.test(q.error)
  return (
    <Screen inTabs={false} gap={16} onRefresh={dv ? pull.onRefresh : undefined}
      refreshing={pull.refreshing} footer={
        <Button kind="outline" icon="chevronLeft" title="Back" onPress={back} />
      }>
      <ScreenHeader
        eyebrow={valid ? `DVIR #${id}` : 'DVIR'}
        title={dv ? unitLabel(dv.unit, dv.unit_kind) : 'DVIR'}
        sub={dv ? signedLine(dv.signed_at, dv.fleet_day) || undefined : undefined} />
      {dv ? <Detail dv={dv} />
        : notFound ? (
          <EmptyState icon="dvir" title="DVIR not found"
            body={isDriver ? 'You can only see the DVIRs you signed.'
              : 'It isn’t in this shop.'} />
        ) : q.error ? (
          <ErrorState message={q.error} onRetry={q.reload} retrying={q.loading} />
        ) : q.data && !q.data.dv ? (
          <EmptyState icon="dvir" title="Not available yet"
            body="Your shop’s Rigsmith server doesn’t show DVIRs in the app yet." />
        ) : (
          <LoadingState label="Loading the DVIR…" />
        )}
    </Screen>
  )
}
