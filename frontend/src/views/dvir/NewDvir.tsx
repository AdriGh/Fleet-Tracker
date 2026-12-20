// Walkaround del driver (v2.16, elemento 02 del board — el que integra todo).
//
// El pre-trip deja de ser un formulario que se llena desde la cama: una zona
// por pantalla, foto donde el workflow la exige, OK o defecto con nota. Al
// submit el server materializa: defectos reales con las fotos re-parentadas
// (pipeline v2.14), lectura de odómetro (CPM, v2.8) y firma. Los pasos salen
// del workflow ACTIVO que el manager armó en Driver Workflows (v2.15).
//
// Mobile-first a propósito: el driver lo corre en el teléfono (input file con
// capture abre la cámara directo). En desktop funciona igual con file picker.
//
// Fase 2 de la fusión DVIR + walkaround: el walkaround es lo que produce un
// DVIR. Desde la web lo hace el personal del taller con el permiso
// dvir.inspect, por un chofer elegido del roster ("Entered by" = quien lo
// carga). Cancelar es de verdad (no hace un DVIR), el envío se puede repetir
// sin duplicar y los 400, 403 y 409 se muestran con el texto del backend.
//
// Fase 3 (4.2): es "New DVIR" y corre a pantalla completa dentro de DVIR
// (antes era la página Walkaround). Mismos pasos; textos nuevos ("Start
// inspection", "N defects will be reported to the shop", "DVIR submitted ·
// #N" con View DVIR, View defects y New DVIR) y los primitivos de la fusión
// con objetivos de 44 px. La lista "Recent walkarounds" se fue: los DVIR
// están en la pestaña DVIRs; acá quedan las inspecciones en curso, que se
// pueden cancelar.
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  authStatus, cancelWalkaround, errorStatus, getActiveWorkflow, getWalkaround,
  listDvirRoster, listFleet, recentWalkarounds, startWalkaround, submitWalkaround,
  uploadWalkstepPhoto,
  type DvirRosterDriver, type TireRating, type UnitLayout, type WalkaroundRecent,
  type WalkaroundRun, type WalkStep,
} from '../../api'
import { notifyErr, notifyOk } from '../../toast'
import { invalidateDefectQueries, normUnit } from '../../appDefects'
import { usePerms } from '../../perms'
import { useNav } from '../../cockpit/nav'
import { serverClock, serverDay } from '../../cockpit/time'
import UnitDiagram from '../../components/UnitDiagram'
import { Btn, ConfirmDialog, Icon, PanelState, Pill } from '../../components/cockpit'
import { minTread, positionName, type TireMap } from '../../unitGeometry'
import { okOverBadTires } from './steps'
import '../../styles/dvir-f2.css'
import '../../styles/dvir-f3.css'

type StepState = {
  verdict: '' | 'ok' | 'defect'
  value: string
  note: string
  photos: number
}

// Paso 'tires' (v2.21): una calificación por posición del layout de ejes.
type TireDraft = { rating: TireRating | ''; tread: number | null; note: string }
type TireDrafts = Record<string, TireDraft>
const EMPTY_TIRE: TireDraft = { rating: '', tread: null, note: '' }
const TREAD_PRESETS = [18, 14, 10, 6, 4, 2]
const RATINGS: { id: TireRating; label: string }[] = [
  { id: 'good', label: 'Good' },
  { id: 'fair', label: 'Fair' },
  { id: 'bad', label: 'Bad' },
]

const TYPE_HINT: Record<WalkStep['type'], string> = {
  photo: 'Take a photo of this zone, then mark it.',
  check: 'Inspect and mark it. Add a photo if something looks off.',
  read: 'Enter the reading from the dash.',
  sign: 'Sign with your finger or the mouse to close the inspection.',
  tires: 'Walk the unit tire by tire: tap one on the diagram or use Next tire.',
}

// ---- Fase 2: estado de una corrida, hora del server y errores -------------

const SHORT_DAY = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', timeZone: 'UTC',
})

/** "Dec 15 · 5:29 PM": started_at es la hora del server sin zona, se muestra literal. */
function serverWhen(iso: string): string {
  const day = serverDay(iso)
  const clock = serverClock(iso)
  if (!day) return ''
  const [y, m, d] = day.split('-').map(Number)
  const date = SHORT_DAY.format(new Date(Date.UTC(y, m - 1, d)))
  if (!clock) return date
  const [hh, mm] = clock.split(':').map(Number)
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${date} · ${h12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Un error de la corrida para mostrar: el texto del backend y qué se puede hacer. */
type RunProblem = {
  status: number | null
  message: string
  /** Índice en run.steps del paso que falló (400 "Step N …"), o -1. */
  stepIdx: number
}

function problemOf(e: unknown, run: WalkaroundRun | null): RunProblem {
  const status = errorStatus(e)
  const raw = e instanceof Error ? e.message : ''
  // Sin status: la red (fetch rechazado) o algo que no vino de la API.
  const message = status == null
    ? "Couldn't reach the server."
    : raw || `Error ${status}`
  const m = status === 400 ? /^Step (\d+)\b/.exec(raw) : null
  const stepIdx = m && run
    ? run.steps.findIndex((s) => s.pos === Number(m[1]) - 1)
    : -1
  return { status, message, stepIdx }
}

/** Una corrida que ya no se puede enviar ni cancelar (cerrada, de otra persona o borrada). */
const isFinal = (p: RunProblem | null) =>
  p != null && (p.status === 403 || p.status === 404 || p.status === 409)

/** El DVIR de esta corrida existe pero no es suyo: no se reintenta, lo mira un admin. */
const isStrayDvir = (p: RunProblem | null) =>
  p?.status === 409 && /already has a DVIR/i.test(p.message)

function problemHint(p: RunProblem, action: 'start' | 'submit' | 'cancel' | 'photo'): string {
  if (p.status == null || p.status >= 500) {
    return action === 'submit'
      ? "Check the connection and try again. Sending it again won't make a second DVIR."
      : 'Check the connection and try again.'
  }
  if (p.status === 400) return action === 'submit' ? 'Fix that step, then submit again.' : ''
  if (isStrayDvir(p)) return "Don't send it again. Ask an admin to check this inspection."
  // 403 del permiso ("Your role (…) can't do this"); el de la corrida de otra
  // persona ya dice quién puede.
  if (p.status === 403) {
    return /your role/i.test(p.message)
      ? 'Ask an admin for the “Do DVIRs for a driver” permission.' : ''
  }
  if (p.status === 404) return 'Start a new DVIR.'
  // 409: ya enviada, cancelada o abandonada.
  return action === 'cancel' && /already submitted/i.test(p.message)
    ? 'It already made its DVIR: there is nothing to cancel.'
    : 'Start a new DVIR.'
}

/** El aviso de un error, con lo que se puede hacer (role="alert": lo lee el lector). */
function ProblemAlert({ problem, action, children }: {
  problem: RunProblem
  action: 'start' | 'submit' | 'cancel' | 'photo'
  children?: React.ReactNode
}) {
  const hint = problemHint(problem, action)
  return (
    <div className="dvr-alert" role="alert">
      <p className="dvr-alert-msg">{problem.message}</p>
      {hint && <p className="dvr-alert-hint">{hint}</p>}
      {children && <div className="dvr-alert-actions">{children}</div>}
    </div>
  )
}

function tireCounts(walk: string[], drafts: TireDrafts) {
  const rated = walk.filter((p) => drafts[p]?.rating)
  return {
    rated: rated.length,
    bad: rated.filter((p) => drafts[p].rating === 'bad').length,
    fair: rated.filter((p) => drafts[p].rating === 'fair').length,
  }
}

// ---- Mapa de llantas: diagrama + posición actual + calificación ----------
function TireStep({ layout, drafts, cursor, onCursor, onPatch, onRestGood }: {
  layout: UnitLayout
  drafts: TireDrafts
  cursor: string
  onCursor: (pos: string) => void
  onPatch: (pos: string, p: Partial<TireDraft>) => void
  onRestGood: () => void
}) {
  const walk = layout.walk
  const cur = walk.includes(cursor) ? cursor : walk[0]
  const idx = walk.indexOf(cur)
  const d = drafts[cur] ?? EMPTY_TIRE
  const min = minTread(cur)
  const below = d.tread != null && d.tread < min
  const { rated } = tireCounts(walk, drafts)
  const map: TireMap = {}
  for (const p of walk) {
    const t = drafts[p]
    if (t?.rating) map[p] = { rating: t.rating, tread: t.tread }
  }
  // Banda bajo el mínimo legal = fuera de servicio: queda 'bad' (el server
  // aplica la misma regla, esto solo lo hace visible al instante).
  const setTread = (n: number | null) => onPatch(cur, n != null && n < min
    ? { tread: n, rating: 'bad' } : { tread: n })

  return (
    <div className="wk-tires">
      <div className="wk-tires-head">
        <span>{layout.label}</span>
        <b>{rated}/{walk.length} rated</b>
      </div>
      {/* El diagrama se toca con el dedo o el mouse; el teclado y el lector
          usan los botones de posición de abajo (44 px), el control
          equivalente: las llantas del dibujo miden 22 px. */}
      <UnitDiagram layout={layout} tires={map} selected={cur} onSelect={onCursor}
        keyboard={false} />
      <div className="wk-tire-chips" role="group" aria-label="Tire positions">
        {walk.map((p) => {
          const rating = drafts[p]?.rating
          return (
            <button key={p} type="button" aria-pressed={p === cur}
              aria-label={`${p}: ${rating ? RATINGS.find((r) => r.id === rating)?.label : 'not rated'}`}
              className={`wk-tire-chip ${p === cur ? 'sel' : ''}`}
              onClick={() => onCursor(p)}>
              {p}
              <i className={`dot ${rating ? `t-${rating}` : ''}`} aria-hidden="true" />
            </button>
          )
        })}
      </div>
      <div className="wk-tire-card">
        <div className="wk-tire-title">
          <strong>{cur}</strong>
          <span>{positionName(cur)}</span>
        </div>
        <span className="wk-tire-sub">Tire condition</span>
        <div className="wk-rate" role="radiogroup" aria-label={`Condition of ${cur}`}>
          {RATINGS.map((r) => (
            <button key={r.id} type="button" role="radio"
              aria-checked={d.rating === r.id}
              disabled={below && r.id !== 'bad'}
              className={`wk-rate-btn r-${r.id} ${d.rating === r.id ? 'sel' : ''}`}
              onClick={() => onPatch(cur, { rating: r.id })}>
              {r.label}
            </button>
          ))}
        </div>
        <span className="wk-tire-sub">
          Tread depth (32nds) · optional
          {d.tread != null ? ` — ${d.tread}/32"` : ''}
        </span>
        <div className="wk-tread" role="group" aria-label={`Tread depth of ${cur}`}>
          {TREAD_PRESETS.map((n) => (
            <button key={n} type="button" aria-pressed={d.tread === n}
              className={`wk-tread-chip ${d.tread === n ? 'sel' : ''}`}
              onClick={() => setTread(d.tread === n ? null : n)}>
              {n}/32"
            </button>
          ))}
          <input type="number" inputMode="numeric" min={0} max={32}
            aria-label={`Tread depth of ${cur} in 32nds of an inch`}
            placeholder="32nds" value={d.tread ?? ''}
            onChange={(e) => {
              const v = e.target.value
              setTread(v === '' ? null : Math.max(0, Math.min(32, Math.round(Number(v)))))
            }} />
        </div>
        {below && (
          <p className="wk-tire-warn">
            Below the DOT minimum ({min}/32" for this tire): rated Bad.
          </p>
        )}
        {(d.rating === 'fair' || d.rating === 'bad') && (
          <input className="wk-note" value={d.note}
            aria-label={`What did you see on ${cur}? (optional)`}
            placeholder="What did you see? (optional)"
            onChange={(e) => onPatch(cur, { note: e.target.value })} />
        )}
      </div>
      <div className="wk-tire-nav">
        <Btn disabled={idx <= 0} aria-label="Previous tire"
          onClick={() => onCursor(walk[idx - 1])}>‹ Prev</Btn>
        <Btn kind="quiet" onClick={onRestGood} disabled={rated === walk.length}
          title="Rates every tire you haven't touched as Good">
          Mark the rest good
        </Btn>
        <Btn disabled={idx >= walk.length - 1} aria-label="Next tire"
          onClick={() => onCursor(walk[idx + 1])}>Next ›</Btn>
      </div>
    </div>
  )
}

// ---- Chofer del roster (D8): por quién se hace el DVIR --------------------
// Mismo campo de siempre (puente de estilo, como Unit), ahora una lista
// cerrada: el roster del taller, sin datos de contacto. Los choferes con la
// unidad elegida asignada van primero.
const driverLabel = (d: DvirRosterDriver) =>
  d.company ? `${d.name} · ${d.company}` : d.name

function DriverPicker({
  id, unit, roster, onUnit, loading, failed, value, onChange, onRetry,
  onOpenSettings,
}: {
  id: string
  unit: string
  roster: DvirRosterDriver[]
  onUnit: DvirRosterDriver[]
  loading: boolean
  failed: boolean
  value: string
  onChange: (name: string) => void
  onRetry: () => void
  onOpenSettings: () => void
}) {
  const empty = !loading && !failed && roster.length === 0
  const options = (list: DvirRosterDriver[], prefix: string) => list.map((d, i) => (
    <option key={`${prefix}${i}`} value={d.name}>{driverLabel(d)}</option>
  ))
  return (
    <>
      {/* aria-labelledby: el nombre es "Driver" solo (con el <label> que
          envuelve, el lector sumaba la opción elegida al nombre). */}
      <label className="wk-field" htmlFor={id}>
        <span id={`${id}-label`}>Driver</span>
        <select id={id} value={value} disabled={loading || failed || empty}
          aria-labelledby={`${id}-label`} aria-describedby={`${id}-help`}
          onChange={(e) => onChange(e.target.value)}>
          <option value="">
            {loading ? 'Loading the roster…' : 'Pick a driver from the roster…'}
          </option>
          {onUnit.length > 0 ? (
            <>
              <optgroup label={`Assigned to ${unit}`}>{options(onUnit, 'u')}</optgroup>
              <optgroup label="All drivers">{options(roster, 'a')}</optgroup>
            </>
          ) : options(roster, 'a')}
        </select>
      </label>
      <p className="dvr-field-help" id={`${id}-help`}>
        The DVIR goes under this driver&rsquo;s name. You show as the person
        who entered it.
      </p>
      {failed && (
        <div className="dvr-alert" role="alert">
          <p className="dvr-alert-msg">Couldn&rsquo;t load the driver roster.</p>
          <div className="dvr-alert-actions">
            <Btn size="sm" className="dvr-t44" icon={<Icon name="refresh" size={16} />}
              onClick={onRetry}>
              Try again
            </Btn>
          </div>
        </div>
      )}
      {empty && (
        <div className="dvr-note">
          <Icon name="driver" size={18} />
          <div className="dvr-note-body">
            <p>
              The roster has no drivers yet. Add them in Settings, under
              Driver roster, and pick one here.
            </p>
            <div>
              <Btn size="sm" className="dvr-t44" onClick={onOpenSettings}>
                Open Settings
              </Btn>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ---- Firma: canvas con pointer events (dedo y mouse) ----------------------
// Los trazos viven en el estado de la página (por paso): al volver al paso
// la firma se redibuja, y lo que se sube sale de los trazos, nunca de un
// canvas en blanco.
type Stroke = { x: number; y: number }[]
const SIGN_W = 640
const SIGN_H = 240

function paintSignature(c: HTMLCanvasElement, strokes: Stroke[]) {
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.lineWidth = 3.5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#18181b'
  for (const line of strokes) {
    if (line.length === 0) continue
    ctx.beginPath()
    ctx.moveTo(line[0].x, line[0].y)
    for (const p of line.slice(1)) ctx.lineTo(p.x, p.y)
    ctx.stroke()
  }
}

/** Hay firma: al menos un trazo (un toque suelto no cuenta). */
const isSigned = (strokes: Stroke[] | undefined) =>
  (strokes ?? []).some((line) => line.length > 1)

async function signatureBlob(strokes: Stroke[]): Promise<Blob | null> {
  const c = document.createElement('canvas')
  c.width = SIGN_W
  c.height = SIGN_H
  paintSignature(c, strokes)
  return new Promise((res) => c.toBlob(res, 'image/png'))
}

function SignPad({ strokes, onStrokes, describedBy }: {
  strokes: Stroke[]
  onStrokes: (strokes: Stroke[]) => void
  describedBy: string
}) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const line = useRef<Stroke | null>(null)
  useEffect(() => {
    if (ref.current) paintSignature(ref.current, strokes)
  }, [strokes])
  const pos = (e: React.PointerEvent, c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect()
    return { x: (e.clientX - r.left) * (c.width / r.width),
             y: (e.clientY - r.top) * (c.height / r.height) }
  }
  const end = () => {
    if (line.current) onStrokes([...strokes, line.current])
    line.current = null
  }
  return (
    <canvas
      ref={ref}
      className="wk-signpad"
      width={SIGN_W} height={SIGN_H}
      role="img"
      aria-label={isSigned(strokes) ? 'Signature pad, signed' : 'Signature pad, empty'}
      aria-describedby={describedBy}
      onPointerDown={(e) => {
        const c = ref.current
        if (!c) return
        c.setPointerCapture(e.pointerId)
        line.current = [pos(e, c)]
      }}
      onPointerMove={(e) => {
        const c = ref.current
        if (!c || !line.current) return
        const p = pos(e, c)
        const prev = line.current[line.current.length - 1]
        line.current.push(p)
        const ctx = c.getContext('2d')
        if (!ctx) return
        ctx.lineWidth = 3.5
        ctx.lineCap = 'round'
        ctx.strokeStyle = '#18181b'
        ctx.beginPath()
        ctx.moveTo(prev.x, prev.y)
        ctx.lineTo(p.x, p.y)
        ctx.stroke()
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  )
}

export default function NewDvir({ onExit, onShowForm }: {
  /** Vuelve a la página DVIR (pestaña DVIRs). */
  onExit: () => void
  /** Abre la pestaña Form (el editor del formulario). */
  onShowForm: () => void
}) {
  const qc = useQueryClient()
  const { navigate, openDvir, setLeaveGuard } = useNav()
  // Fase: 'start' | índice de paso | 'review' | 'done'
  const [phase, setPhase] = useState<'start' | number | 'review' | 'done'>('start')
  const [run, setRun] = useState<WalkaroundRun | null>(null)
  const [states, setStates] = useState<Record<number, StepState>>({})
  // Paso 'tires': calificaciones por posición y llanta actual, por paso.
  const [tireDrafts, setTireDrafts] = useState<Record<number, TireDrafts>>({})
  const [tireCursor, setTireCursor] = useState<Record<number, string>>({})
  const [result, setResult] = useState<WalkaroundRun | null>(null)
  const [unit, setUnit] = useState('')
  // D8: el chofer se elige del roster; el nombre viaja tal cual vino.
  const [driverName, setDriverName] = useState('')
  const [busy, setBusy] = useState(false)
  // Firma: los trazos por paso y los que ya subieron (los mismos = no se
  // vuelve a subir; otros = se firmó de nuevo).
  const [sigStrokes, setSigStrokes] = useState<Record<number, Stroke[]>>({})
  const [sigSent, setSigSent] = useState<Record<number, Stroke[]>>({})
  const [startProblem, setStartProblem] = useState<RunProblem | null>(null)
  const [runProblem, setRunProblem] = useState<{
    p: RunProblem; action: 'submit' | 'cancel' | 'photo'
  } | null>(null)
  const [cancelTarget, setCancelTarget] = useState<{
    id: number; unit: string; driver: string; current: boolean
  } | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const headRef = useRef<HTMLHeadingElement | null>(null)
  const recentHeadRef = useRef<HTMLHeadingElement | null>(null)
  // El foco va al título de cada pantalla nueva (paso, revisión, final o el
  // inicio tras cancelar): el botón que se tocó ya no existe. No al montar.
  const shownPhase = useRef(phase)
  const uid = useId()
  useEffect(() => {
    if (shownPhase.current === phase) return
    shownPhase.current = phase
    headRef.current?.focus()
  }, [phase])

  // A mitad de una corrida (un paso o la revisión), salir pregunta primero:
  // el menú, el buscador, el perfil de una unidad o cerrar la pestaña. La
  // corrida queda "In progress" y no se puede seguir desde la web. Una
  // corrida cerrada (enviada, cancelada o de otro) ya no pregunta: no queda
  // nada por enviar.
  const runClosed = isFinal(runProblem?.p ?? null)
  const inRun = run != null && phase !== 'start' && phase !== 'done' && !runClosed
  const runUnit = run?.unit ?? ''
  useEffect(() => {
    if (!inRun) return
    setLeaveGuard({
      title: 'Leave without submitting?',
      body: `The inspection of unit ${runUnit} isn’t submitted, so it isn’t a DVIR. `
        + 'It stays under “In progress” and can’t be finished from here.',
      confirmLabel: 'Leave without submitting',
      cancelLabel: 'Stay',
    })
    return () => setLeaveGuard(null)
  }, [inRun, runUnit, setLeaveGuard])

  // dvir.inspect (D8): arrancar, subir fotos, enviar y cancelar. Sin él (el
  // viewer) la pantalla solo muestra el formulario activo y las abiertas.
  const { can } = usePerms()
  const canInspect = can('dvir.inspect')
  // Quién carga el DVIR ("Entered by"): la misma consulta (y caché) que App.
  const meQ = useQuery({
    queryKey: ['auth-status'], queryFn: authStatus, staleTime: 5 * 60_000,
  })
  const me = meQ.data?.user ?? null

  const fleetQ = useQuery({ queryKey: ['fleet'], queryFn: listFleet })
  const canEditForm = can('settings.manage')
  const wfQ = useQuery({ queryKey: ['workflow-active'], queryFn: getActiveWorkflow })
  // Sin caché "fresca": al volver al inicio se pide de nuevo (un chofer
  // agregado o quitado del roster se ve enseguida).
  const rosterQ = useQuery({
    queryKey: ['dvir-roster'], queryFn: listDvirRoster,
    enabled: canInspect && phase === 'start', staleTime: 0,
  })
  // Las últimas corridas, para la sección "In progress" (las abiertas; las
  // canceladas y abandonadas no hicieron DVIR y no vienen).
  const recentQ = useQuery({
    queryKey: ['walkarounds-recent', 'open'],
    queryFn: () => recentWalkarounds(false),
    enabled: phase === 'start',
  })

  const units = useMemo(
    () => (fleetQ.data ?? []).filter((u) => !u.archived),
    [fleetQ.data])
  const roster = rosterQ.data ?? []
  // Los choferes que tienen asignada la unidad elegida van primero.
  const onUnit = useMemo(() => {
    const key = normUnit(unit)
    if (!key) return []
    return (rosterQ.data ?? []).filter((d) =>
      normUnit(d.truck) === key || normUnit(d.trailer) === key)
  }, [rosterQ.data, unit])
  // Un chofer que ya no está en el roster (se volvió a pedir tras un 400)
  // deja de contar como elegido.
  const pickedDriver = driverName && rosterQ.data
    && !rosterQ.data.some((d) => d.name === driverName) ? '' : driverName

  const st = (id: number): StepState =>
    states[id] ?? { verdict: '', value: '', note: '', photos: 0 }
  const patch = (id: number, p: Partial<StepState>) =>
    setStates((s) => ({ ...s, [id]: { ...st(id), ...p } }))
  const tiresOf = (id: number): TireDrafts => tireDrafts[id] ?? {}
  const patchTire = (id: number, pos: string, p: Partial<TireDraft>) =>
    setTireDrafts((all) => ({
      ...all,
      [id]: { ...all[id], [pos]: { ...EMPTY_TIRE, ...all[id]?.[pos], ...p } },
    }))
  const restGood = (id: number) => setTireDrafts((all) => {
    const cur = { ...all[id] }
    for (const p of run?.layout.walk ?? []) {
      if (!cur[p]?.rating) cur[p] = { ...EMPTY_TIRE, ...cur[p], rating: 'good' }
    }
    return { ...all, [id]: cur }
  })

  async function begin() {
    const info = units.find((u) => u.unit === unit)
    setBusy(true)
    setStartProblem(null)
    try {
      // Pistas del fleet para el layout de ejes por defecto de la unidad. El
      // chofer va como roster_name (manda) y como driver (lo lee un backend
      // de antes).
      const r = await startWalkaround(unit, pickedDriver, info?.company ?? '', {
        kind: info?.kind, unit_type: info?.unit_type, subtype: info?.subtype,
      }, pickedDriver)
      setRun(r)
      setStates({})
      setTireDrafts({})
      setTireCursor({})
      setSigStrokes({})
      setSigSent({})
      setRunProblem(null)
      setCancelTarget(null)
      setPhase(0)
      // La lista de recientes ya tiene esta corrida (en curso).
      qc.invalidateQueries({ queryKey: ['walkarounds-recent'] })
    } catch (e) {
      setStartProblem(problemOf(e, null))
      // Un 400 del chofer ("Pick a driver from the shop's roster."): el
      // roster cambió desde que se cargó; se vuelve a pedir.
      if (errorStatus(e) === 400) void rosterQ.refetch()
    } finally {
      setBusy(false)
    }
  }

  function backToStart() {
    setRun(null)
    setResult(null)
    setRunProblem(null)
    setCancelTarget(null)
    setPhase('start')
    qc.invalidateQueries({ queryKey: ['walkarounds-recent'] })
  }

  /** Las fotos de cada paso como las cuenta el server (tras un 400 del
   * envío): una firma que no llegó se borra del pad y hay que volver a
   * firmar, como en la app. */
  async function syncCounts(r: WalkaroundRun) {
    let fresh: WalkaroundRun
    try {
      fresh = await getWalkaround(r.id)
    } catch {
      return
    }
    const lost = fresh.steps
      .filter((s) => s.type === 'sign' && s.photos === 0 && st(s.id).photos > 0)
      .map((s) => s.id)
    setStates((all) => {
      const out = { ...all }
      for (const s of fresh.steps) {
        const cur = all[s.id] ?? { verdict: '', value: '', note: '', photos: 0 }
        if (typeof s.photos === 'number' && s.photos !== cur.photos) {
          out[s.id] = { ...cur, photos: s.photos }
        }
      }
      return out
    })
    if (lost.length) {
      const drop = (all: Record<number, Stroke[]>) => {
        const out = { ...all }
        for (const id of lost) delete out[id]
        return out
      }
      setSigStrokes(drop)
      setSigSent(drop)
    }
  }

  // Una foto o la firma que el backend rechaza porque la corrida ya está
  // cerrada (409), es de otra persona (403) o no existe (404) se avisa en
  // la pantalla; lo demás (la red, un archivo malo) va en un toast.
  function photoFailed(e: unknown, title: string) {
    const p = problemOf(e, run)
    if (isFinal(p)) setRunProblem({ p, action: 'photo' })
    else notifyErr(title, e)
  }

  async function addPhoto(step: WalkStep, file: File | undefined) {
    if (!file || busy) return
    setBusy(true)
    try {
      await uploadWalkstepPhoto(step.id, file)
      patch(step.id, { photos: st(step.id).photos + 1 })
    } catch (e) {
      photoFailed(e, "Couldn't upload the photo")
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // La firma se sube al pasar de paso (no en cada trazo), desde los trazos.
  // Si ya subió esa misma firma no se sube otra vez; firmada de nuevo, sí.
  async function uploadSignature(step: WalkStep): Promise<boolean> {
    const strokes = sigStrokes[step.id]
    if (!isSigned(strokes)) return st(step.id).photos > 0
    if (strokes === sigSent[step.id] && st(step.id).photos > 0) return true
    const blob = await signatureBlob(strokes!)
    if (!blob) return false
    await uploadWalkstepPhoto(step.id, blob, 'signature.png')
    patch(step.id, { photos: st(step.id).photos + 1 })
    setSigSent((all) => ({ ...all, [step.id]: strokes! }))
    return true
  }

  function canAdvance(step: WalkStep): boolean {
    const s = st(step.id)
    if (step.type === 'tires') {
      const walk = run?.layout.walk ?? []
      return !step.required
        || tireCounts(walk, tiresOf(step.id)).rated === walk.length
    }
    if (step.type === 'photo' && step.required && s.photos === 0) return false
    if ((step.type === 'photo' || step.type === 'check') && step.required
      && s.verdict === '') return false
    if (s.verdict === 'defect' && !s.note.trim()) return false
    if (step.type === 'read' && step.required
      && !(Number(s.value) > 0)) return false
    if (step.type === 'sign' && step.required
      && !isSigned(sigStrokes[step.id]) && s.photos === 0) return false
    return true
  }

  async function next(step: WalkStep, idx: number) {
    if (step.type === 'sign') {
      setBusy(true)
      try {
        const ok = await uploadSignature(step)
        if (!ok && step.required) {
          notifyErr('Signature is missing', new Error('sign first'))
          return
        }
      } catch (e) {
        photoFailed(e, "Couldn't save the signature")
        return
      } finally {
        setBusy(false)
      }
    }
    setPhase(idx + 1 >= run!.steps.length ? 'review' : idx + 1)
  }

  async function doSubmit() {
    if (!run) return
    setBusy(true)
    setRunProblem(null)
    try {
      const out = await submitWalkaround(run.id, run.steps.map((s) => {
        if (s.type === 'tires') {
          const drafts = tiresOf(s.id)
          return {
            step_id: s.id,
            tires: run.layout.walk
              .filter((p) => drafts[p]?.rating)
              .map((p) => ({
                pos: p, rating: drafts[p].rating as TireRating,
                tread: drafts[p].tread, note: drafts[p].note,
              })),
          }
        }
        // El veredicto solo cuenta en los pasos de foto y de chequeo: la
        // firma y la lectura no lo llevan.
        const inspect = s.type === 'check' || s.type === 'photo'
        return {
          step_id: s.id,
          ...(inspect ? { verdict: st(s.id).verdict } : {}),
          value: st(s.id).value,
          note: st(s.id).note,
        }
      }))
      setResult(out)
      setCancelTarget(null)
      setPhase('done')
      // Un reenvío (la primera respuesta se perdió) devuelve el mismo DVIR.
      if (out.already_submitted) {
        notifyOk('Already submitted',
          out.dvir_id != null ? `Same DVIR #${out.dvir_id}: nothing was saved twice.` : undefined)
      } else {
        notifyOk(out.dvir_id != null ? `DVIR #${out.dvir_id} submitted` : 'DVIR submitted',
          out.defects_created > 0
            ? `${plural(out.defects_created, 'defect')} reported` : 'No defects')
      }
      qc.invalidateQueries({ queryKey: ['walkarounds-recent'] })
      qc.invalidateQueries({ queryKey: ['unit-odometer', run.unit] })
      // El primer DVIR completa "Do your first DVIR" del onboarding.
      qc.invalidateQueries({ queryKey: ['setup-status'] })
      // El DVIR nuevo entra en la lista DVIRs y sus defectos en Defects, el
      // perfil, el cajón, Fleet y el Dashboard (4.2: open-defects,
      // defect-stats, db-defects, unit-open-defects, unit-tires, fleet y
      // dvirs): todo eso se refresca.
      void invalidateDefectQueries(qc)
    } catch (e) {
      setRunProblem({ p: problemOf(e, run), action: 'submit' })
      // Un 400 ("Step N …: signature is missing."): los conteos de la
      // pantalla pueden estar viejos; se leen del server.
      if (errorStatus(e) === 400) await syncCounts(run)
    } finally {
      setBusy(false)
    }
  }

  // Cancelar no hace un DVIR y no se deshace. La corrida en curso o una
  // abierta de la lista (solo las de quien mira: el backend da 403 si no).
  async function doCancel() {
    const t = cancelTarget
    if (!t) return
    // La corrida sigue en pantalla (paso o revisión): su error va en el aviso
    // de la corrida. Si no, en un toast.
    const onScreen = t.current && run?.id === t.id && phase !== 'start' && phase !== 'done'
    try {
      await cancelWalkaround(t.id)
      notifyOk('Inspection cancelled', `Unit ${t.unit} · it made no DVIR.`)
      if (onScreen) {
        backToStart()
      } else {
        // La fila pierde su "Cancel": el foco va al título de la lista.
        await qc.invalidateQueries({ queryKey: ['walkarounds-recent'] })
        recentHeadRef.current?.focus()
      }
    } catch (e) {
      if (onScreen) {
        setRunProblem({ p: problemOf(e, run), action: 'cancel' })
      } else {
        notifyErr("Couldn't cancel the inspection", e)
        qc.invalidateQueries({ queryKey: ['walkarounds-recent'] })
      }
    } finally {
      setCancelTarget(null)
    }
  }

  // Con un envío o una subida en curso no se cancela (el diálogo quedaría
  // abierto sobre una corrida que ya se envió).
  const askCancelRun = () => !busy && run && setCancelTarget({
    id: run.id, unit: run.unit, driver: run.driver, current: true,
  })
  const canCancelRecent = (r: WalkaroundRecent) =>
    canInspect && r.status === 'in_progress' && me != null && r.user_id === me.id

  const cancelDialog = (
    <ConfirmDialog
      open={cancelTarget != null}
      className="dvx-modal"
      title="Cancel this inspection?"
      body={cancelTarget && (
        <>
          <p className="dvr-what">
            Unit <b>{cancelTarget.unit}</b> · {cancelTarget.driver}
          </p>
          <p className="dvr-what">
            It won&rsquo;t make a DVIR, no defects go to the shop and it
            can&rsquo;t be reopened. To inspect this unit again, start a new
            DVIR.
          </p>
        </>
      )}
      confirmLabel="Cancel inspection"
      cancelLabel="Keep it"
      tone="danger"
      onConfirm={doCancel}
      onCancel={() => setCancelTarget(null)}
    />
  )

  // Aviso del último error de la corrida, con sus salidas.
  const runAlert = runProblem && (
    <ProblemAlert problem={runProblem.p} action={runProblem.action}>
      {runProblem.p.stepIdx >= 0 && (
        <Btn size="sm" className="dvr-t44" onClick={() => {
          setRunProblem(null)
          setPhase(runProblem.p.stepIdx)
        }}>
          Go to step {runProblem.p.stepIdx + 1}
        </Btn>
      )}
      {isFinal(runProblem.p) && (
        <Btn size="sm" className="dvr-t44" onClick={backToStart}>
          {isStrayDvir(runProblem.p) ? 'Back to start' : 'Start over'}
        </Btn>
      )}
    </ProblemAlert>
  )

  // Quién carga el DVIR, como lo muestra la pantalla.
  const meName = me?.name || me?.username || ''

  // ---------- Pantalla de inicio ----------
  if (phase === 'start') {
    const wf = wfQ.data
    // Las corridas abiertas (de cualquiera; cancela solo quien la arrancó).
    // Los DVIR enviados están en la pestaña DVIRs.
    const open = (recentQ.data ?? []).filter((r) => r.status === 'in_progress')
    return (
      <div className="page page-wide fx-page dvx dvx-new">
        <div className="dvx-new-bar">
          <Btn kind="quiet" icon={<Icon name="chevronsLeft" size={18} />} onClick={onExit}>
            Back to DVIRs
          </Btn>
        </div>
        <div className="dvx-new-col">
          <header className="dvx-new-head">
            <h1 ref={headRef} tabIndex={-1} className="fx-h1">New DVIR</h1>
            <p className="fx-sub">
              Inspect a unit for a driver, one step per screen. Defects go to
              the shop with their photos.
            </p>
          </header>
          <div className="ck-panel dvx-new-card">
            {wfQ.isPending ? (
              <PanelState status="loading" what="the form" rows={3} />
            ) : wfQ.isError ? (
              <PanelState status="error" what="the form" error={wfQ.error}
                onRetry={() => wfQ.refetch()} />
            ) : wf ? (
              <>
                <div className="dvx-form-row">
                  <span className="dvx-form-label">Form</span>
                  <span className="dvx-form-name">{wf.name}</span>
                  <span className="dvx-form-meta">{plural(wf.steps.length, 'step')}</span>
                  {/* Cambiar el formulario es de admin (el backend da 403 al resto). */}
                  {canEditForm && (
                    <Btn kind="quiet" icon={<Icon name="pencil" size={16} />}
                      onClick={onShowForm} aria-label={`Edit the form ${wf.name}`}>
                      Edit form
                    </Btn>
                  )}
                </div>
                {canInspect ? (
                  <div className="dvx-new-fields">
                    <div className="fx-field">
                      <label className="fx-field-label" htmlFor={`${uid}-unit`}>Unit</label>
                      <select id={`${uid}-unit`} className="fx-select" value={unit}
                        disabled={fleetQ.isPending || fleetQ.isError}
                        onChange={(e) => {
                          setUnit(e.target.value)
                          setStartProblem(null)
                        }}>
                        <option value="">
                          {fleetQ.isPending ? 'Loading the fleet…' : 'Pick a unit…'}
                        </option>
                        {units.map((u) => (
                          <option key={u.id} value={u.unit}>
                            {u.unit} · {[u.make, u.model].filter(Boolean).join(' ') || u.unit_type}
                          </option>
                        ))}
                      </select>
                    </div>
                    {fleetQ.isError && (
                      <div className="dvr-alert" role="alert">
                        <p className="dvr-alert-msg">Couldn&rsquo;t load the fleet.</p>
                        <div className="dvr-alert-actions">
                          <Btn size="sm" className="dvr-t44" icon={<Icon name="refresh" size={16} />}
                            onClick={() => fleetQ.refetch()}>
                            Try again
                          </Btn>
                        </div>
                      </div>
                    )}
                    <DriverPicker
                      id={`${uid}-driver`}
                      unit={unit}
                      roster={roster}
                      onUnit={onUnit}
                      loading={rosterQ.isPending}
                      failed={rosterQ.isError}
                      value={pickedDriver}
                      onRetry={() => rosterQ.refetch()}
                      onOpenSettings={() => navigate('settings')}
                      onChange={(name) => {
                        setDriverName(name)
                        setStartProblem(null)
                      }}
                    />
                    <p className="dvr-entered">
                      <span className="dvr-entered-label">Entered by</span>
                      <b>{meName || 'You'}</b>
                      <span>(you)</span>
                    </p>
                    <Btn kind="ink" className="dvx-startbtn" disabled={!unit || !pickedDriver}
                      loading={busy} onClick={begin} icon={<Icon name="arrowRight" size={18} />}>
                      {busy ? 'Starting…' : 'Start inspection'}
                    </Btn>
                    {startProblem && (
                      <ProblemAlert problem={startProblem} action="start" />
                    )}
                  </div>
                ) : (
                  <div className="dvr-note">
                    <Icon name="lock" size={18} />
                    <p>
                      Your role can see DVIRs but can&rsquo;t do one. Doing a
                      DVIR for a driver needs the <b>Do DVIRs for a driver</b>{' '}
                      permission: an admin turns it on in Settings, under Roles
                      &amp; permissions.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="fx-empty dvx-empty">
                <p className="fx-empty-title">No active form</p>
                <p className="fx-empty-body">
                  {canEditForm
                    ? 'A DVIR follows the active form. Set one up in the Form tab.'
                    : 'A DVIR follows the active form. Ask an admin to set one up in DVIR → Form.'}
                </p>
                {canEditForm && (
                  <div className="dvx-empty-actions">
                    <Btn kind="ink" onClick={onShowForm}>Set up the form</Btn>
                  </div>
                )}
              </div>
            )}
          </div>

          {recentQ.isError && !recentQ.data && (
            <section className="ck-panel dvx-open" aria-labelledby={`${uid}-open`}>
              <div className="ck-panel-head">
                <h2 className="ck-h2" id={`${uid}-open`}>In progress</h2>
              </div>
              <div className="ck-panel-body">
                <PanelState status="error" what="the inspections in progress"
                  error={recentQ.error} onRetry={() => recentQ.refetch()} />
              </div>
            </section>
          )}
          {open.length > 0 && (
            <section className="ck-panel dvx-open" aria-labelledby={`${uid}-open`}>
              <div className="ck-panel-head">
                <h2 className="ck-h2" id={`${uid}-open`} ref={recentHeadRef} tabIndex={-1}>
                  In progress
                </h2>
                <p className="dvx-head-sub">
                  Started and not submitted: no DVIR yet. After 24 hours they&rsquo;re
                  abandoned.
                </p>
              </div>
              <ul className="dvr-recent dvx-open-list">
                {open.map((r) => (
                  <li key={r.id} className="dvr-recent-row">
                    <div className="dvr-recent-main">
                      <p className="dvr-recent-what">
                        <b>{r.unit}</b> {r.driver}
                      </p>
                      <span className="dvr-recent-meta">
                        <span>Started {serverWhen(r.started_at)}</span>
                      </span>
                    </div>
                    <div className="dvr-recent-side">
                      <Pill tone="info">In progress</Pill>
                      {canCancelRecent(r) && (
                        <Btn kind="quiet" size="sm" className="dvr-t44"
                          aria-label={`Cancel the inspection of unit ${r.unit}`}
                          onClick={() => setCancelTarget({
                            id: r.id, unit: r.unit, driver: r.driver, current: false,
                          })}>
                          Cancel
                        </Btn>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {cancelDialog}
      </div>
    )
  }

  if (!run) return null

  // Cabecera de la corrida: formulario, unidad, chofer y paso; "Cancel
  // inspection" mientras se pueda.
  const runTop = (extra?: string) => (
    <div className="dvr-runtop">
      <span className="wk-eyebrow">
        {/* Corta solo entre las partes (no queda "of" arriba y "6" abajo). */}
        {[run.workflow_name, `Unit ${run.unit}`, run.driver, extra].filter(Boolean).map((part, k) => (
          <Fragment key={k}>
            {k > 0 && ' · '}<span className="dvr-seg">{part}</span>
          </Fragment>
        ))}
      </span>
      {!runClosed && (
        <Btn kind="quiet" size="sm" className="dvr-t44" disabled={busy}
          icon={<Icon name="x" size={16} />} onClick={askCancelRun}>
          Cancel inspection
        </Btn>
      )}
    </div>
  )

  // ---------- Revisión ----------
  if (phase === 'review') {
    const walk = run.layout.walk
    // Cada llanta 'bad' nace como su propio defecto.
    const defectCount = run.steps.reduce((n, s) => n + (s.type === 'tires'
      ? tireCounts(walk, tiresOf(s.id)).bad
      : st(s.id).verdict === 'defect' ? 1 : 0), 0)
    // Las llantas en Bad del mapa, en el orden del recorrido: un paso de
    // llantas marcado OK las nombra y va como defecto, sin sumar defectos.
    const badTires = walk.filter((p) => run.steps.some((s) => (
      s.type === 'tires' && tiresOf(s.id)[p]?.rating === 'bad')))
    return (
      <div className="page page-wide fx-page dvx dvx-new">
        <div className="dvx-new-col">
          <div className="wk-runhead">
            {runTop('review')}
            <h1 ref={headRef} tabIndex={-1} className="fx-h1">Review &amp; sign</h1>
          </div>
          <div className="dvr-note dvr-runfor">
            <Icon name="driver" size={18} />
            <p>
              The DVIR goes under <b>{run.driver}</b>&rsquo;s name. Entered by{' '}
              <b>{meName || 'you'}</b> (you).
            </p>
          </div>
          <ul className="ck-panel dvx-review" aria-label="Steps">
            {run.steps.map((s) => {
              const state = st(s.id)
              if (s.type === 'tires') {
                const c = tireCounts(walk, tiresOf(s.id))
                const dot = c.bad ? 'defect' : c.rated === walk.length ? 'ok' : ''
                return (
                  <li key={s.id} className="wk-review-row">
                    <span className={`wk-review-dot ${dot}`} aria-hidden="true" />
                    <span className="wk-review-label">
                      {s.label}
                      {c.bad > 0 && <em> — {plural(c.bad, 'bad tire')}</em>}
                    </span>
                    <span className="wk-review-meta">
                      {c.rated}/{walk.length} rated{c.fair ? ` · ${c.fair} fair` : ''}
                    </span>
                  </li>
                )
              }
              // La firma y la lectura van en OK solo si están (antes, siempre).
              const done = s.type === 'sign' ? state.photos > 0
                : s.type === 'read' ? !!state.value : false
              const overBad = okOverBadTires(s, state.verdict, badTires)
              const dot = overBad ? 'defect' : state.verdict || (done ? 'ok' : '')
              const word = overBad
                || (state.verdict === 'ok' ? 'OK' : state.verdict === 'defect' ? 'Defect' : '')
              const meta = s.type === 'read'
                ? (state.value ? `${Number(state.value).toLocaleString('en-US')} mi` : 'Not entered')
                : s.type === 'sign' ? (state.photos > 0 ? 'Signed' : 'Not signed')
                  : [word, state.photos > 0 ? plural(state.photos, 'photo') : '']
                    .filter(Boolean).join(' · ')
              return (
                <li key={s.id} className="wk-review-row">
                  <span className={`wk-review-dot ${dot}`} aria-hidden="true" />
                  <span className="wk-review-label">
                    {s.label}
                    {state.note && <em> — {state.note}</em>}
                  </span>
                  <span className="wk-review-meta">{meta}</span>
                </li>
              )
            })}
          </ul>
          {defectCount > 0 ? (
            <p className="fx-note fx-note--warn dvx-review-note">
              {plural(defectCount, 'defect')} will be reported to the shop.
            </p>
          ) : (
            <p className="fx-note dvx-review-note">No defects: the DVIR is marked safe.</p>
          )}
          {runAlert}
          <div className="wk-foot">
            <Btn onClick={() => {
              if (!runClosed) setRunProblem(null)
              setPhase(run.steps.length - 1)
            }}>
              Back
            </Btn>
            <Btn kind="ink" disabled={runClosed} loading={busy} onClick={doSubmit}>
              {busy ? 'Submitting…' : 'Sign & submit DVIR'}
            </Btn>
          </div>
        </div>
        {cancelDialog}
      </div>
    )
  }

  // ---------- Final ----------
  if (phase === 'done') {
    const r = result!
    return (
      <div className="page page-wide fx-page dvx dvx-new">
        <div className="dvx-new-col">
          <div className="wk-done">
            <span className={`dvx-done-badge ${r.defects_created > 0 ? 'has-defects' : ''}`}
              aria-hidden="true">
              <Icon name="dvir" size={20} />
            </span>
            <h1 ref={headRef} tabIndex={-1} className="fx-h1">
              DVIR submitted{r.dvir_id != null && <span className="dvx-done-no"> · #{r.dvir_id}</span>}
            </h1>
            <p className="wk-done-sub">
              Unit {r.unit} · {r.driver}
              {r.defects_created > 0
                ? <> · <b>{plural(r.defects_created, 'defect')} reported to the shop</b></>
                : ' · no defects'}
              {r.odometer_logged ? ' · odometer logged' : ''}
            </p>
            <p className="dvr-entered">
              <span className="dvr-entered-label">Entered by</span>
              <b>{meName || 'You'}</b>
            </p>
            {r.already_submitted && (
              <div className="dvr-note dvr-done-note" role="status">
                <Icon name="dvir" size={18} />
                <p>
                  This inspection was already sent. It&rsquo;s the same DVIR
                  {r.dvir_id != null ? ` #${r.dvir_id}` : ''}: nothing was saved
                  twice.
                </p>
              </div>
            )}
            <div className="wk-done-actions">
              {r.dvir_id != null && (
                <Btn kind="ink" onClick={() => openDvir(r.dvir_id!)}>View DVIR</Btn>
              )}
              <Btn onClick={() => navigate('defectos', { kind: 'defects-unit', unit: r.unit })}>
                View defects
              </Btn>
              <Btn icon={<Icon name="plus" size={18} />} onClick={() => {
                setUnit('')
                setDriverName('')
                backToStart()
              }}>
                New DVIR
              </Btn>
              <Btn kind="quiet" icon={<Icon name="chevronsLeft" size={18} />} onClick={onExit}>
                Back to DVIRs
              </Btn>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ---------- Paso ----------
  const idx = phase as number
  const step = run.steps[idx]
  const state = st(step.id)
  const photoLabel = state.photos > 0
    ? `${plural(state.photos, 'photo')} added. Add another`
    : step.type === 'photo' ? 'Take photo (required)'
      : step.type === 'tires' ? 'Photo of a damaged tire (optional)' : 'Add photo (optional)'
  return (
    <div className="page page-wide fx-page dvx dvx-new">
      <div className="dvx-new-col">
        <div className="wk-prog" aria-hidden="true">
          {run.steps.map((_, k) => (
            <i key={k} className={k < idx ? 'done' : k === idx ? 'cur' : ''} />
          ))}
        </div>
        <div className="wk-runhead">
          {runTop(`step ${idx + 1} of ${run.steps.length}`)}
          <h1 ref={headRef} tabIndex={-1} className="fx-h1">{step.label}</h1>
          <p className="wk-hint">{TYPE_HINT[step.type]}</p>
        </div>
        {runAlert}

        {(step.type === 'photo' || step.type === 'check') && (
          <>
            <input ref={fileRef} type="file" accept="image/*" capture="environment"
              hidden onChange={(e) => addPhoto(step, e.target.files?.[0])} />
            {/* aria-disabled (no disabled): durante la subida el foco se queda acá. */}
            <button type="button"
              className={`wk-photozone ${state.photos > 0 ? 'has' : ''} ${step.type === 'check' ? 'slim' : ''}`}
              aria-disabled={busy || runClosed}
              onClick={() => { if (!busy && !runClosed) fileRef.current?.click() }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
                width="26" height="26">
                <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
                <circle cx="12" cy="13" r="3.2" />
              </svg>
              <span>{photoLabel}</span>
            </button>
            <div className="wk-verdict" role="group" aria-label="Condition">
              <button type="button" className={`ok ${state.verdict === 'ok' ? 'sel' : ''}`}
                aria-pressed={state.verdict === 'ok'}
                onClick={() => patch(step.id, { verdict: 'ok' })}>✓ OK</button>
              <button type="button" className={`bad ${state.verdict === 'defect' ? 'sel' : ''}`}
                aria-pressed={state.verdict === 'defect'}
                onClick={() => patch(step.id, { verdict: 'defect' })}>✗ Defect</button>
            </div>
            {state.verdict === 'defect' && (
              // Etiqueta visible: con el texto escrito, el placeholder ya no
              // decía que la nota es obligatoria.
              <div className="fx-field">
                <label className="fx-field-label" htmlFor={`${uid}-note-${step.id}`}>
                  What&rsquo;s wrong? (required)
                </label>
                <textarea id={`${uid}-note-${step.id}`} className="wk-note" rows={2} autoFocus
                  value={state.note}
                  onChange={(e) => patch(step.id, { note: e.target.value })} />
              </div>
            )}
          </>
        )}

        {step.type === 'tires' && (
          <>
            <TireStep layout={run.layout} drafts={tiresOf(step.id)}
              cursor={tireCursor[step.id] ?? run.layout.walk[0]}
              onCursor={(p) => setTireCursor((c) => ({ ...c, [step.id]: p }))}
              onPatch={(pos, p) => patchTire(step.id, pos, p)}
              onRestGood={() => restGood(step.id)} />
            <input ref={fileRef} type="file" accept="image/*" capture="environment"
              hidden onChange={(e) => addPhoto(step, e.target.files?.[0])} />
            <button type="button"
              className={`wk-photozone slim ${state.photos > 0 ? 'has' : ''}`}
              aria-disabled={busy || runClosed}
              onClick={() => { if (!busy && !runClosed) fileRef.current?.click() }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
                width="22" height="22">
                <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
                <circle cx="12" cy="13" r="3.2" />
              </svg>
              <span>{photoLabel}</span>
            </button>
          </>
        )}

        {step.type === 'read' && (
          <input className="wk-reading" type="number" inputMode="numeric"
            aria-label={`${step.label}, in miles`}
            placeholder="Odometer (mi)" value={state.value} autoFocus
            onChange={(e) => patch(step.id, { value: e.target.value })} />
        )}

        {step.type === 'sign' && (
          <div className="wk-signwrap">
            <SignPad strokes={sigStrokes[step.id] ?? []} describedBy={`${uid}-sign`}
              onStrokes={(x) => setSigStrokes((all) => ({ ...all, [step.id]: x }))} />
            <div className="dvr-signfoot">
              <p className="dvr-field-help" id={`${uid}-sign`} role="status">
                {isSigned(sigStrokes[step.id]) ? 'Signed.'
                  : state.photos > 0 ? 'Your signature is saved.'
                    : 'Not signed yet. Draw your signature in the box.'}
              </p>
              <Btn kind="quiet" size="sm" className="dvr-t44"
                icon={<Icon name="refresh" size={16} />}
                aria-label="Clear signature"
                disabled={!isSigned(sigStrokes[step.id]) || busy}
                onClick={() => setSigStrokes((all) => ({ ...all, [step.id]: [] }))}>
                Clear
              </Btn>
            </div>
          </div>
        )}

        <div className="wk-foot">
          {/* En el primer paso, Cancel cancela de verdad (antes solo volvía al
              inicio y la corrida quedaba abierta). */}
          {idx > 0
            ? <Btn onClick={() => setPhase(idx - 1)}>Back</Btn>
            : runClosed
              ? <Btn onClick={backToStart}>Back to start</Btn>
              : <Btn disabled={busy} onClick={askCancelRun}>Cancel</Btn>}
          <Btn kind="ink" disabled={!canAdvance(step) || runClosed} loading={busy}
            onClick={() => next(step, idx)}>
            {busy ? 'Saving…'
              : idx + 1 >= run.steps.length ? 'Review' : 'Next'}
          </Btn>
        </div>
      </div>
      {cancelDialog}
    </div>
  )
}
