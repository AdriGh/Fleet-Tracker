// Modal "New work order" (§5.2 del rediseño fusión: solo estilo y copy).
// Modal fx-modal, campos fx-*, botones Btn. El flujo multiunidad, el de
// escaneo con IA, la mutación y el bloque canScan quedan como estaban.
import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  addWoLine, createWorkOrder, getOrg, getUnitOdometer, listFleet, listParts,
  scanWoDocument, uploadWoInvoiceFile,
  type WorkOrder, type WoPriority, type WoScanLine,
} from '../../api'
import { PlanBadge } from '../../components/PlanGate'
import { Btn, Icon } from '../../components/cockpit'
import Modal from '../../components/Modal'
import { fmtMoney } from '../../cockpit/format'
import { woNo } from '../../cockpit/wo'
import { usePlan } from '../../plan'
import { notifyErr, notifyOk } from '../../toast'
import { DecimalInput, PartOptions } from './inputs'
import { CAMPAIGN_OPTS, findPart } from './meta'

function todayISO(): string {
  const t = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

// Un complaint en edición: un invoice puede traer varios (un PM al camión
// y una llanta al trailer), cada uno con su unidad y millaje.
type ComplaintDraft = {
  unit: string; mileage: string; detail: string; is_pm: boolean
}
const emptyComplaint = (): ComplaintDraft =>
  ({ unit: '', mileage: '', detail: '', is_pm: false })

type SharedInvoice = {
  vendor: string; city: string; state: string; invoice: string; date: string
}

// Línea en edición del modal (review v1.26): extiende la línea escaneada con
// la UNIDAD a la que pertenece. '' = la unidad primaria (la orden padre); un
// código de unidad la rutea a la orden HIJA de esa unidad. Así cada WO
// (padre + hijas) lleva SOLO sus líneas y la suma = total del invoice.
type EditLine = WoScanLine & { unit: string }

// Formato del complaint pedido por el usuario:
//   ISSUE DESCRIPTION (≤4 líneas)
//   SHOP NAME, CITY, STATE
//   <blank>
//    Shop Invoice # NUM | DATE
//   UNIT # - MILEAGE
function formatComplaint(c: ComplaintDraft, s: SharedInvoice): string {
  // Cabecera: descripción + shop. Pie: invoice + unidad/millaje.
  const head: string[] = []
  if (c.detail.trim()) head.push(c.detail.trim())
  const loc = [s.vendor, s.city, s.state]
    .map((x) => x.trim()).filter(Boolean).join(', ')
  if (loc) head.push(loc)
  const foot: string[] = []
  const inv = [
    s.invoice.trim() ? `Shop Invoice # ${s.invoice.trim()}` : '',
    s.date.trim(),
  ].filter(Boolean).join(' | ')
  if (inv) foot.push(' ' + inv)
  const um = [c.unit.trim(), c.mileage.trim()].filter(Boolean).join(' - ')
  if (um) foot.push(um)
  // Línea en blanco SOLO si hay cabecera y pie (sin ella si falta uno).
  const parts = [...head]
  if (head.length && foot.length) parts.push('')
  parts.push(...foot)
  return parts.join('\n')
}

export function CreateWoModal({ mechanics, onClose, onCreated }: {
  mechanics: string[]
  onClose: () => void
  onCreated: (id: number) => void
}) {
  // v2.20: el escáner con IA es de Fleet/Premium; en Basic el form se llena a
  // mano (el backend corta /workorders/scan con 403 igual).
  const canScan = usePlan().has('ai_scan')
  const fleetQ = useQuery({ queryKey: ['fleet'], queryFn: listFleet })
  const partsQ = useQuery({ queryKey: ['parts'], queryFn: listParts })
  const orgQ = useQuery({ queryKey: ['org'], queryFn: getOrg })
  const laborRate = orgQ.data?.labor_rate ?? 0
  const catalog = partsQ.data?.parts ?? []
  const units = useMemo(
    () => (fleetQ.data ?? []).filter((u) => !u.archived)
      .map((u) => u.unit).sort(),
    [fleetQ.data])
  const [unit, setUnit] = useState('')
  const [complaints, setComplaints] = useState<ComplaintDraft[]>(
    () => [emptyComplaint()])
  const [vendor, setVendor] = useState('')
  const [vendorCity, setVendorCity] = useState('')
  const [vendorState, setVendorState] = useState('')
  const [invoiceNum, setInvoiceNum] = useState('')
  const [mechanic, setMechanic] = useState('')
  const [priority, setPriority] = useState<WoPriority>('normal')
  const [campaign, setCampaign] = useState('')
  const [mileage, setMileage] = useState('')
  const [date, setDate] = useState(todayISO())

  function setComplaint(i: number, patch: Partial<ComplaintDraft>) {
    setComplaints((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  }
  function addComplaint() {
    setComplaints((cs) => [...cs, emptyComplaint()])
  }
  function removeComplaint(i: number) {
    setComplaints((cs) => cs.filter((_, j) => j !== i))
  }
  const [saving, setSaving] = useState(false)
  const [fetchingMi, setFetchingMi] = useState(false)
  // Escáner de documentos (H2.5): el PDF/foto autollena el form y las
  // líneas extraídas (editables, H3b) se agregan al crear la orden.
  const [scanning, setScanning] = useState(false)
  const [scanName, setScanName] = useState('')
  // Archivo escaneado original: se adjunta automáticamente a la WO al crearla
  // (review v1.18) reusando POST /workorders/{id}/invoice-file, para que la
  // sección "Source invoice" ya lo muestre sin subida manual.
  const [scanFile, setScanFile] = useState<File | null>(null)
  const [scanLines, setScanLines] = useState<EditLine[]>([])
  // Total impreso del invoice (amount due), del escaneo. Alimenta la
  // reconciliación: si la suma de líneas != esto, se avisa en el modal.
  const [grandTotal, setGrandTotal] = useState<number | null>(null)
  // Un escaneo corrió pero NO devolvió líneas: distingue el estado vacío
  // inicial (aún no se escaneó nada) del escaneo que no detectó ítems, para
  // mostrar la pista bajo el editor de Parts & Labor.
  const [scannedNoLines, setScannedNoLines] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  // Preview del documento al lado del form (H3b).
  const [preview, setPreview] = useState<{ url: string; pdf: boolean } | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  function setLine(i: number, patch: Partial<EditLine>) {
    setScanLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  }

  // Cambiar a labor con costo en 0 -> prefijar con la tarifa del taller.
  function setLineKind(i: number, kind: 'part' | 'labor') {
    setScanLines((ls) => ls.map((l, j) => (j === i ? {
      ...l, kind,
      unit_cost: (kind === 'labor' && !l.unit_cost && laborRate)
        ? laborRate : l.unit_cost,
      part_number: kind === 'labor' ? '' : l.part_number,
    } : l)))
  }

  // Al escribir/elegir un part# del catálogo, autollenar desc + costo.
  function setLinePart(i: number, pn: string) {
    const hit = findPart(catalog, pn)
    setScanLines((ls) => ls.map((l, j) => (j === i ? {
      ...l, part_number: pn,
      ...(hit ? { description: l.description || hit.description,
                  unit_cost: hit.cost } : {}),
    } : l)))
  }

  async function handleFile(f: File | undefined | null) {
    if (!f || scanning) return
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return { url: URL.createObjectURL(f),
               pdf: f.type === 'application/pdf' }
    })
    setScanning(true)
    setScanName(f.name)
    try {
      const r = await scanWoDocument(f)
      const x = r.extract
      const cs = (x.complaints ?? []).map((c) => ({
        unit: c.unit ?? '',
        mileage: c.mileage != null ? String(c.mileage) : '',
        detail: c.detail ?? '',
        is_pm: !!c.is_pm,
      }))
      if (cs.length) {
        setComplaints(cs)
        const first = cs[0]
        if (first.unit) setUnit(first.unit)
        if (first.mileage) setMileage(first.mileage)
        if (cs.some((c) => c.is_pm)) setCampaign('pm')
      }
      if (x.service_date) setDate(x.service_date)
      if (x.vendor) setVendor(x.vendor)
      if (x.vendor_city) setVendorCity(x.vendor_city)
      if (x.vendor_state) setVendorState(x.vendor_state)
      if (x.invoice_number) setInvoiceNum(x.invoice_number)
      if (x.mechanic) setMechanic(x.mechanic)
      // Total impreso del invoice (para la reconciliación del modal).
      setGrandTotal(x.grand_total ?? null)
      // Auto-ruteo de líneas a su unidad (review v1.26): si el invoice cubre
      // varias unidades, las líneas de llanta/rueda se asignan a la unidad
      // del complaint con pinta de trailer; el resto cae en la primaria ('').
      const trailerC = cs.find((c) =>
        c.unit && /tire|wheel|trailer|llanta/i.test(c.detail))
      const tireRe = /\btires?\b|\bwheel\b|\brim\b|\btread\b|\bL[FR]|\bR[FR]/i
      const edit: EditLine[] = x.lines.map((ln) => ({
        ...ln,
        unit: (trailerC && tireRe.test(ln.description)) ? trailerC.unit : '',
      }))
      setScanLines(edit)
      // Pista de empty-state: el escaneo terminó pero sin líneas.
      setScannedNoLines(x.lines.length === 0)
      // Guardar el File para adjuntarlo a la WO al crearla (FIX 2).
      setScanFile(f)
      notifyOk('Document scanned',
        `${cs.length} complaint${cs.length === 1 ? '' : 's'}, ` +
        `${x.lines.length} line${x.lines.length === 1 ? '' : 's'} · ${r.model}`)
    } catch (e) {
      setScanName('')
      setScanFile(null)
      setScannedNoLines(false)
      notifyErr('Couldn’t scan the document', e)
    } finally {
      setScanning(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function fillCurrent() {
    if (!unit.trim() || fetchingMi) return
    setFetchingMi(true)
    try {
      const o = await getUnitOdometer(unit.trim())
      if (o.miles != null) setMileage(String(o.miles))
      else notifyErr('No odometer', new Error(`Your ELD has no reading for ${unit.trim()}`))
    } catch (e) {
      notifyErr('Couldn’t fetch mileage', e)
    } finally {
      setFetchingMi(false)
    }
  }

  // Title de un WO: si tiene campaña, el NOMBRE de la campaña (p.ej.
  // "Full Wet Service (PM)"); si no, la 1ª línea del complaint.
  const labelOfCampaign = (camp: string) =>
    CAMPAIGN_OPTS.find((c) => c.key === camp)?.label
  const titleFor = (cs: ComplaintDraft[], camp: string) => {
    const lbl = camp ? labelOfCampaign(camp) : ''
    const first = cs[0]?.detail.trim().split('\n')[0] || 'Work order'
    return (lbl || first).slice(0, 80)
  }

  async function submit() {
    if (!unit.trim()) {
      notifyErr('Missing unit', 'Pick the unit for this work order')
      return
    }
    const kept = complaints.filter((c) => c.detail.trim())
    if (!kept.length) {
      notifyErr('Missing complaint', 'Add at least one issue detail')
      return
    }
    // Agrupar complaints por unidad: la unidad PRIMARIA es la orden PADRE; cada
    // OTRA unidad es una orden HIJA del mismo invoice (review v1.26: #4 / #4.1).
    // Los complaints sin unidad caen en la primaria.
    const primaryU = unit.trim().toUpperCase()
    const groups = new Map<string, ComplaintDraft[]>()
    for (const c of kept) {
      const u = c.unit.trim().toUpperCase() || primaryU
      groups.set(u, [...(groups.get(u) ?? []), c])
    }
    const others = [...groups.keys()].filter((u) => u !== primaryU)
    if (others.length && !window.confirm(
      `This invoice covers ${groups.size} units. Create ${groups.size} linked `
      + `work orders — ${unit.trim()} (#parent) + ${others.join(', ')} `
      + `(#parent.1, …)? Each unit keeps its own lines; the same invoice file `
      + `attaches to all of them.`)) {
      return
    }

    setSaving(true)
    try {
      const shared: SharedInvoice = {
        vendor, city: vendorCity, state: vendorState,
        invoice: invoiceNum, date,
      }
      const allLines = scanLines.filter((l) => l.description.trim())
      const shopInv = invoiceNum.trim()
      // Líneas por unidad: la línea va a su unidad asignada; '' (o una unidad
      // que no tiene su propia orden) cae en la PRIMARIA (la orden padre).
      const linesFor = (u: string) => allLines.filter((l) => {
        const lu = (l.unit || '').trim().toUpperCase()
        return u === primaryU
          ? (!lu || !groups.has(lu) || lu === primaryU)
          : lu === u
      })

      // Helper: crea una WO (padre si parentId=null, hija si trae parentId),
      // le carga SUS líneas y le adjunta el MISMO archivo de invoice.
      const created: WorkOrder[] = []
      async function makeWo(u: string, cs: ComplaintDraft[],
                            parentId: number | null): Promise<WorkOrder> {
        const camp = (parentId === null ? campaign : '')
          || (cs.some((c) => c.is_pm) ? 'pm' : '')
        const wo = await createWorkOrder({
          unit: u,
          title: titleFor(cs, camp),
          complaint: cs.map((c) => formatComplaint(c, shared)).join('\n\n'),
          mechanic, priority, campaign: camp, shop_invoice: shopInv,
          mileage: (parentId === null && mileage) ? Number(mileage)
            : (cs[0]?.mileage ? Number(cs[0].mileage) : null),
          service_date: date,
          source: scanName ? 'scan' : 'manual',
          parent_id: parentId,
        })
        for (const ln of linesFor(u.toUpperCase())) {
          await addWoLine(wo.id, {
            kind: ln.kind, description: ln.description.trim(),
            qty: Number(ln.qty) || 1, unit_cost: Number(ln.unit_cost) || 0,
            part_number: ln.part_number ?? '',
          })
        }
        // FIX (v1.26): el documento original se adjunta a TODAS las órdenes del
        // invoice (antes solo a la primaria; las hijas quedaban sin factura).
        if (scanFile) {
          try {
            await uploadWoInvoiceFile(wo.id, scanFile)
          } catch (e) {
            notifyErr(`WO created, but couldn’t attach the invoice to ${u}`, e)
          }
        }
        created.push(wo)
        return wo
      }

      // 1) Orden PADRE (unidad primaria).
      const primaryWo = await makeWo(
        primaryU, groups.get(primaryU) ?? [], null)
      // 2) Una orden HIJA por cada otra unidad (parent_id = padre).
      for (const ou of others) {
        await makeWo(ou, groups.get(ou)!, primaryWo.id)
      }

      const n = created.length
      const nLines = allLines.length
      notifyOk(n > 1 ? `${n} linked work orders created` : 'Work order created',
        `#${woNo(primaryWo)} ${primaryWo.unit}`
        + (created.length > 1
          ? ` + ${created.slice(1).map((w) => `#${woNo(w)}`).join(', ')}`
          : '')
        + (nLines ? ` · ${nLines} cost lines` : ''))
      onCreated(primaryWo.id)
    } catch (e) {
      notifyErr('Could not create', e)
    } finally {
      setSaving(false)
    }
  }

  const scanTotal = scanLines.reduce(
    (s, l) => s + l.qty * l.unit_cost, 0)
  // Reconciliación (review v1.26): si el invoice imprimió un grand total y la
  // suma de las líneas extraídas no coincide (tolerancia $0.50), se avisa —
  // NO se auto-escala; el usuario corrige las líneas. El scan local sobre-
  // extrae (sumó $1,748.79 con un invoice real de $1,019).
  const totalMismatch = grandTotal != null && scanLines.length > 0
    && Math.abs(scanTotal - grandTotal) > 0.5
  // Unidades disponibles para rutear una línea: la primaria + las unidades de
  // los complaints. '' en el selector = la unidad primaria (orden padre).
  const lineUnits = useMemo(() => {
    const set = new Set<string>()
    const pu = unit.trim().toUpperCase()
    if (pu) set.add(pu)
    for (const c of complaints) {
      const u = c.unit.trim().toUpperCase()
      if (u) set.add(u)
    }
    return [...set]
  }, [unit, complaints])
  const primaryUC = unit.trim().toUpperCase()

  return (
    <Modal title="New work order" width={1360} fullHeight onClose={onClose}
      className="fx-modal wov-create">
      <div className="wo-modal-grid">
      {/* Columna izquierda: escáner + preview del documento (H3b) */}
      <div className="wo-preview-pane">
        {!canScan ? (
          <div className="wo-scan is-locked">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
              className="wo-scan-ico">
              <rect x="5" y="11" width="14" height="9" rx="2.2" />
              <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
            </svg>
            <span className="wo-scan-text">
              <strong>
                AI invoice scanning <PlanBadge feature="ai_scan" />
              </strong>
              <span>
                Not in your plan. Fill the form by hand; you can attach the
                invoice file to the work order once it’s created.
              </span>
            </span>
          </div>
        ) : (
        <div
          className={`wo-scan ${dragOver ? 'is-over' : ''} ${scanning ? 'is-busy' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') fileRef.current?.click()
          }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            handleFile(e.dataTransfer.files?.[0])
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
            className="wo-scan-ico">
            <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
            <path d="M14 3v5h5M9.5 13h6M9.5 16.5h6" />
          </svg>
          <span className="wo-scan-text">
            <strong>
              {scanning
                ? `Scanning ${scanName}…`
                : scanName
                  ? `Scanned ${scanName}`
                  : 'Scan an invoice or estimate'}
            </strong>
            <span>
              {scanning
                ? 'Reading the document with AI'
                : 'PDF or photo. The form fills itself.'}
            </span>
          </span>
          <input
            ref={fileRef} type="file" hidden
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
        </div>
        )}
        {preview ? (
          preview.pdf ? (
            <iframe className="wo-preview" src={preview.url}
              title="Document preview" />
          ) : (
            <img className="wo-preview" src={preview.url}
              alt="Document preview" />
          )
        ) : (
          <div className="wo-preview wo-preview-empty">
            <p>The document preview shows here.</p>
          </div>
        )}
      </div>

      {/* Columna derecha: el form */}
      <div className="wo-form">
        <label className="fx-field">
          <span className="fx-field-label">Unit</span>
          <input className="fx-input" list="wo-units" value={unit}
            placeholder="CF2254" onChange={(e) => setUnit(e.target.value)} />
          <datalist id="wo-units">
            {units.map((u) => <option key={u} value={u} />)}
          </datalist>
        </label>
        <div className="wo-form-row">
          <label className="fx-field">
            <span className="fx-field-label">Date</span>
            <input className="fx-input" type="date" value={date}
              onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="fx-field">
            <span className="fx-field-label">Mileage</span>
            <span className="mnt-miles-row">
              <input className="fx-input" type="number" value={mileage}
                placeholder="optional"
                onChange={(e) => setMileage(e.target.value)} />
              <Btn
                disabled={!unit.trim() || fetchingMi}
                loading={fetchingMi}
                title="Fetch the current odometer from your ELD"
                onClick={fillCurrent}>
                Current
              </Btn>
            </span>
          </label>
        </div>
        {/* Invoice compartido: alimenta el formato de cada complaint */}
        <div className="wo-form-row wo-shop-row">
          <label className="fx-field">
            <span className="fx-field-label">Shop</span>
            <input className="fx-input" value={vendor}
              placeholder="Shop name"
              onChange={(e) => setVendor(e.target.value)} />
          </label>
          <label className="fx-field wo-city-field">
            <span className="fx-field-label">City</span>
            <input className="fx-input" value={vendorCity}
              onChange={(e) => setVendorCity(e.target.value)} />
          </label>
          <label className="fx-field wo-state-field">
            <span className="fx-field-label">St</span>
            <input className="fx-input" value={vendorState} maxLength={2}
              onChange={(e) =>
                setVendorState(e.target.value.toUpperCase())} />
          </label>
          <label className="fx-field">
            <span className="fx-field-label">Invoice #</span>
            <input className="fx-input" value={invoiceNum}
              onChange={(e) => setInvoiceNum(e.target.value)} />
          </label>
        </div>

        {/* Complaints: uno por job. El que no corresponde a la unidad
            seleccionada se marca y se puede borrar. */}
        <div className="wo-complaints">
          <div className="wo-lines-edit-head">
            <span>Complaints</span>
            <Btn kind="quiet" size="sm" icon={<Icon name="plus" size={16} />} onClick={addComplaint}>
              Add complaint
            </Btn>
          </div>
          {complaints.map((c, i) => {
            const mismatch = !!unit.trim() && !!c.unit.trim() &&
              c.unit.trim().toUpperCase() !== unit.trim().toUpperCase()
            return (
              <div key={i}
                className={`wo-complaint ${mismatch ? 'is-mismatch' : ''}`}>
                <div className="wo-complaint-head">
                  <input className="fx-input wo-complaint-unit" aria-label="Complaint unit"
                    value={c.unit} placeholder="Unit #"
                    onChange={(e) =>
                      setComplaint(i, { unit: e.target.value })} />
                  <input className="fx-input wo-complaint-mi" type="number" aria-label="Complaint mileage"
                    value={c.mileage} placeholder="mi"
                    onChange={(e) =>
                      setComplaint(i, { mileage: e.target.value })} />
                  {mismatch && (
                    <span className="wo-complaint-warn"
                      title="This complaint is for a different unit than the work order">
                      different unit
                    </span>
                  )}
                  <span className="head-spacer" />
                  {complaints.length > 1 && (
                    <button type="button" className="ck-iconbtn" title="Remove complaint"
                      aria-label="Remove complaint"
                      onClick={() => removeComplaint(i)}>
                      <Icon name="x" size={18} />
                    </button>
                  )}
                </div>
                <textarea className="fx-textarea" rows={3}
                  value={c.detail}
                  placeholder="Issue description, short and clear (max 4 lines)"
                  onChange={(e) =>
                    setComplaint(i, { detail: e.target.value })} />
              </div>
            )
          })}
        </div>
        <div className="wo-form-row">
          <label className="fx-field">
            <span className="fx-field-label">Mechanic</span>
            <input className="fx-input" list="wo-mechanics" value={mechanic}
              onChange={(e) => setMechanic(e.target.value)} />
            <datalist id="wo-mechanics">
              {mechanics.map((m) => <option key={m} value={m} />)}
            </datalist>
          </label>
          <label className="fx-field">
            <span className="fx-field-label">Priority</span>
            <select className="fx-select" value={priority}
              onChange={(e) => setPriority(e.target.value as WoPriority)}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <label className="fx-field">
          <span className="fx-field-label">Maintenance campaign</span>
          <select className="fx-select" value={campaign}
            onChange={(e) => setCampaign(e.target.value)}>
            {CAMPAIGN_OPTS.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
          <span className="fx-field-help">
            When this order is invoiced, the campaign updates in the
            unit profile (Components &amp; PMs).
          </span>
        </label>

        {/* Líneas (escaneadas o a mano): editables antes de crear */}
        <div className="wo-lines-edit">
          <div className="wo-lines-edit-head">
            <span>Parts &amp; labor</span>
            <Btn kind="quiet" size="sm" icon={<Icon name="plus" size={16} />}
              onClick={() => {
                setScannedNoLines(false)
                setScanLines([...scanLines, {
                  kind: 'part', description: '', qty: 1, unit_cost: 0,
                  unit: '',
                }])
              }}>
              Add line
            </Btn>
          </div>
          {scanLines.map((ln, i) => (
            <div key={i}
              className={`wo-line-row wo-line-row-cat${
                lineUnits.length > 1 ? ' wo-line-row-multi' : ''}`}>
              <select className="fx-select" aria-label="Line type" value={ln.kind}
                onChange={(e) => setLineKind(i,
                  e.target.value as 'part' | 'labor')}>
                <option value="part">Part</option>
                <option value="labor">Labor</option>
              </select>
              <input className="fx-input" list="wo-catalog-parts"
                title="Part number (catalog)"
                placeholder={ln.kind === 'part' ? 'Part #' : '—'}
                disabled={ln.kind === 'labor'}
                value={ln.part_number ?? ''}
                onChange={(e) => setLinePart(i, e.target.value)} />
              <input className="fx-input" value={ln.description}
                placeholder="Description"
                onChange={(e) => setLine(i, { description: e.target.value })} />
              <DecimalInput className="fx-input wo-line-n"
                title={ln.kind === 'part' ? 'Quantity' : 'Hours'}
                value={ln.qty}
                onChange={(n) => setLine(i, { qty: n })} />
              <DecimalInput className="fx-input wo-line-n"
                title={ln.kind === 'part' ? 'Unit cost' : 'Hourly rate'}
                value={ln.unit_cost}
                onChange={(n) => setLine(i, { unit_cost: n })} />
              {/* Multi-unit (v1.26): rutea la línea a la orden de su unidad.
                  Solo aparece cuando el invoice cubre varias unidades. */}
              {lineUnits.length > 1 && (
                <select className="fx-select wo-line-unit"
                  title="Which unit's work order gets this line"
                  value={(ln.unit || '').toUpperCase() || primaryUC}
                  onChange={(e) => setLine(i, {
                    unit: e.target.value === primaryUC ? '' : e.target.value,
                  })}>
                  {lineUnits.map((u) => (
                    <option key={u} value={u}>
                      {u === primaryUC ? `${u} (primary)` : u}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="ck-iconbtn" title="Remove line"
                aria-label="Remove line"
                onClick={() => setScanLines(
                  scanLines.filter((_, j) => j !== i))}>
                <Icon name="x" size={18} />
              </button>
            </div>
          ))}
          {scannedNoLines && scanLines.length === 0 && (
            <p className="fx-note wo-scan-empty">
              No line items detected from the scan — add them manually below,
              or configure a stronger scan provider in Settings.
            </p>
          )}
          <PartOptions id="wo-catalog-parts" parts={catalog} />
          {scanLines.length > 0 && (
            <span className="wo-scan-total">
              Will be added on create · {fmtMoney(scanTotal)}
              {grandTotal != null && (
                <span className="wo-scan-grand">
                  {' '}· invoice total {fmtMoney(grandTotal)}
                </span>
              )}
            </span>
          )}
          {/* Reconciliación (v1.26): la suma de líneas != total impreso del
              invoice. NO se auto-escala; se avisa para que el usuario corrija
              las líneas (el scan local sobre-extrae). */}
          {totalMismatch && (
            <div className="fx-note fx-note--warn wov-recon" role="status">
              <Icon name="defects" size={18} />
              <span>
                Lines sum to <strong>{fmtMoney(scanTotal)}</strong> but the invoice
                grand total is <strong>{fmtMoney(grandTotal!)}</strong> (off by{' '}
                {fmtMoney(Math.abs(scanTotal - grandTotal!))}). The scan may have
                over-read rows — fix the lines before creating so the work
                order totals match the invoice.
              </span>
            </div>
          )}
        </div>

        <div className="wov-create-actions">
          <Btn kind="ink" loading={saving} onClick={submit}>
            Create work order
          </Btn>
        </div>
      </div>
      </div>
    </Modal>
  )
}
