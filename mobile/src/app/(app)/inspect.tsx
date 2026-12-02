// Inspección (walkaround) en el teléfono: los mismos pasos del pre-trip
// activo del taller (Driver Workflows en la web) y la misma API que la
// versión web — mapa de llantas, checks con foto, odómetro y firma. Al
// enviar, el server crea los defectos reales (una llanta Bad = un defecto).
// v2.23: el chofer inspecciona solo SUS unidades (/api/me/walkarounds); su
// nombre y su empresa los pone el server desde el roster.
import { router } from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import {
  Pressable, StyleSheet, Text, TextInput, View, type HostInstance,
} from 'react-native'

import { SignaturePad, captureSignature } from '@/components/SignaturePad'
import {
  EMPTY_TIRE, TireInspector, ratedCount, type TireDraft, type TireDrafts,
} from '@/components/TireInspector'
import {
  Body, Button, Card, ErrorText, Eyebrow, Field, Screen, Title,
} from '@/components/ui'
import {
  hintsOf, type StepResult, type UnitHints, type WalkStep, type WalkaroundRun,
} from '@/lib/api'
import type { TireRating } from '@/lib/geometry'
import { takePhoto } from '@/lib/photos'
import { useSession } from '@/lib/session'
import { colors, radius } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

type StepState = { verdict: '' | 'ok' | 'defect'; value: string; note: string; photos: number }
const EMPTY: StepState = { verdict: '', value: '', note: '', photos: 0 }

const HINT: Record<WalkStep['type'], string> = {
  photo: 'Take a photo of this zone, then mark it.',
  check: 'Inspect and mark it. Add a photo if something looks off.',
  read: 'Enter the reading from the dash.',
  sign: 'Sign with your finger to close the inspection.',
  tires: 'Walk the unit tire by tire: tap one on the diagram or use Next.',
}

interface UnitInfo { company: string; label: string; hints: UnitHints }

export default function Inspect() {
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
    setStates((s) => ({ ...s, [id]: { ...(s[id] ?? EMPTY), ...p } }))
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
    patch(step.id, { photos: st(step.id).photos + 1 })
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
    const results: StepResult[] = run.steps.map((s) => {
      if (s.type === 'tires') {
        const d = tiresOf(s.id)
        return {
          step_id: s.id,
          tires: run.layout.walk.filter((p) => d[p]?.rating).map((p) => ({
            pos: p, rating: d[p].rating as TireRating, tread: d[p].tread, note: d[p].note,
          })),
        }
      }
      return { step_id: s.id, verdict: st(s.id).verdict, value: st(s.id).value,
        note: st(s.id).note }
    })
    setResult(await api.submitWalkaround(run.id, results))
    setPhase('done')
  })

  // ---------- Inicio ----------
  if (phase === 'start' || !run) {
    return (
      <Screen>
        <Eyebrow>Inspection</Eyebrow>
        <Title>Pre-trip walkaround</Title>
        {!unit ? (
          <Card>
            <Body>Pick your unit first.</Body>
            <Button variant="ghost" title="Go to My unit" onPress={() => router.push('/')} />
          </Card>
        ) : (
          <Card>
            <Body>Unit <Text style={{ fontWeight: '800' }}>{unit}</Text>
              {info?.label ? ` · ${info.label}` : ''}</Body>
            {!isDriver && (
              <Field label="Driver" value={driver} onChangeText={setDriver}
                textContentType="name" />
            )}
            {error ? <ErrorText>{error}</ErrorText> : null}
            <Button title="Start walkaround" onPress={begin} loading={busy}
              disabled={!isDriver && !driver.trim()} />
          </Card>
        )}
      </Screen>
    )
  }

  // ---------- Revisión ----------
  if (phase === 'review') {
    const walk = run.layout.walk
    let defects = 0
    return (
      <Screen>
        <Eyebrow>{`${run.unit} · review`}</Eyebrow>
        <Title>Review & submit</Title>
        <Card>
          {run.steps.map((s) => {
            const state = st(s.id)
            let dot: string = colors.surface3
            let meta = ''
            if (s.type === 'tires') {
              const d = tiresOf(s.id)
              const bad = walk.filter((p) => d[p]?.rating === 'bad').length
              const fair = walk.filter((p) => d[p]?.rating === 'fair').length
              defects += bad
              dot = bad ? colors.bad : colors.good
              meta = `${ratedCount(walk, d)}/${walk.length}${bad ? ` · ${bad} bad` : ''}${fair ? ` · ${fair} fair` : ''}`
            } else {
              if (state.verdict === 'defect') { defects += 1; dot = colors.bad }
              else if (state.verdict === 'ok' || s.type === 'read' || s.type === 'sign') dot = colors.good
              meta = s.type === 'read' && state.value
                ? `${Number(state.value).toLocaleString('en-US')} mi`
                : state.photos ? `${state.photos} photo${state.photos > 1 ? 's' : ''}` : ''
            }
            return (
              <View key={s.id} style={st2.row}>
                <View style={[st2.dot, { backgroundColor: dot }]} />
                <Text style={st2.rowLabel}>{s.label}{state.note && s.type !== 'tires'
                  ? <Text style={{ color: colors.bad }}>{` — ${state.note}`}</Text> : null}</Text>
                <Text style={st2.rowMeta}>{meta}</Text>
              </View>
            )
          })}
        </Card>
        {defects > 0 && (
          <Body muted>{defects} defect{defects > 1 ? 's' : ''} will be reported to the shop.</Body>
        )}
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button title="Sign off & submit" onPress={submit} loading={busy} />
        <Button variant="ghost" title="Back" onPress={() => setPhase(run.steps.length - 1)} />
      </Screen>
    )
  }

  // ---------- Listo ----------
  if (phase === 'done') {
    const r = result
    return (
      <Screen>
        <View style={st2.done}>
          <Text style={st2.doneBadge}>✓</Text>
          <Title>Pre-trip complete</Title>
          <Body muted style={{ textAlign: 'center' }}>
            Unit {r?.unit} · {r?.defects_created
              ? `${r.defects_created} defect${r.defects_created > 1 ? 's' : ''} reported`
              : 'no defects'}{r?.odometer_logged ? ' · odometer logged' : ''}
          </Body>
        </View>
        <Button title="Back to my unit" onPress={() => { setRun(null); setPhase('start'); router.push('/') }} />
      </Screen>
    )
  }

  // ---------- Paso ----------
  const idx = phase
  const step = run.steps[idx]
  const state = st(step.id)
  return (
    <Screen>
      <View style={st2.prog}>
        {run.steps.map((_, k) => (
          <View key={k} style={[st2.progBar,
            k < idx && { backgroundColor: colors.good },
            k === idx && { backgroundColor: colors.accent }]} />
        ))}
      </View>
      <Eyebrow>{`${run.unit} · step ${idx + 1} of ${run.steps.length}`}</Eyebrow>
      <Title>{step.label}</Title>
      <Body muted>{HINT[step.type]}</Body>

      {step.type === 'tires' && (
        <TireInspector layout={run.layout} drafts={tiresOf(step.id)}
          cursor={cursor[step.id] ?? run.layout.walk[0]}
          onCursor={(p) => setCursor((c) => ({ ...c, [step.id]: p }))}
          onPatch={(pos, p) => patchTire(step.id, pos, p)}
          onRestGood={() => restGood(step.id)} />
      )}

      {(step.type === 'photo' || step.type === 'check' || step.type === 'tires') && (
        <Pressable onPress={() => addPhoto(step)} disabled={busy}
          accessibilityRole="button" style={[st2.photo, state.photos > 0 && st2.photoOn]}>
          <Text style={[st2.photoText, state.photos > 0 && { color: colors.good }]}>
            {state.photos > 0
              ? `${state.photos} photo${state.photos > 1 ? 's' : ''} ✓ — add another`
              : step.type === 'photo' ? 'Take photo (required)'
                : step.type === 'tires' ? 'Photo of a damaged tire (optional)'
                  : 'Add photo (optional)'}
          </Text>
        </Pressable>
      )}

      {(step.type === 'photo' || step.type === 'check') && (
        <>
          <View style={st2.verdict}>
            {(['ok', 'defect'] as const).map((v) => (
              <Pressable key={v} onPress={() => patch(step.id, { verdict: v })}
                accessibilityRole="radio" accessibilityState={{ checked: state.verdict === v }}
                style={[st2.vBtn, state.verdict === v && {
                  borderColor: v === 'ok' ? colors.good : colors.bad,
                  backgroundColor: v === 'ok' ? '#34d39926' : '#f8717126',
                }]}>
                <Text style={st2.vText}>{v === 'ok' ? '✓ OK' : '✗ Defect'}</Text>
              </Pressable>
            ))}
          </View>
          {state.verdict === 'defect' && (
            <TextInput placeholder="What's wrong? (required)" placeholderTextColor={colors.muted}
              value={state.note} onChangeText={(v) => patch(step.id, { note: v })}
              style={st2.note} multiline />
          )}
        </>
      )}

      {step.type === 'read' && (
        <TextInput keyboardType="number-pad" placeholder="Odometer (mi)"
          placeholderTextColor={colors.muted} value={state.value}
          onChangeText={(v) => patch(step.id, { value: v.replace(/\D/g, '') })}
          style={st2.reading} />
      )}

      {step.type === 'sign' && (
        <View style={{ gap: 6 }}>
          <SignaturePad padRef={padRef} strokes={strokes[step.id] ?? []}
            onStrokes={(s) => setStrokes((all) => ({ ...all, [step.id]: s }))} />
          <Pressable onPress={() => setStrokes((all) => ({ ...all, [step.id]: [] }))}
            style={{ alignSelf: 'flex-end' }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Clear</Text>
          </Pressable>
        </View>
      )}

      {error ? <ErrorText>{error}</ErrorText> : null}
      <View style={st2.foot}>
        <View style={{ flex: 1 }}>
          <Button variant="ghost" title={idx > 0 ? 'Back' : 'Cancel'}
            onPress={() => (idx > 0 ? setPhase(idx - 1) : setPhase('start'))} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title={idx + 1 >= run.steps.length ? 'Review' : 'Next'}
            onPress={() => next(step, idx)} loading={busy} disabled={!canAdvance(step)} />
        </View>
      </View>
    </Screen>
  )
}

const st2 = StyleSheet.create({
  prog: { flexDirection: 'row', gap: 5 },
  progBar: { flex: 1, height: 4, borderRadius: 4, backgroundColor: colors.surface3 },
  photo: {
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong,
    borderRadius: radius.lg, paddingVertical: 16, alignItems: 'center',
    backgroundColor: colors.surface2,
  },
  photoOn: { borderStyle: 'solid', borderColor: colors.good },
  photoText: { color: colors.muted, fontWeight: '600' },
  verdict: { flexDirection: 'row', gap: 10 },
  vBtn: {
    flex: 1, paddingVertical: 15, borderRadius: radius.md, borderWidth: 1.5,
    borderColor: colors.borderStrong, alignItems: 'center', backgroundColor: colors.surface,
  },
  vText: { color: colors.text, fontSize: 16, fontWeight: '800' },
  note: {
    backgroundColor: colors.surface2, color: colors.text, borderColor: colors.borderStrong,
    borderWidth: 1, borderRadius: radius.sm, padding: 12, minHeight: 64, fontSize: 15,
  },
  reading: {
    backgroundColor: colors.surface2, color: colors.text, borderColor: colors.borderStrong,
    borderWidth: 1, borderRadius: radius.sm, padding: 14, fontSize: 24,
    fontWeight: '700', textAlign: 'center',
  },
  foot: { flexDirection: 'row', gap: 10, marginTop: 6 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowLabel: { color: colors.text, flex: 1, fontSize: 14 },
  rowMeta: { color: colors.muted, fontSize: 12 },
  done: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  doneBadge: {
    width: 76, height: 76, borderRadius: 38, textAlign: 'center', lineHeight: 72,
    fontSize: 34, color: colors.good, borderWidth: 2, borderColor: colors.good,
    overflow: 'hidden',
  },
})
