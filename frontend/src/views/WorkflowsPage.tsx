import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  activateWorkflow, createWorkflow, deleteWorkflow, getWorkflow,
  listWorkflowCategories, listWorkflows, updateWorkflow,
  type Workflow, type WorkflowStepInput, type WorkflowStepType,
  type WorkflowSummary,
} from '../api'
import { notifyErr, notifyOk } from '../toast'
import { usePerms } from '../perms'
import { useNav, type LeaveGuard } from '../cockpit/nav'
import { Btn, ConfirmDialog, Icon, PanelState, Pill, Switch } from '../components/cockpit'
import '../styles/dvir-f2.css'
import '../styles/dvir-f3.css'

// Editor de workflows del driver (v2.15, elemento 03 del board — el moat).
// Dos columnas como el prototipo S3: izquierda el editor (paleta de tipos,
// lista de pasos, config del seleccionado), derecha el preview de teléfono
// EN VIVO — mismo estado del editor, refresco instantáneo. El guardado es
// replace-all (name + lista completa); dirty por comparación JSON contra lo
// último que devolvió el server.
//
// Fase 2 de la fusión DVIR + walkaround: cada paso de chequeo o de foto
// lleva su categoría (dónde cae su defecto en el diagrama de la unidad; las
// llantas siempre son "Tires" y la firma y la lectura no llevan), y el
// formulario necesita al menos una firma obligatoria: sin ella no hay DVIR
// (el backend no lo guarda).
//
// Fase 3: es la pestaña Form de la página DVIR (antes, la página Driver
// Workflows, que sale del menú). Sin cabecera propia, con los primitivos de
// la fusión y objetivos de 44 px: cada paso es una fila con su botón para
// elegirlo y, al lado, mover y quitar (antes eran flechas de 19x14 y una ✕
// de 26 px dentro de un div con role=button). Los chips PHOTO y REQ pasan a
// Pills con contraste AA. Guardar, crear, borrar y activar siguen siendo de
// admin. Descartar cambios se confirma con ConfirmDialog.

/** El texto del backend para la regla de la firma (workflows._clean_steps). */
const SIGN_RULE = "The form needs a required signature step: without it there's no DVIR."
const TIRES_CATEGORY = 'Tires'

const STROKE = {
  fill: 'none' as const,
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const CameraIcon = (
  <svg viewBox="0 0 24 24" {...STROKE} aria-label="Photo required" role="img">
    <path d="M5 7.5h2.6L9.2 5h5.6l1.6 2.5H19A1.5 1.5 0 0 1 20.5 9v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18V9A1.5 1.5 0 0 1 5 7.5z" />
    <circle cx="12" cy="13" r="3.4" />
  </svg>
)

// Tipos de paso (mismo enum del backend). El icono identifica el tipo en la
// paleta, la lista y el preview; el nombre es el label por defecto al agregar.
const STEP_TYPES: Record<
  WorkflowStepType, { name: string; ico: ReactElement }
> = {
  check: {
    name: 'Checklist item',
    ico: (
      <svg viewBox="0 0 24 24" {...STROKE}>
        <rect x="4" y="4" width="16" height="16" rx="3.5" />
        <path d="m8.7 12.3 2.2 2.2 4.4-4.8" />
      </svg>
    ),
  },
  photo: { name: 'Photo required', ico: CameraIcon },
  read: {
    name: 'Reading / input',
    ico: (
      <svg viewBox="0 0 24 24" {...STROKE}>
        <path d="M9.5 4 8 20M16 4l-1.5 16M4 9.5h16.5M3.5 14.5H20" />
      </svg>
    ),
  },
  sign: {
    name: 'Signature',
    ico: (
      <svg viewBox="0 0 24 24" {...STROKE}>
        <path d="M12 19.5h8.5" />
        <path d="m16.2 4.6 3.2 3.2L8.5 18.7l-4.3 1.1 1.1-4.3z" />
      </svg>
    ),
  },
  // v2.21: el driver califica cada llanta sobre el diagrama de SU unidad
  // (layout de ejes por unidad, good / fair / bad + banda).
  tires: {
    name: 'Tire map',
    ico: (
      <svg viewBox="0 0 24 24" {...STROKE}>
        <rect x="5" y="3.5" width="5" height="7" rx="1.6" />
        <rect x="14" y="3.5" width="5" height="7" rx="1.6" />
        <rect x="5" y="13.5" width="5" height="7" rx="1.6" />
        <rect x="14" y="13.5" width="5" height="7" rx="1.6" />
        <path d="M10 7h4M10 17h4M12 7v10" />
      </svg>
    ),
  },
}

// Paso del borrador local: `key` es un uid de UI (selección + key de React);
// el id real de la fila no sirve porque el replace-all los regenera.
interface DraftStep {
  key: number
  type: WorkflowStepType
  label: string
  required: boolean
  category: string
}

interface Draft {
  name: string
  steps: DraftStep[]
}

let uid = 0
const nextKey = () => ++uid

type StepLike = {
  type: WorkflowStepType; label: string; required: boolean; category?: string
}

/** La categoría que vale para el tipo de paso (la misma regla del backend). */
const stepCategory = (s: StepLike): string =>
  s.type === 'tires' ? TIRES_CATEGORY
    : s.type === 'sign' || s.type === 'read' ? '' : (s.category ?? '')

// Sin categoría propia, el backend usa la del pre-trip por defecto para
// estas etiquetas (workflows.DEFAULT_CATEGORIES): "No category" no sería
// cierto para ellas.
const DEFAULT_CATEGORIES: Record<string, string> = {
  'lights & reflectors': 'Lights',
  'tires & wheels': 'Tires',
  'coupling & air lines': 'Air Lines',
}
const defaultCategory = (label: string) =>
  DEFAULT_CATEGORIES[label.trim().toLowerCase()] ?? ''

/** La categoría con la que el defecto de este paso cae en el diagrama. */
const effectiveCategory = (s: StepLike): string =>
  stepCategory(s) || (s.type === 'check' || s.type === 'photo' ? defaultCategory(s.label) : '')

// La categoría viaja siempre ('' la borra): sin el campo, el backend
// conservaría la de antes.
const toInputs = (steps: StepLike[]): WorkflowStepInput[] =>
  steps.map((s) => ({
    type: s.type, label: s.label, required: s.required, category: stepCategory(s),
  }))

// Firma canónica para el dirty-check: solo lo que viaja al guardar.
const serialize = (name: string, steps: StepLike[]) =>
  JSON.stringify({ name, steps: toInputs(steps) })

const hasRequiredSign = (steps: StepLike[]) =>
  steps.some((s) => s.type === 'sign' && s.required)

// Salir del editor con cambios sin guardar (otra pestaña, otra sección, el
// perfil de una unidad o New DVIR): se pregunta, como al cambiar de formulario.
const LEAVE_FORM: LeaveGuard = {
  title: 'Discard your changes?',
  body: 'The changes to this form aren’t saved yet.',
  confirmLabel: 'Discard changes',
  cancelLabel: 'Keep editing',
}

export default function WorkflowsPage({ onDirtyChange }: {
  /** La página DVIR lo usa para no cambiar de pestaña con las flechas. */
  onDirtyChange?: (dirty: boolean) => void
} = {}) {
  const qc = useQueryClient()
  // Guardar, crear, borrar y activar son de admin (el backend da 403 al
  // resto): sin settings.manage el editor queda de solo lectura.
  const { can } = usePerms()
  const canEdit = can('settings.manage')
  const ro = !canEdit
  const [wid, setWid] = useState<number | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [selKey, setSelKey] = useState<number | null>(null)
  const [askDelete, setAskDelete] = useState(false)
  // Cambiar de formulario o crear otro con cambios sin guardar: se confirma.
  const [discard, setDiscard] = useState<{ run: () => void } | null>(null)
  // Qué versión del server está cargada en el borrador: al cambiar (otro
  // workflow, o refetch tras guardar) se recarga; un refetch de fondo con el
  // mismo updated_at NO pisa lo que el manager está editando.
  const loadedRef = useRef<string | null>(null)

  const listQ = useQuery({ queryKey: ['workflows'], queryFn: listWorkflows })
  const summaries = listQ.data
  // La lista cerrada de categorías del diagrama (no cambia en la sesión).
  const catQ = useQuery({
    queryKey: ['workflow-categories'], queryFn: listWorkflowCategories,
    staleTime: Infinity,
  })
  const categories = catQ.data ?? []
  const fid = useId()

  // Selección inicial (o tras borrar el elegido): el activo, si no el primero.
  useEffect(() => {
    if (!summaries || summaries.length === 0) return
    if (wid != null && summaries.some((w) => w.id === wid)) return
    const pick = summaries.find((w) => w.active) ?? summaries[0]
    setWid(pick.id)
  }, [summaries, wid])

  const wfQ = useQuery({
    queryKey: ['workflow', wid],
    queryFn: () => getWorkflow(wid as number),
    enabled: wid != null,
  })
  const wf: Workflow | undefined = wfQ.data

  useEffect(() => {
    if (!wf) return
    const key = `${wf.id}:${wf.updated_at}`
    if (loadedRef.current === key) return
    loadedRef.current = key
    setDraft({
      name: wf.name,
      steps: wf.steps.map((s) => ({
        key: nextKey(), type: s.type, label: s.label, required: s.required,
        category: s.category ?? '',
      })),
    })
    setSelKey(null)
  }, [wf])

  const dirty = useMemo(() => {
    if (!draft || !wf || wf.id !== wid) return false
    return serialize(draft.name, draft.steps) !== serialize(wf.name, wf.steps)
  }, [draft, wf, wid])
  const { setLeaveGuard } = useNav()
  useEffect(() => {
    onDirtyChange?.(dirty)
    if (!dirty) return
    setLeaveGuard(LEAVE_FORM)
    return () => {
      setLeaveGuard(null)
      onDirtyChange?.(false)
    }
  }, [dirty, setLeaveGuard, onDirtyChange])

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['workflows'] })
    qc.invalidateQueries({ queryKey: ['workflow'] })
  }

  const saveM = useMutation({
    mutationFn: () => updateWorkflow(
      wid as number, draft!.name.trim(), toInputs(draft!.steps)),
    onSuccess: () => { notifyOk('Form saved'); invalidate() },
    onError: (e) => notifyErr('Could not save the form', e),
  })
  // Uno nuevo nace con la firma obligatoria: sin ella el backend no lo guarda.
  const createM = useMutation({
    mutationFn: () => createWorkflow('New form', [
      { type: 'check', label: 'Checklist item', required: false, category: '' },
      { type: 'sign', label: 'Driver signature', required: true, category: '' },
    ]),
    onSuccess: (created) => {
      // El nuevo entra ya en la lista en caché: con la lista vieja, el efecto
      // de selección no lo encontraba y volvía al activo (y Save o Delete
      // caían sobre el activo).
      qc.setQueryData<WorkflowSummary[]>(['workflows'], (list) => (
        !list || list.some((w) => w.id === created.id) ? list : [...list, {
          id: created.id, name: created.name, active: created.active,
          n_steps: created.steps.length, updated_at: created.updated_at,
        }]))
      qc.setQueryData(['workflow', created.id], created)
      setWid(created.id)
      invalidate()
      notifyOk('Form created', 'Name it and add your steps.')
    },
    onError: (e) => notifyErr('Could not create the form', e),
  })
  const deleteM = useMutation({
    mutationFn: (id: number) => deleteWorkflow(id),
    onSuccess: (_, id) => {
      // Fuera de la caché antes de invalidar: si no, se vuelve a pedir el
      // borrado (404) y, si era el activo, la selección vuelve a caer en él.
      qc.setQueryData<WorkflowSummary[]>(['workflows'], (list) => list?.filter((w) => w.id !== id))
      qc.removeQueries({ queryKey: ['workflow', id], exact: true })
      setWid(null)
      invalidate()
      notifyOk('Form deleted')
    },
    onError: (e) => notifyErr('Could not delete the form', e),
  })
  const activateM = useMutation({
    mutationFn: () => activateWorkflow(wid as number),
    onSuccess: () => {
      invalidate()
      notifyOk('Form activated', 'New DVIRs follow this form.')
    },
    onError: (e) => notifyErr('Could not activate the form', e),
  })

  const summary = summaries?.find((w) => w.id === wid)
  const selStep = draft?.steps.find((s) => s.key === selKey) ?? null
  // Al borrar el activo, el backend activa el de id más bajo que queda.
  const fallback = summary?.active
    ? [...(summaries ?? [])].filter((w) => w.id !== summary.id).sort((a, b) => a.id - b.id)[0]
    : undefined

  const patchStep = (key: number, patch: Partial<DraftStep>) => {
    setDraft((d) => d && ({
      ...d,
      steps: d.steps.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    }))
  }

  const addStep = (type: WorkflowStepType) => {
    // La firma entra obligatoria (es lo que hace el DVIR); el resto, no.
    const step: DraftStep = {
      key: nextKey(), type, label: STEP_TYPES[type].name,
      required: type === 'sign',
      category: type === 'tires' ? TIRES_CATEGORY : '',
    }
    setDraft((d) => d && ({ ...d, steps: [...d.steps, step] }))
    setSelKey(step.key)
  }

  const moveStep = (key: number, dir: -1 | 1) => {
    setDraft((d) => {
      if (!d) return d
      const i = d.steps.findIndex((s) => s.key === key)
      const j = i + dir
      if (i < 0 || j < 0 || j >= d.steps.length) return d
      const steps = [...d.steps]
      ;[steps[i], steps[j]] = [steps[j], steps[i]]
      return { ...d, steps }
    })
  }

  const removeStep = (key: number) => {
    setDraft((d) => d && ({
      ...d, steps: d.steps.filter((s) => s.key !== key),
    }))
    if (selKey === key) setSelKey(null)
  }

  const onSave = () => {
    if (!draft) return
    if (!draft.name.trim()) {
      notifyErr('The form needs a name.'); return
    }
    if (draft.steps.length === 0) {
      notifyErr('A form needs at least one step.'); return
    }
    if (draft.steps.some((s) => !s.label.trim())) {
      notifyErr('Every step needs a label.'); return
    }
    if (!hasRequiredSign(draft.steps)) {
      notifyErr(SIGN_RULE); return
    }
    saveM.mutate()
  }

  // Cambiar de formulario (o crear otro) descarta el borrador: se confirma.
  const guard = (run: () => void) => {
    if (dirty) setDiscard({ run })
    else run()
  }

  const stepName = (s: DraftStep) => s.label || STEP_TYPES[s.type].name

  return (
    <div className="dvx-form">
      {(listQ.isFetching || wfQ.isFetching) && (
        <div className="loadbar" aria-hidden="true" />
      )}
      <p className="fx-note dvx-toolbar-note dvx-form-intro">
        The steps of every DVIR: the drivers in the Rigsmith app and New DVIR
        on the web follow the active form.
      </p>

      {listQ.isError ? (
        <div className="ck-panel">
          <PanelState status="error" what="the forms" error={listQ.error}
            onRetry={() => void listQ.refetch()} />
        </div>
      ) : (
      <div className="dvx-wf-layout">
        {/* ----- Columna izquierda: el editor ----- */}
        <section className="ck-panel dvx-wf-editor" aria-label="Form editor">
          <div className="dvx-wf-head">
            {summaries && summaries.length > 1 && (
              <div className="fx-field dvx-wf-pick">
                <label className="fx-field-label" htmlFor={`${fid}-pick`}>Form</label>
                <select id={`${fid}-pick`} className="fx-select"
                  value={wid ?? ''}
                  onChange={(e) => {
                    const next = Number(e.target.value)
                    guard(() => setWid(next))
                  }}>
                  {summaries.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}{w.active ? ' (active)' : ''} · {w.n_steps} {w.n_steps === 1 ? 'step' : 'steps'}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="fx-field dvx-wf-namefield">
              <label className="fx-field-label" htmlFor={`${fid}-name`}>Name</label>
              <div className="dvx-wf-namerow">
                <input id={`${fid}-name`} className="fx-input dvx-wf-name"
                  placeholder="Form name"
                  maxLength={80}
                  value={draft?.name ?? ''}
                  disabled={!draft}
                  readOnly={ro}
                  onChange={(e) =>
                    setDraft((d) => d && ({ ...d, name: e.target.value }))}
                />
                {summary?.active ? (
                  <Pill tone="ok">Active</Pill>
                ) : summary && (
                  <Pill tone="outline">Not active</Pill>
                )}
              </div>
            </div>
            {canEdit && (
              <div className="dvx-wf-actions">
                {summary && !summary.active && (
                  <Btn disabled={wid == null} loading={activateM.isPending}
                    onClick={() => activateM.mutate()}>
                    Set active
                  </Btn>
                )}
                <Btn icon={<Icon name="plus" size={16} />} loading={createM.isPending}
                  onClick={() => guard(() => createM.mutate())}>
                  New form
                </Btn>
                <Btn kind="quiet"
                  disabled={(summaries?.length ?? 0) < 2 || wid == null}
                  title={(summaries?.length ?? 0) < 2
                    ? 'Your fleet needs at least one form'
                    : 'Delete this form'}
                  loading={deleteM.isPending}
                  onClick={() => setAskDelete(true)}>
                  Delete
                </Btn>
                <Btn kind="ink" disabled={!dirty} loading={saveM.isPending} onClick={onSave}>
                  Save
                </Btn>
              </div>
            )}
          </div>

          {ro ? (
            <p className="fx-note dvr-wf-ro">
              Only an admin can change the form. You can see what each step
              asks for.
            </p>
          ) : (
            <div className="dvx-wf-palette" role="group" aria-label="Add a step">
              {(Object.keys(STEP_TYPES) as WorkflowStepType[]).map((t) => (
                <Btn key={t} disabled={!draft} onClick={() => addStep(t)}
                  icon={<span className="dvx-wf-ico" aria-hidden="true">{STEP_TYPES[t].ico}</span>}>
                  {STEP_TYPES[t].name}
                </Btn>
              ))}
            </div>
          )}

          {/* La regla de la firma, a la vista antes de guardar (role=status:
              se anuncia al aparecer, por ejemplo al apagar "Required"). */}
          <div role="status">
            {draft && canEdit && !hasRequiredSign(draft.steps) && (
              <div className="fx-note fx-note--warn dvr-wf-sign">
                <p className="dvr-wf-sign-text">
                  This form has no required Signature step, so it can&rsquo;t
                  be saved: without a signature an inspection doesn&rsquo;t
                  make a DVIR.{' '}
                  {draft.steps.some((s) => s.type === 'sign')
                    ? 'Turn on “Required” in a Signature step.'
                    : 'Add one from the steps above.'}
                </p>
                {!draft.steps.some((s) => s.type === 'sign') && (
                  <Btn className="dvr-t44" onClick={() => addStep('sign')}>
                    Add a signature step
                  </Btn>
                )}
              </div>
            )}
          </div>

          {!draft ? (
            wfQ.isError ? (
              <PanelState status="error" what="the form" error={wfQ.error}
                onRetry={() => void wfQ.refetch()} />
            ) : (
              <PanelState status="loading" what="the form" rows={5} />
            )
          ) : draft.steps.length === 0 ? (
            <p className="dvx-wf-empty">
              No steps yet. Add the first one from the steps above.
            </p>
          ) : (
            <ol className="dvx-wf-steps" aria-label="Steps">
              {draft.steps.map((s, i) => {
                const cat = effectiveCategory(s)
                const sel = s.key === selKey
                return (
                  <li key={s.key} className={`dvx-wf-step${sel ? ' is-sel' : ''}`}>
                    <button type="button" className="dvx-wf-pickstep"
                      aria-pressed={sel}
                      aria-label={`Step ${i + 1}: ${stepName(s)}, ${STEP_TYPES[s.type].name}${cat ? `, ${cat}` : ''}${s.required ? ', required' : ''}. ${sel ? 'Selected' : 'Select to edit'}`}
                      onClick={() => setSelKey(sel ? null : s.key)}>
                      <span className="dvx-wf-num" aria-hidden="true">{i + 1}</span>
                      <span className="dvx-wf-step-ico" aria-hidden="true">{STEP_TYPES[s.type].ico}</span>
                      <span className="dvx-wf-step-lbl" aria-hidden="true">
                        <b>{stepName(s)}</b>
                        <span>{STEP_TYPES[s.type].name}{cat ? ` · ${cat}` : ''}</span>
                      </span>
                      <span className="dvx-wf-flags" aria-hidden="true">
                        {s.type === 'photo' && <Pill tone="outline" size="sm">Photo</Pill>}
                        {s.required && <Pill tone="neutral" size="sm">Required</Pill>}
                      </span>
                    </button>
                    {canEdit && (
                      <span className="dvx-wf-tools">
                        <button type="button" className="ck-iconbtn dvx-iconbtn"
                          aria-label={`Move ${stepName(s)} up`} title="Move up"
                          disabled={i === 0}
                          onClick={() => moveStep(s.key, -1)}>
                          <Icon name="arrowUp" size={16} />
                        </button>
                        <button type="button" className="ck-iconbtn dvx-iconbtn"
                          aria-label={`Move ${stepName(s)} down`} title="Move down"
                          disabled={i === draft.steps.length - 1}
                          onClick={() => moveStep(s.key, 1)}>
                          <Icon name="arrowDown" size={16} />
                        </button>
                        <button type="button" className="ck-iconbtn dvx-iconbtn dvx-del"
                          aria-label={`Remove ${stepName(s)}`} title="Remove step"
                          onClick={() => removeStep(s.key)}>
                          <Icon name="x" size={16} />
                        </button>
                      </span>
                    )}
                  </li>
                )
              })}
            </ol>
          )}

          {selStep && (
            <div className="dvx-wf-config" role="group" aria-labelledby={`${fid}-cfg`}>
              <h3 className="dvx-wf-config-title" id={`${fid}-cfg`}>
                Step settings · {stepName(selStep)}
              </h3>
              <div className="fx-field">
                <label className="fx-field-label" htmlFor={`${fid}-label`}>Label</label>
                <input id={`${fid}-label`} className="fx-input"
                  maxLength={120}
                  value={selStep.label}
                  readOnly={ro}
                  onChange={(e) =>
                    patchStep(selStep.key, { label: e.target.value })}
                />
              </div>
              <Switch
                checked={selStep.required}
                label="Required"
                description="The driver can’t submit the DVIR without it."
                disabled={ro}
                onChange={(v) => patchStep(selStep.key, { required: v })}
              />
              {/* Foto solo aplica a pasos de inspección visual: alterna
                  check <-> photo. Reading y Signature no llevan foto. */}
              {(selStep.type === 'check' || selStep.type === 'photo') && (
                <Switch
                  checked={selStep.type === 'photo'}
                  label="Requires photo"
                  description="The driver takes a photo of this zone."
                  disabled={ro}
                  onChange={(v) => patchStep(selStep.key, { type: v ? 'photo' : 'check' })}
                />
              )}
              {/* Fase 2: dónde cae el defecto de este paso en el diagrama. */}
              {(selStep.type === 'check' || selStep.type === 'photo') && (
                <div className="fx-field">
                  <label className="fx-field-label" htmlFor={`${fid}-cat`}>
                    Defect category
                  </label>
                  <select id={`${fid}-cat`} className="fx-select"
                    value={selStep.category}
                    disabled={ro}
                    aria-describedby={`${fid}-cat-help`}
                    onChange={(e) =>
                      patchStep(selStep.key, { category: e.target.value })}>
                    <option value="">
                      {defaultCategory(selStep.label)
                        ? `Default (${defaultCategory(selStep.label)})` : 'No category'}
                    </option>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    {/* Una que ya no está en la lista se ve tal cual; al
                        guardar, el backend dice que hay que elegir otra. */}
                    {selStep.category && !categories.includes(selStep.category) && (
                      <option value={selStep.category}>{selStep.category}</option>
                    )}
                  </select>
                  <span className="fx-field-help" id={`${fid}-cat-help`}>
                    {catQ.isError
                      ? 'Couldn’t load the list of categories. Reload to try again.'
                      : !selStep.category && defaultCategory(selStep.label)
                        ? `Where a defect from this step shows on the unit diagram. Left on Default, it goes under ${defaultCategory(selStep.label)}, as in the standard pre-trip.`
                        : 'Where a defect from this step shows on the unit diagram.'}
                  </span>
                </div>
              )}
              {selStep.type === 'tires' && (
                <p className="fx-field-help dvr-wf-cat-note">
                  Defect category: Tires, by tire position.
                </p>
              )}
              {selStep.type === 'sign' && (
                <p className="fx-field-help dvr-wf-cat-note">
                  The signature closes the DVIR. At least one Signature step
                  has to be required.
                </p>
              )}
            </div>
          )}
        </section>

        {/* ----- Columna derecha (sticky): lo que ve el driver ----- */}
        <aside className="wf-preview-wrap dvx-wf-preview" aria-label="Driver phone preview">
          <p className="wf-preview-label">
            Live preview: what your driver sees
          </p>
          <div className="wf-phone">
            <span className="wf-phone-notch" aria-hidden="true" />
            <div className="wf-phone-screen">
              <div className="wf-drv-head">
                <span className="wf-drv-eyebrow">
                  {(draft?.name || 'Pre-trip')} · Tractor 212
                </span>
                <strong>{draft?.steps.length ?? 0} {draft?.steps.length === 1 ? 'step' : 'steps'}</strong>
              </div>
              <div className="wf-drv-steps">
                {draft?.steps.map((s, i) => (
                  <div className="wf-drv-step" key={s.key}>
                    <span className="wf-drv-num">{i + 1}</span>
                    <span className="wf-drv-t">
                      {stepName(s)}
                    </span>
                    {s.type === 'photo' && (
                      <span className="wf-drv-cam">{CameraIcon}</span>
                    )}
                    {s.required && <span className="wf-drv-req">REQ</span>}
                  </div>
                ))}
              </div>
              <div className="wf-drv-foot">
                {/* Decorativo: el botón de la app. */}
                <span className="wf-start-btn" aria-hidden="true">
                  Start DVIR
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
      )}
      <ConfirmDialog
        open={askDelete && summary != null}
        className="dvx-modal"
        title={`Delete “${summary?.name ?? ''}”?`}
        body={summary?.active ? (
          <p className="dvr-what">
            It&rsquo;s the active form: DVIRs started from now on use
            {fallback ? <> <b>{fallback.name}</b></> : ' another form'}{' '}
            instead. This can&rsquo;t be undone.
          </p>
        ) : (
          <p className="dvr-what">
            DVIRs don&rsquo;t use it now. This can&rsquo;t be undone.
          </p>
        )}
        confirmLabel="Delete form"
        cancelLabel="Keep it"
        tone="danger"
        busy={deleteM.isPending}
        onConfirm={async () => {
          if (summary) await deleteM.mutateAsync(summary.id).catch(() => {})
          setAskDelete(false)
        }}
        onCancel={() => setAskDelete(false)}
      />
      <ConfirmDialog
        open={discard != null}
        className="dvx-modal"
        title="Discard your changes?"
        body={<p className="dvr-what">The changes to this form aren&rsquo;t saved yet.</p>}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => {
          const run = discard?.run
          setDiscard(null)
          run?.()
        }}
        onCancel={() => setDiscard(null)}
      />
    </div>
  )
}
