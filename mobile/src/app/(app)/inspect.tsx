// Inspección (walkaround) en el teléfono: los mismos pasos del pre-trip
// activo del taller (Driver Workflows en la web) y la misma API que la
// versión web — mapa de llantas, checks con foto, odómetro y firma. Al
// enviar, el server crea los defectos reales (una llanta Bad = un defecto).
// v2.23: el chofer inspecciona solo SUS unidades (/api/me/walkarounds); su
// nombre y su empresa los pone el server desde el roster. El personal del
// taller elige el chofer del roster (propuesta 5.5, D8: el server guarda
// "Entered by"); solo con un server anterior (sin /dvirs/roster) lo escribe
// como antes. Si el roster no carga o está vacío, no se arranca.
//
// Fusión (spec §5): cada fase es un Screen con su ActionBar fija (los
// botones siempre a mano) y la interfaz dice qué se manda y cuándo: las
// fotos suben al sacarlas; los defectos llegan al taller recién al firmar y
// enviar. Lo dice ya el inicio, antes de arrancar.
//
// Fase 2 del DVIR: "Cancel" cancela la corrida en el server (no queda como
// DVIR). Un envío repetido (corte de red, doble toque) vuelve con la misma
// corrida y `already_submitted`: es el final de siempre, no un error. Con un
// 400, 403, 404 o 409 se muestra el texto del server y se mira cómo quedó la
// corrida; nada se reintenta solo. Tras una llamada que quedó sin respuesta,
// la firma no se sube otra vez sin mirar antes si ya llegó.
//
// Fase 4 del DVIR (propuesta 5.2): la pestaña se llama "DVIR" y los títulos
// son "New DVIR" y "Review & sign", con "Sign & submit DVIR". El final es
// "DVIR submitted": número, unidad, hora, defectos y odómetro, con "View my
// DVIR" ("View DVIR" para el personal). Un reenvío que vuelve ya enviado
// termina en ese mismo final. La ruta sigue siendo /inspect.
import { router } from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import { View, type HostInstance } from 'react-native'

import { openDvir } from '@/components/dvir/DvirParts'
import { DriverPicker, assignedTo } from '@/components/inspect/DriverPicker'
import { PhotoWell } from '@/components/inspect/PhotoWell'
import { SignaturePad, captureSignature } from '@/components/SignaturePad'
import {
  EMPTY_TIRE, TireInspector, ratedCount, type TireDraft, type TireDrafts,
} from '@/components/TireInspector'
import {
  Button, Cell, EmptyState, ErrorState, Field, FinalScreen, Icon, ListRow, LoadingState, Metric,
  Notice, ProgressSteps, Screen, ScreenHeader, Segmented, Txt, type IconName,
} from '@/components/ui'
import {
  ApiError, hintsOf, type RosterDriver, type StepResult, type UnitHints, type WalkStep,
  type WalkaroundRun,
} from '@/lib/api'
import { confirm } from '@/lib/confirm'
import type { TireRating } from '@/lib/geometry'
import { okOverBadTires } from '@/lib/okOverBadTires'
import { takePhoto } from '@/lib/photos'
import { useSession } from '@/lib/session'
import { makeStyles, sp, useTheme } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'
import { clockTime, dayWord, parseInstant } from '@/lib/when'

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
  { icon: 'defects', text: 'Defects go to the shop when you sign and submit.' },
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

/** Un error para la ActionBar: el texto (el del server, tal cual) y, si el
 * server nombra un paso (un 400 al enviar), su índice, para ir a él. */
type Problem = { text: string; step?: number }

/** Aviso del inicio tras cerrar una corrida: cancelada acá, o cerrada en el
 * server (cancelada, abandonada a las 24 h o que ya no está). */
type StartNotice = { tone: 'info' | 'warn'; title: string; body: string }

// Los textos de las corridas cerradas, como los dice el server (por si se
// supo el estado leyendo la corrida y no por el error).
const CLOSED: Record<string, string> = {
  cancelled: 'This inspection was cancelled.',
  abandoned: "This inspection was abandoned: it wasn't sent within 24 hours.",
}
const NOTHING_SENT = 'No defects were sent to the shop. You can start a new DVIR.'

// Cancelar, con los mismos textos que la web: la corrida es la inspección y
// el DVIR es lo que queda al enviarla.
const CANCEL_TITLE = 'Cancel this inspection?'
const CANCEL_BODY = 'It won’t make a DVIR, no defects go to the shop and it can’t be '
  + 'reopened. To inspect this unit again, start a new DVIR.'

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`

/** El paso que nombra un 400 del envío ("Step 6 (Driver signature):
 * signature is missing."). El server cuenta desde 1 sobre `pos`. */
function stepOf(text: string, steps: WalkStep[]): number | undefined {
  const m = /^Step (\d+)\b/.exec(text)
  if (!m) return undefined
  const i = steps.findIndex((s) => s.pos === Number(m[1]) - 1)
  return i >= 0 ? i : undefined
}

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
  cancelRow: { alignItems: 'flex-start' },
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
  // Personal: el roster del taller. `drivers` null = un server anterior sin
  // /dvirs/roster: solo ahí el chofer se escribe a mano, como antes. Si no
  // carga (error) o está vacío, no se arranca: lo dice la pantalla.
  const roster = useAsync(isDriver ? null : () => api.dvirRoster(), [api, isDriver])
  const legacy = !isDriver && roster.data != null && roster.data.drivers === null
  const rosterDrivers = roster.data?.drivers ?? null
  const rosterLoading = !isDriver && !roster.data && !roster.error
  // Sin dvir.inspect (el viewer) no se ofrece arrancar: el server da 403.
  // Mientras no se sabe (o con un server sin scopes) no se bloquea.
  const status = useAsync(isDriver ? null : () => api.status(), [api, isDriver])
  const canInspect = isDriver || session?.user.role === 'admin' || !status.data
    || !Array.isArray(status.data.scopes) || status.data.scopes.includes('dvir.inspect')
  // Chofer: cuántos DVIR firmó en 30 días, para el acceso a My DVIRs del
  // inicio. `list` null = un servidor anterior sin la ruta: no se ofrece.
  const signed = useAsync(isDriver ? () => api.myDvirs(30).then((list) => ({ list })) : null,
    [api, isDriver])
  // El elegido, para esta unidad. Sin elegir: el único asignado a la unidad.
  const [chosen, setChosen] = useState<{ unit: string; d: RosterDriver } | null>(null)
  const pick = chosen && chosen.unit === unit ? chosen.d
    : (() => {
      const mine = (rosterDrivers ?? []).filter((d) => assignedTo(d, unit ?? ''))
      return mine.length === 1 ? mine[0] : null
    })()

  const [phase, setPhase] = useState<'start' | number | 'review' | 'done'>('start')
  const [run, setRun] = useState<WalkaroundRun | null>(null)
  const [result, setResult] = useState<WalkaroundRun | null>(null)
  // Nota del final: el envío ya estaba hecho (un reenvío, o se supo al
  // cancelar o al subir una foto).
  const [doneNote, setDoneNote] = useState('')
  // Hora del final mientras llega el DVIR: la del teléfono al recibir la
  // respuesta de un envío nuevo (el server firma en ese momento). En un
  // reenvío no se sabe: sale del DVIR.
  const [doneAt, setDoneAt] = useState<Date | null>(null)
  // Solo con un server anterior: el chofer escrito a mano (vacío, no el
  // nombre de quien inspecciona).
  const [driver, setDriver] = useState('')
  const [states, setStates] = useState<Record<number, StepState>>({})
  const [drafts, setDrafts] = useState<Record<number, TireDrafts>>({})
  const [cursor, setCursor] = useState<Record<number, string>>({})
  const [strokes, setStrokes] = useState<Record<number, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [notice, setNotice] = useState<StartNotice | null>(null)
  // Una llamada sobre la corrida quedó sin respuesta: pudo haber llegado.
  // Antes de volver a subir la firma se mira la corrida en el server.
  const [unsure, setUnsure] = useState(false)
  // 409 "This inspection already has a DVIR.": lo tiene que ver un admin;
  // esta corrida no se vuelve a enviar.
  const [blocked, setBlocked] = useState('')
  // Cancelando: la ruedita va en "Cancel", no en "Next".
  const [cancelling, setCancelling] = useState(false)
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

  /** Corre una acción con `busy`. Si es sobre una corrida (`r`), sus
   * errores pasan por `recover`, que mira cómo quedó. */
  async function guard(fn: () => Promise<void>, r?: WalkaroundRun) {
    setBusy(true)
    setProblem(null)
    try {
      await fn()
    } catch (e) {
      if (r) await recover(r, e)
      else setProblem({ text: e instanceof Error ? e.message : 'Something went wrong' })
    } finally {
      setBusy(false)
    }
  }

  /** Vuelve al inicio sin corrida; `n` es el aviso que queda arriba. */
  function reset(n: StartNotice | null = null) {
    setRun(null)
    setResult(null)
    setStates({})
    setDrafts({})
    setCursor({})
    setStrokes({})
    setUnsure(false)
    setBlocked('')
    setProblem(null)
    setNotice(n)
    setPhase('start')
  }

  /** El final de siempre, con la corrida enviada. */
  function finish(r: WalkaroundRun, note = '') {
    setResult(r)
    setDoneNote(note)
    setDoneAt(r.already_submitted ? null : new Date())
    setUnsure(false)
    setPhase('done')
    // Un DVIR más en My DVIRs.
    signed.reload()
  }

  // El DVIR que dejó el envío: su hora y su lectura para el final. Si no
  // llega (sin red, un servidor anterior sin dvir_id), el final sale igual
  // con lo que se sabe acá.
  const doneId = phase === 'done' ? result?.dvir_id ?? null : null
  const sent = useAsync(doneId ? () => api.dvir(doneId) : null, [api, doneId])

  /** Las fotos de cada paso como las cuenta el server: una subida sin
   * respuesta pudo haber llegado, y una foto quitada en la web no cuenta.
   * Una firma que el server no tiene se borra del pad: hay que volver a
   * firmar (y la revisión dice "Not signed"). */
  function applyCounts(fresh: WalkaroundRun) {
    const lost = fresh.steps.filter((s) => s.type === 'sign' && s.photos === 0
      && st(s.id).photos > 0).map((s) => s.id)
    setStates((all) => {
      const out = { ...all }
      for (const s of fresh.steps) {
        const cur = all[s.id] ?? EMPTY
        if (typeof s.photos !== 'number' || s.photos === cur.photos) continue
        out[s.id] = { ...cur, photos: s.photos, uris: s.photos ? cur.uris.slice(0, s.photos) : [] }
      }
      return out
    })
    if (lost.length) {
      setStrokes((all) => {
        const out = { ...all }
        for (const id of lost) out[id] = []
        return out
      })
    }
  }

  /** Lee la corrida del server. Si ya no está abierta, la pantalla pasa al
   * final (enviada, con la nota `why`) o al inicio (cerrada, con el texto
   * que dijo el server, `said`, si lo hay) y devuelve null. */
  async function sync(r: WalkaroundRun, { why = '', said = '' } = {}):
    Promise<WalkaroundRun | null> {
    const fresh = await api.getWalkaround(r.id)
    setUnsure(false)
    applyCounts(fresh)
    if (fresh.status === 'submitted') {
      finish({ ...fresh, already_submitted: true }, why || 'It had already been sent.')
      return null
    }
    if (fresh.status !== 'in_progress') {
      reset({ tone: 'warn', title: said || CLOSED[fresh.status] || 'This inspection is closed.',
        body: NOTHING_SENT })
      return null
    }
    return fresh
  }

  /** Un error sobre la corrida `r`. Sin respuesta: puede haber llegado, se
   * mira antes de subir la firma otra vez. 404: ya no está. 409 y 400: se
   * lee la corrida para saber si se envió, se cerró o le falta un paso. El
   * resto (403 incluido) muestra el texto del server. Nada se reintenta. */
  async function recover(r: WalkaroundRun, e: unknown) {
    const text = e instanceof Error ? e.message : 'Something went wrong'
    if (!(e instanceof ApiError)) {
      setProblem({ text })
      return
    }
    if (e.status === 0) {
      setUnsure(true)
      setProblem({ text })
      return
    }
    if (e.status === 404) {
      reset({ tone: 'warn', title: text, body: 'You can start a new DVIR.' })
      return
    }
    if (e.status === 409 || e.status === 400) {
      let fresh: WalkaroundRun | null
      try {
        fresh = await sync(r, { said: e.status === 409 ? text : '' })
      } catch {
        // No se pudo leer: queda el texto del server, sin adivinar.
        setProblem({ text, step: stepOf(text, r.steps) })
        return
      }
      if (!fresh) return
      if (e.status === 409) {
        // Sigue abierta: "This inspection already has a DVIR." No se reintenta.
        setBlocked(`${text} Ask an admin to check it.`)
        return
      }
      setProblem({ text, step: stepOf(text, r.steps) })
      return
    }
    setProblem({ text })
  }

  // Por quién se inspecciona: el chofer elegido del roster (su nombre, tal
  // como vino) o el escrito a mano.
  const who = isDriver ? '' : legacy ? driver.trim() : pick?.name ?? ''

  const begin = () => guard(async () => {
    if (!unit) return
    setNotice(null)
    let r: WalkaroundRun
    try {
      r = await api.startWalkaround(unit, who, info?.company ?? '',
        info?.hints ?? {}, legacy ? '' : who)
    } catch (e) {
      // "Pick a driver from the shop's roster.": el roster cambió desde que
      // se cargó; se vuelve a pedir y hay que elegir de nuevo.
      if (!isDriver && !legacy && e instanceof ApiError && e.status === 400) {
        setChosen(null)
        roster.reload()
      }
      throw e
    }
    reset()
    setRun(r)
    setPhase(0)
  })

  const addPhoto = (step: WalkStep) => run && guard(async () => {
    // Tras un corte, primero las fotos que de verdad llegaron.
    if (unsure && !(await sync(run))) return
    const f = await takePhoto()
    if (!f) return
    await api.uploadStepPhoto(step.id, f)
    setStates((all) => {
      const cur = all[step.id] ?? EMPTY
      return { ...all, [step.id]: { ...cur, photos: cur.photos + 1, uris: [...cur.uris, f.uri] } }
    })
  }, run)

  /** "Cancel" (primer paso) y "Cancel inspection" (los demás y la revisión):
   * confirma y cancela en el server. Un server anterior no tiene la ruta
   * (404 o 405): vuelve al inicio, como antes. */
  const cancel = async () => {
    if (!run || busy) return
    const ok = await confirm(CANCEL_TITLE, CANCEL_BODY, 'Cancel inspection', 'Keep it')
    if (!ok) return
    const r = run
    setCancelling(true)
    await guard(async () => {
      try {
        await api.cancelWalkaround(r.id)
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 405)) {
          reset()
          return
        }
        if (e instanceof ApiError && e.status === 409) {
          // Ya se envió (el envío llegó y su respuesta no): no se cancela.
          if (await sync(r, { why: 'It had already been sent, so it wasn’t cancelled.' })) {
            setProblem({ text: e.message })
          }
          return
        }
        throw e
      }
      reset({ tone: 'info', title: 'Inspection cancelled', body: NOTHING_SENT })
    }, r)
    setCancelling(false)
  }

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

  const next = (step: WalkStep, idx: number) => run && guard(async () => {
    // La firma se sube al pasar de paso, como en la web. Si una subida quedó
    // sin respuesta, antes se mira si la firma ya llegó: no se sube dos veces.
    if (step.type === 'sign' && strokes[step.id]?.length && st(step.id).photos === 0) {
      let have = 0
      if (unsure) {
        const fresh = await sync(run)
        if (!fresh) return
        have = fresh.steps.find((s) => s.id === step.id)?.photos ?? 0
      }
      if (!have) {
        const f = await captureSignature(padRef)
        await api.uploadStepPhoto(step.id, f)
        patch(step.id, { photos: 1 })
      }
    }
    setPhase(idx + 1 >= run.steps.length ? 'review' : idx + 1)
  }, run)

  // Un reenvío (la respuesta anterior se perdió) vuelve con la misma corrida
  // y `already_submitted`: el final de siempre, con una nota.
  const submit = () => run && guard(async () => {
    const results = run.steps.map((s) => resultOf(s, st(s.id), tiresOf(s.id), run.layout.walk))
    let r: WalkaroundRun
    try {
      r = await api.submitWalkaround(run.id, results)
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) {
        throw new ApiError(
          `${e.message} Then tap Sign & submit DVIR again: it won’t be sent twice.`, 0)
      }
      throw e
    }
    finish(r, r.already_submitted ? 'It had already been sent. Nothing was sent twice.' : '')
  }, run)

  // El error de la API va en la ActionBar, arriba de los botones (spec §5.10).
  const errorNotice = problem ? <Notice tone="urgent">{problem.text}</Notice> : null

  // ---------- Inicio ----------
  if (phase === 'start' || !run) {
    if (!unit) {
      return (
        <Screen key="start">
          <ScreenHeader eyebrow="Inspection" title="New DVIR" />
          <EmptyState icon="fleet" title="Pick your unit first."
            actions={[{ label: 'Go to My unit', kind: 'outline', onPress: () => router.push('/') }]} />
        </Screen>
      )
    }
    return (
      <Screen key="start" footer={canInspect ? (
        <Button title="Start inspection" onPress={begin} loading={busy}
          disabled={!isDriver && (rosterLoading || !who)} />
      ) : undefined}>
        <ScreenHeader eyebrow="Inspection" title="New DVIR" />
        {notice && (
          <Notice tone={notice.tone} title={notice.title} live onDismiss={() => setNotice(null)}>
            {notice.body}
          </Notice>
        )}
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
        {isDriver && signed.data?.list ? (
          <Cell pad={0} gap={0}>
            <ListRow title="My DVIRs" leading="dvir" chevron last
              meta={signed.data.list.length
                ? `${plural(signed.data.list.length, 'DVIR')} in the last 30 days`
                : 'None in the last 30 days'}
              onPress={() => router.push('/dvirs')} />
          </Cell>
        ) : null}
        {!canInspect ? (
          <Notice title="Your role can’t start a DVIR">
            An admin can turn it on for your role on the web, in Settings › Roles &amp;
            permissions. You can still see your units.
          </Notice>
        ) : !isDriver && (rosterLoading ? (
          <LoadingState label="Loading the roster…" shape="inline" />
        ) : legacy ? (
          <Field label="Driver" value={driver} onChangeText={setDriver}
            autoCapitalize="words" textContentType="name" />
        ) : rosterDrivers && rosterDrivers.length > 0 ? (
          <DriverPicker key={unit} drivers={rosterDrivers} unit={unit} value={pick}
            onChange={(d) => setChosen({ unit, d })} />
        ) : rosterDrivers ? (
          <EmptyState icon="user" title="The roster has no drivers yet."
            body="An admin adds them on the web, in Settings › Driver roster. Then pick one here."
            actions={[{ label: 'Try again', kind: 'outline', onPress: roster.reload,
              loading: roster.loading }]} />
        ) : (
          <ErrorState message={roster.error || 'Couldn’t load the driver roster.'}
            onRetry={roster.reload} retrying={roster.loading} />
        ))}
        {errorNotice}
      </Screen>
    )
  }

  // Las llantas en Bad del mapa, en el orden del recorrido: un paso de
  // llantas marcado OK las nombra y va como defecto, sin sumar defectos.
  // La usan la revisión y la barra de avance (flagged).
  const badTires = run.layout.walk.filter((p) => run.steps.some((s) => (
    s.type === 'tires' && tiresOf(s.id)[p]?.rating === 'bad')))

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
        // en rojo solo si la fila va como defecto.
        const photos = state.photos ? plural(state.photos, 'photo') : ''
        const overBad = okOverBadTires(s, state.verdict, badTires)
        if (state.verdict === 'defect') {
          defects += 1
          lead = LEAD_DEFECT
        } else if (overBad) {
          lead = LEAD_DEFECT
        } else if (state.verdict === 'ok') {
          lead = LEAD_OK
        }
        meta = [overBad || lead.word, state.note.trim(), photos].filter(Boolean).join(' · ')
      }
      return { s, lead, meta }
    })
    // Un 400 que nombra un paso: el aviso lleva a ese paso. La barra sigue
    // con "Back" y "Sign & submit DVIR".
    const fix = problem?.step
    return (
      <Screen key="review" footer={
        <View style={sx.foot}>
          {blocked ? <Notice tone="urgent">{blocked}</Notice> : problem && (
            <Notice tone="urgent" action={fix == null ? undefined
              : { label: `Go to step ${fix + 1}`, onPress: () => setPhase(fix) }}>
              {problem.text}
            </Notice>
          )}
          <View style={sx.footRow}>
            <Button kind="outline" title="Back" onPress={() => setPhase(run.steps.length - 1)} />
            <Button title="Sign & submit DVIR" onPress={submit} loading={busy}
              disabled={!!blocked} />
          </View>
        </View>
      }>
        <ScreenHeader eyebrow={[run.unit, isDriver ? '' : run.driver, 'review'].filter(Boolean).join(' · ')}
          title="Review & sign" />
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
        {!blocked && (
          <View style={sx.cancelRow}>
            <Button kind="quiet" size="md" icon="x" title="Cancel inspection" full={false}
              onPress={() => void cancel()} loading={cancelling} disabled={busy} />
          </View>
        )}
      </Screen>
    )
  }

  // ---------- Listo ----------
  if (phase === 'done') {
    const r = result
    const n = r?.defects_created ?? 0
    const id = r?.dvir_id ?? null
    const dv = sent.data && sent.data.id === id ? sent.data : null
    // "DVIR submitted" (propuesta 5.2): número, unidad, hora, defectos y
    // odómetro. La hora y la lectura son las del DVIR; mientras no llega,
    // la hora del teléfono (envío nuevo) y la lectura que se escribió acá.
    // Es la lectura que quedó en el DVIR, no si entró al registro de
    // millas (en un reenvío, odometer_logged viene en false).
    const at = parseInstant(dv?.signed_at) ?? doneAt
    const day = at ? dayWord(at) : ''
    const read = run.steps.find((x) => x.type === 'read')
    const typed = read ? Number(st(read.id).value) : 0
    const odo = dv ? dv.odometer : typed > 0 ? typed : null
    // "Back to my unit" vuelve a la pestaña, y My unit se recarga sola al
    // volver (useRefreshOnReturn): ya trae lo que se acaba de reportar.
    // "View my DVIR" abre el detalle encima; "Back" vuelve a este final.
    return (
      <FinalScreen status={n > 0 ? 'urgent' : 'ok'} title="DVIR submitted"
        note={doneNote || undefined}
        facts={[
          ...(id ? [{ label: 'DVIR', value: `#${id}` }] : []),
          { label: 'Unit', value: r?.unit ?? run.unit },
          ...(at ? [{
            label: 'Signed', value: day === 'Today' ? clockTime(at) : `${day} ${clockTime(at)}`,
          }] : []),
          { label: 'Defects', value: n ? `${n} sent to the shop` : 'None' },
          ...(odo ? [{ label: 'Odometer', value: `${odo.toLocaleString('en-US')} mi` }] : []),
        ]}
        secondary={id ? {
          label: isDriver ? 'View my DVIR' : 'View DVIR',
          onPress: () => openDvir(id),
        } : undefined}
        primary={{
          label: 'Back to my unit',
          onPress: () => { reset(); router.push('/') },
        }} />
    )
  }

  // ---------- Paso ----------
  const idx = phase
  const step = run.steps[idx]
  const state = st(step.id)
  const last = idx + 1 >= run.steps.length
  // Rojo en el avance: los pasos con un defecto, con alguna llanta Bad, o
  // marcados OK sobre llantas en Bad (la misma regla que la revisión).
  const flagged = run.steps.map((x) => (x.type === 'tires'
    ? run.layout.walk.some((p) => tiresOf(x.id)[p]?.rating === 'bad')
    : st(x.id).verdict === 'defect' || !!okOverBadTires(x, st(x.id).verdict, badTires)))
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
          {/* "Cancel" (primer paso) cancela la corrida en el server, con
              confirmación; "Back" solo vuelve un paso. */}
          <Button kind="outline" title={idx > 0 ? 'Back' : 'Cancel'}
            onPress={() => (idx > 0 ? setPhase(idx - 1) : void cancel())}
            loading={cancelling} disabled={busy && idx === 0} />
          <Button kind={skip ? 'outline' : 'ink'} title={advance}
            onPress={() => next(step, idx)} loading={busy && !cancelling}
            disabled={!canAdvance(step) || cancelling} />
        </View>
      </View>
    }>
      <ProgressSteps total={run.steps.length} current={idx} flagged={flagged} />
      <ScreenHeader
        eyebrow={[run.unit, isDriver ? '' : run.driver, `step ${idx + 1} of ${run.steps.length}`]
          .filter(Boolean).join(' · ')}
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
                hint="Defects go to the shop when you sign and submit."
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

        {/* Desde el paso 2, "Back" ocupa el lugar de "Cancel": cancelar queda acá. */}
        {idx > 0 && !blocked && (
          <View style={sx.cancelRow}>
            <Button kind="quiet" size="md" icon="x" title="Cancel inspection" full={false}
              onPress={() => void cancel()} loading={cancelling} disabled={busy} />
          </View>
        )}
      </View>
    </Screen>
  )
}
