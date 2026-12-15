// Inspección (walkaround) en el teléfono: los mismos pasos del pre-trip
// activo del taller (Driver Workflows en la web) y la misma API que la
// versión web — mapa de llantas, checks con foto, odómetro y firma. Al
// enviar, el server crea los defectos reales (una llanta Bad = un defecto).
// v2.23: el chofer inspecciona solo SUS unidades (/api/me/walkarounds); su
// nombre y su empresa los pone el server desde el roster.
//
// Fusión (spec §5): cada fase es un Screen con su ActionBar fija (los
// botones siempre a mano) y la interfaz dice qué se manda y cuándo: las
// fotos suben al sacarlas; los defectos llegan al taller recién al firmar y
// enviar. Lo dice ya el inicio, antes de arrancar.
import { router } from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import { View, type HostInstance } from 'react-native'

import { PhotoWell } from '@/components/inspect/PhotoWell'
import { SignaturePad, captureSignature } from '@/components/SignaturePad'
import {
  EMPTY_TIRE, TireInspector, ratedCount, type TireDraft, type TireDrafts,
} from '@/components/TireInspector'
import {
  Button, Cell, EmptyState, Field, FinalScreen, Icon, ListRow, Metric, Notice, ProgressSteps,
  Screen, ScreenHeader, Segmented, Txt, type IconName,
} from '@/components/ui'
import {
  hintsOf, type StepResult, type UnitHints, type WalkStep, type WalkaroundRun,
} from '@/lib/api'
import type { TireRating } from '@/lib/geometry'
import { takePhoto } from '@/lib/photos'
import { useSession } from '@/lib/session'
import { makeStyles, sp, useTheme } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

// `uris` son las fotos de este teléfono, solo para las miniaturas: no se
// mandan (cada foto ya subió al sacarla).
type StepState = {
  verdict: '' | 'ok' | 'defect'; value: string; note: string; photos: number; uris: string[]
}
const EMPTY: StepState = { verdict: '', value: '', note: '', photos: 0, uris: [] }

// El banco de capturas reconoce el tipo de paso por el principio de estos
// textos: ese principio no cambia. La de llantas dice el recorrido: calificar
// cada una y pasar con "Next tire".
const HINT: Record<WalkStep['type'], string> = {
  photo: 'Take a photo of this zone, then mark it.',
  check: 'Inspect and mark it. Add a photo if something looks off.',
  read: 'Enter the reading from the dash.',
  sign: 'Sign with your finger to close the inspection.',
  tires: 'Walk the unit tire by tire: rate each one, then tap Next tire.',
}

// Qué se manda y cuándo, en el inicio (spec §5.1).
const FACTS: { icon: IconName; text: string }[] = [
  { icon: 'camera', text: 'Photos upload as you take them.' },
  { icon: 'defects', text: 'Defects go to the shop when you sign off.' },
]

// La forma (check, x) va con el texto: el veredicto no depende del color.
const VERDICTS: { value: 'ok' | 'defect'; label: string; icon: IconName; tone: 'ok' | 'urgent' }[] = [
  { value: 'ok', label: 'OK', icon: 'check', tone: 'ok' },
  { value: 'defect', label: 'Defect', icon: 'x', tone: 'urgent' },
]

// Estado de cada fila de la revisión: ícono, tono y la palabra, que va a la
// vista al principio de la línea de abajo (el estado no depende del ícono).
// Un defecto lleva el triángulo de defectos, no el octógono de los errores.
type Lead = { icon: IconName; tone: 'ok' | 'urgent' | 'missing'; word: string }
const LEAD_OK: Lead = { icon: 'check', tone: 'ok', word: 'OK' }
const LEAD_DEFECT: Lead = { icon: 'defects', tone: 'urgent', word: 'Defect' }
const LEAD_NONE: Lead = { icon: 'circleDashed', tone: 'missing', word: 'Not checked' }

interface UnitInfo { company: string; label: string; hints: UnitHints }

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`

/** Lo que se manda de un paso, solo lo que ese paso tiene. Las llantas van
 * con las calificadas; la lectura, con su valor; revisar y foto, con el
 * veredicto y la nota. La firma no lleva nada más (su foto ya subió). La
 * firma y la lectura no tienen veredicto (fase 2a): no se manda. */
function resultOf(step: WalkStep, s: StepState, tires: TireDrafts, walk: string[]): StepResult {
  switch (step.type) {
    case 'tires':
      return {
        step_id: step.id,
        tires: walk.filter((p) => tires[p]?.rating).map((p) => ({
          pos: p, rating: tires[p].rating as TireRating, tread: tires[p].tread, note: tires[p].note,
        })),
      }
    case 'read':
      return { step_id: step.id, value: s.value }
    case 'sign':
      return { step_id: step.id }
    default:
      return { step_id: step.id, verdict: s.verdict, note: s.note }
  }
}

const useStyles = makeStyles(() => ({
  // Pie de los pasos y la revisión: el error (si hay) arriba de los botones,
  // así se ve aunque el paso sea largo.
  foot: { flex: 1, gap: sp[2] },
  footRow: { flexDirection: 'row', gap: sp[2] },
  facts: { gap: sp[2] },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[2] },
  factIcon: { paddingTop: 2 },
  grow: { flex: 1 },
  body: { gap: sp[4] },
  note: { minHeight: 96 },
  sign: { gap: sp[2] },
  clear: { alignItems: 'flex-end' },
}))

export default function Inspect() {
  const t = useTheme()
  const sx = useStyles()
  const { api, unit, session, isDriver } = useSession()
  // El chofer no ve la flota (403): sus unidades salen de /api/me.
  const fleet = useAsync(isDriver ? null : () => api.fleet(), [api, isDriver])
  const me = useAsync(isDriver ? () => api.me() : null, [api, isDriver])
  const info = useMemo((): UnitInfo | undefined => {
    if (isDriver) {
      const u = me.data?.shop?.units.find((x) => x.unit === unit)
      return u && { company: me.data?.shop?.company ?? '', label: u.title,
        hints: { kind: u.kind, unit_type: u.unit_type, subtype: u.subtype } }
    }
    const f = (fleet.data ?? []).find((x) => x.unit === unit)
    return f && { company: f.company,
      label: [f.make, f.model].filter(Boolean).join(' '), hints: hintsOf(f) }
  }, [isDriver, me.data, fleet.data, unit])

  const [phase, setPhase] = useState<'start' | number | 'review' | 'done'>('start')
  const [run, setRun] = useState<WalkaroundRun | null>(null)
  const [result, setResult] = useState<WalkaroundRun | null>(null)
  const [driver, setDriver] = useState(session?.user.name ?? '')
  const [states, setStates] = useState<Record<number, StepState>>({})
  const [drafts, setDrafts] = useState<Record<number, TireDrafts>>({})
  const [cursor, setCursor] = useState<Record<number, string>>({})
  const [strokes, setStrokes] = useState<Record<number, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const padRef = useRef<HostInstance | null>(null)

  const st = (id: number) => states[id] ?? EMPTY
  const patch = (id: number, p: Partial<StepState>) =>
    setStates((all) => ({ ...all, [id]: { ...(all[id] ?? EMPTY), ...p } }))
  const tiresOf = (id: number) => drafts[id] ?? {}
  const patchTire = (id: number, pos: string, p: Partial<TireDraft>) =>
    setDrafts((all) => ({
      ...all, [id]: { ...all[id], [pos]: { ...EMPTY_TIRE, ...all[id]?.[pos], ...p } },
    }))
  const restGood = (id: number) => setDrafts((all) => {
    const cur = { ...all[id] }
    for (const p of run?.layout.walk ?? []) {
      if (!cur[p]?.rating) cur[p] = { ...EMPTY_TIRE, ...cur[p], rating: 'good' }
    }
    return { ...all, [id]: cur }
  })

  async function guard(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const begin = () => guard(async () => {
    if (!unit) return
    const r = await api.startWalkaround(unit, driver.trim(), info?.company ?? '',
      info?.hints ?? {})
    setRun(r)
    setStates({})
    setDrafts({})
    setCursor({})
    setStrokes({})
    setPhase(0)
  })

  const addPhoto = (step: WalkStep) => guard(async () => {
    const f = await takePhoto()
    if (!f) return
    await api.uploadStepPhoto(step.id, f)
    const cur = st(step.id)
    patch(step.id, { photos: cur.photos + 1, uris: [...cur.uris, f.uri] })
  })

  function canAdvance(step: WalkStep): boolean {
    const s = st(step.id)
    if (step.type === 'tires') {
      const walk = run?.layout.walk ?? []
      return !step.required || ratedCount(walk, tiresOf(step.id)) === walk.length
    }
    if (step.type === 'photo' && step.required && s.photos === 0) return false
    if ((step.type === 'photo' || step.type === 'check') && step.required
      && s.verdict === '') return false
    if (s.verdict === 'defect' && !s.note.trim()) return false
    if (step.type === 'read' && step.required && !(Number(s.value) > 0)) return false
    if (step.type === 'sign' && step.required
      && !(strokes[step.id]?.length) && s.photos === 0) return false
    return true
  }

  const next = (step: WalkStep, idx: number) => guard(async () => {
    // La firma se sube al pasar de paso, como en la web.
    if (step.type === 'sign' && strokes[step.id]?.length && st(step.id).photos === 0) {
      const f = await captureSignature(padRef)
      await api.uploadStepPhoto(step.id, f)
      patch(step.id, { photos: 1 })
    }
    setPhase(idx + 1 >= (run?.steps.length ?? 0) ? 'review' : idx + 1)
  })

  const submit = () => guard(async () => {
    if (!run) return
    const results = run.steps.map((s) => resultOf(s, st(s.id), tiresOf(s.id), run.layout.walk))
    setResult(await api.submitWalkaround(run.id, results))
    setPhase('done')
  })

  // El error de la API va en la ActionBar, arriba de los botones (spec §5.10).
  const errorNotice = error ? <Notice tone="urgent">{error}</Notice> : null

  // ---------- Inicio ----------
  if (phase === 'start' || !run) {
    if (!unit) {
      return (
        <Screen key="start">
          <ScreenHeader eyebrow="Inspection" title="Pre-trip walkaround" />
          <EmptyState icon="fleet" title="Pick your unit first."
            actions={[{ label: 'Go to My unit', kind: 'outline', onPress: () => router.push('/') }]} />
        </Screen>
      )
    }
    return (
      <Screen key="start" footer={
        <Button title="Start walkaround" onPress={begin} loading={busy}
          disabled={!isDriver && !driver.trim()} />
      }>
        <ScreenHeader eyebrow="Inspection" title="Pre-trip walkaround" />
        <Cell>
          <Metric label="Unit" icon={info?.hints.kind === 'trailer' ? 'trailer' : 'fleet'}
            value={unit} context={info?.label || undefined} />
          <View style={sx.facts}>
            {FACTS.map((f) => (
              <View key={f.text} style={sx.fact}>
                <View style={sx.factIcon}><Icon name={f.icon} size={16} color={t.c.ink2} /></View>
                <Txt v="meta" style={sx.grow}>{f.text}</Txt>
              </View>
            ))}
          </View>
        </Cell>
        {!isDriver && (
          <Field label="Driver" value={driver} onChangeText={setDriver}
            autoCapitalize="words" textContentType="name" />
        )}
        {errorNotice}
      </Screen>
    )
  }

  // ---------- Revisión ----------
  if (phase === 'review') {
    const walk = run.layout.walk
    let defects = 0
    // Cada fila dice su estado con palabras: "OK · 1 photo", "Defect · nota",
    // "10/10 rated · 1 bad", "Not checked". Las llantas van en OK solo con
    // todas calificadas; a medias, punteadas ("3/10 rated").
    const rows = run.steps.map((s) => {
      const state = st(s.id)
      let lead = LEAD_NONE
      let meta = ''
      if (s.type === 'tires') {
        const d = tiresOf(s.id)
        const nBad = walk.filter((p) => d[p]?.rating === 'bad').length
        const nFair = walk.filter((p) => d[p]?.rating === 'fair').length
        const rated = ratedCount(walk, d)
        defects += nBad
        if (nBad) lead = LEAD_DEFECT
        else if (rated === walk.length) lead = LEAD_OK
        meta = rated
          ? `${rated}/${walk.length} rated${nBad ? ` · ${nBad} bad` : ''}${nFair ? ` · ${nFair} fair` : ''}`
          : LEAD_NONE.word
      } else if (s.type === 'read') {
        if (state.value) lead = LEAD_OK
        meta = state.value ? `${Number(state.value).toLocaleString('en-US')} mi` : 'Not entered'
      } else if (s.type === 'sign') {
        const signed = !!(state.photos || strokes[s.id]?.length)
        if (signed) lead = LEAD_OK
        meta = signed ? 'Signed' : 'Not signed'
      } else {
        // La nota se manda con el paso aunque quede en OK: se muestra igual,
        // en rojo solo si es un defecto.
        const photos = state.photos ? plural(state.photos, 'photo') : ''
        if (state.verdict === 'defect') {
          defects += 1
          lead = LEAD_DEFECT
        } else if (state.verdict === 'ok') {
          lead = LEAD_OK
        }
        meta = [lead.word, state.note.trim(), photos].filter(Boolean).join(' · ')
      }
      return { s, lead, meta }
    })
    return (
      <Screen key="review" footer={
        <View style={sx.foot}>
          {errorNotice}
          <View style={sx.footRow}>
            <Button kind="outline" title="Back" onPress={() => setPhase(run.steps.length - 1)} />
            <Button title="Sign off & submit" onPress={submit} loading={busy} />
          </View>
        </View>
      }>
        <ScreenHeader eyebrow={`${run.unit} · review`} title="Review & submit" />
        <Cell pad={0} gap={0}>
          {rows.map(({ s: step, lead, meta }, i) => (
            <ListRow key={step.id} title={step.label} leading={lead.icon} leadingTone={lead.tone}
              meta={meta} metaTone={lead === LEAD_DEFECT ? 'red' : 'ink2'}
              accessibilityLabel={`${step.label}, ${meta}`}
              last={i === rows.length - 1} />
          ))}
        </Cell>
        {defects > 0 && (
          <Notice tone="urgent" icon="defects">
            {`${plural(defects, 'defect')} will be reported to the shop.`}
          </Notice>
        )}
      </Screen>
    )
  }

  // ---------- Listo ----------
  if (phase === 'done') {
    const r = result
    const n = r?.defects_created ?? 0
    // "Back to my unit" vuelve a la pestaña, y My unit se recarga sola al
    // volver (useRefreshOnReturn): ya trae lo que se acaba de reportar.
    return (
      <FinalScreen status={n > 0 ? 'urgent' : 'ok'} title="Pre-trip complete"
        facts={[
          { label: 'Unit', value: r?.unit ?? run.unit },
          { label: 'Defects', value: n ? `${plural(n, 'defect')} reported` : 'No defects' },
          ...(r?.odometer_logged ? [{ label: 'Odometer', value: 'Logged' }] : []),
        ]}
        primary={{
          label: 'Back to my unit',
          onPress: () => { setRun(null); setPhase('start'); router.push('/') },
        }} />
    )
  }

  // ---------- Paso ----------
  const idx = phase
  const step = run.steps[idx]
  const state = st(step.id)
  const last = idx + 1 >= run.steps.length
  // Rojo en el avance: los pasos con un defecto o con alguna llanta Bad.
  const flagged = run.steps.map((x) => (x.type === 'tires'
    ? run.layout.walk.some((p) => tiresOf(x.id)[p]?.rating === 'bad')
    : st(x.id).verdict === 'defect'))
  const photoEmpty = step.type === 'photo' ? 'Take photo (required)'
    : step.type === 'tires' ? 'Photo of a damaged tire (optional)'
      : 'Add photo (optional)'
  const photoWell = (
    <PhotoWell empty={photoEmpty} count={state.photos} uris={state.uris}
      onPress={() => addPhoto(step)} disabled={busy} busy={busy} />
  )
  // Llantas opcionales sin terminar: avanzar es saltearlas, no la acción
  // principal (lo es "Next tire", en tinta): el botón va en outline y lo dice.
  // Mismo onPress y misma validación que "Next".
  const walk = run.layout.walk
  const ratedNow = step.type === 'tires' ? ratedCount(walk, tiresOf(step.id)) : 0
  const skip = step.type === 'tires' && !step.required && ratedNow < walk.length
  const advance = skip ? (ratedNow === 0 ? 'Skip tires' : 'Skip the rest')
    : last ? 'Review' : 'Next'
  return (
    <Screen key={`step-${idx}`} footer={
      <View style={sx.foot}>
        {errorNotice}
        <View style={sx.footRow}>
          <Button kind="outline" title={idx > 0 ? 'Back' : 'Cancel'}
            onPress={() => (idx > 0 ? setPhase(idx - 1) : setPhase('start'))} />
          <Button kind={skip ? 'outline' : 'ink'} title={advance}
            onPress={() => next(step, idx)} loading={busy} disabled={!canAdvance(step)} />
        </View>
      </View>
    }>
      <ProgressSteps total={run.steps.length} current={idx} flagged={flagged} />
      <ScreenHeader eyebrow={`${run.unit} · step ${idx + 1} of ${run.steps.length}`}
        title={step.label} sub={HINT[step.type]} />

      <View style={sx.body}>
        {step.type === 'tires' && (
          <TireInspector layout={run.layout} drafts={tiresOf(step.id)}
            cursor={cursor[step.id] ?? run.layout.walk[0]}
            onCursor={(p) => setCursor((c) => ({ ...c, [step.id]: p }))}
            onPatch={(pos, p) => patchTire(step.id, pos, p)}
            onRestGood={() => restGood(step.id)} />
        )}

        {/* En un paso de foto, la foto va primero. En un chequeo se marca
            primero y la foto es opcional (lo dice la pista). */}
        {step.type === 'photo' && photoWell}

        {(step.type === 'photo' || step.type === 'check') && (
          <>
            <Segmented size="lg" label="Condition" value={state.verdict}
              onChange={(v) => patch(step.id, { verdict: v })} options={VERDICTS} />
            {state.verdict === 'defect' && (
              <Field label="What's wrong? (required)" multiline style={sx.note}
                hint="Defects go to the shop when you sign off."
                value={state.note} onChangeText={(v) => patch(step.id, { note: v })} />
            )}
          </>
        )}

        {(step.type === 'check' || step.type === 'tires') && photoWell}

        {step.type === 'read' && (
          <Field size="xl" label="Odometer (mi)" keyboardType="number-pad" inputMode="numeric"
            value={state.value}
            onChangeText={(v) => patch(step.id, { value: v.replace(/\D/g, '') })} />
        )}

        {step.type === 'sign' && (
          <View style={sx.sign}>
            <SignaturePad padRef={padRef} strokes={strokes[step.id] ?? []}
              onStrokes={(x) => setStrokes((all) => ({ ...all, [step.id]: x }))} />
            <View style={sx.clear}>
              <Button kind="quiet" size="md" icon="refresh" title="Clear"
                accessibilityLabel="Clear signature"
                onPress={() => setStrokes((all) => ({ ...all, [step.id]: [] }))} />
            </View>
          </View>
        )}
      </View>
    </Screen>
  )
}
