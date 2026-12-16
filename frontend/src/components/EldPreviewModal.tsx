import { useEffect, useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Modal from './Modal'
import { Btn } from './cockpit'
import {
  eldImport, eldPreview, listCompanies, type EldPreview,
} from '../api'
import '../styles/dvir-f3.css'

// Import desde el ELD: trae DVIR + distancia de un día, muestra lo PARSEADO
// (vista previa para validar) y permite importarlo a Daily reports. El
// pre-trip llega en 2c; por ahora arma el reporte sin esa columna.
// Fase 3 (V4): los textos pasan al inglés, como el resto de la web, y la
// ventana usa los campos y botones de la fusión (sin colores sueltos).
export default function EldPreviewModal(
  { onClose, onImported }: { onClose: () => void; onImported?: () => void },
) {
  // Arranca en HOY: antes nacía vacía y había que tipear la fecha entera.
  const [date, setDate] = useState(
    () => new Date().toISOString().slice(0, 10))
  const [company, setCompany] = useState('')
  const [template, setTemplate] = useState('standard')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<EldPreview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [showRaw, setShowRaw] = useState(false)
  const [importing, setImporting] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const uid = useId()
  // Empresas REALES de la app. Antes el selector tenía dos fijas que no
  // existían en ningún dato: elegir cualquiera filtraba por una empresa
  // inexistente y la vista previa devolvía 0 de todo sin decir por qué.
  const companiesQ = useQuery({
    queryKey: ['companies'], queryFn: listCompanies,
  })
  const companies = companiesQ.data ?? []
  // Importar EXIGE una empresa (el reporte se guarda por empresa), así que
  // "All companies" sirve para la vista previa pero nunca para importar. Se
  // preselecciona la primera al cargar para que el botón no nazca inhabilitado
  // sin explicación; después se puede cambiar libremente.
  const preselected = useRef(false)
  useEffect(() => {
    if (!preselected.current && companies.length > 0) {
      preselected.current = true
      setCompany(companies[0].key)
    }
  }, [companies])

  // Cada Fetch lleva un número. Si la fecha o la empresa cambian mientras
  // carga, la respuesta (o el error) de antes ya no se muestra: si no, la
  // vista previa de otro día quedaba con "Import" habilitado para este.
  const req = useRef(0)

  async function run() {
    if (!date) { setErr('Choose a date.'); return }
    const mine = ++req.current
    setBusy(true)
    setErr(null)
    setRes(null)
    setDone(null)
    try {
      const out = await eldPreview(date, company || undefined)
      if (mine === req.current) setRes(out)
    } catch (e) {
      if (mine === req.current) setErr(e instanceof Error ? e.message : "Couldn't fetch from the ELD.")
    } finally {
      if (mine === req.current) setBusy(false)
    }
  }

  // Otra fecha u otra empresa: la vista previa de antes ya no es lo que se
  // importaría, así que se borra y "Import" espera un Fetch nuevo.
  function resetPreview() {
    req.current += 1
    setBusy(false)
    setRes(null)
    setDone(null)
    setErr(null)
    setShowRaw(false)
  }

  async function doImport() {
    if (!date) { setErr('Choose a date.'); return }
    if (!company) { setErr('Choose a company to import.'); return }
    setImporting(true)
    setErr(null)
    try {
      const r = await eldImport(date, company, template)
      setDone(`Imported: ${r.company} ${r.date_label} · `
        + `${r.n_reports} with DVIR · ${r.n_no_dvir} NO DVIR`)
      onImported?.()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't import.")
    } finally {
      setImporting(false)
    }
  }

  const hasData = !!res?.available
    && ((res.dvir_count ?? 0) > 0 || (res.distance_count ?? 0) > 0)

  const rows = res?.dvir_rows ?? []
  const dist = res?.distance ?? {}
  const companyLabel = companies.find((c) => c.key === company)?.label
  const needCompany = 'Choose a company: the report is saved per company.'
  const importHint = `${uid}-imp`

  return (
    <Modal title="Import from ELD · Preview (beta)" onClose={onClose}
      width={840} className="fx-modal dvx-modal dvx-eldm">
      <div className="dvx-eldm-body">
        <p className="fx-note">
          Brings the day&apos;s DVIRs and distance from your ELD and shows what
          it read. If something looks wrong, open <b>Show raw ELD data</b> and
          send it to support: it helps fix the field mapping.
        </p>

        <div className="dvx-eldm-fields">
          <label className="fx-field">
            <span className="fx-field-label">Date</span>
            <input type="date" className="fx-input" value={date}
              onChange={(e) => { setDate(e.target.value); resetPreview() }} />
          </label>
          <label className="fx-field">
            <span className="fx-field-label">Company</span>
            <select className="fx-select" value={company}
              onChange={(e) => { setCompany(e.target.value); resetPreview() }}>
              <option value="">All companies (preview only)</option>
              {companies.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="fx-field">
            <span className="fx-field-label">Template</span>
            <select className="fx-select" value={template}
              onChange={(e) => setTemplate(e.target.value)}>
              <option value="standard">Standard (with Pre-trip)</option>
              <option value="legacy">Legacy (DVIR + Activity)</option>
            </select>
          </label>
          <Btn kind="ink" onClick={run} loading={busy} disabled={busy}>
            {busy ? 'Fetching…' : 'Fetch'}
          </Btn>
        </div>

        <div className="dvx-eldm-msgs" aria-live="polite">
          {err && <p className="fx-note fx-note--warn" role="alert">{err}</p>}
          {res && !res.available && (
            <p className="fx-note fx-note--warn">
              {res.detail || 'The ELD is not set up.'}
            </p>
          )}
          {res?.errors && res.errors.length > 0 && (
            <p className="fx-note fx-note--warn">{res.errors.join(' · ')}</p>
          )}
          {done && <p className="fx-note dvx-eldm-ok" role="status">{done}</p>}
          {res?.available && !hasData && (
            <p className="fx-note dvx-eldm-info">
              The ELD returned no data for {companyLabel || 'that company'} on
              that day. If the company isn&apos;t in the ELD, use{' '}
              <b>Create DVIR Report</b> with the files.
            </p>
          )}
          {res?.demo && (
            <p className="fx-note fx-note--warn">
              <b>Demo</b> data (synthetic): no real ELD is connected.
            </p>
          )}
        </div>

        {res?.available && (
          <>
            <div className="dvx-eldm-sum">
              <span className="dvx-eldm-counts">
                <span>DVIRs <b className="ck-num">{res.dvir_count ?? 0}</b></span>
                <span>Distance <b className="ck-num">{res.distance_count ?? 0}</b> units</span>
                <span>Pre-trip <b className="ck-num">{res.pretrip_count ?? 0}</b></span>
              </span>
              <span className="dvx-eldm-import">
                <Btn kind="ink" onClick={doImport} loading={importing}
                  disabled={importing || !hasData || !company}
                  title={!company ? needCompany : undefined}
                  aria-describedby={!company ? importHint : undefined}>
                  {importing ? 'Importing…' : 'Import to Daily reports'}
                </Btn>
                {!company && (
                  <span className="fx-field-help" id={importHint}>{needCompany}</span>
                )}
              </span>
            </div>
            <div className="ck-panel dvx-eldm-table">
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <caption className="sr-only">DVIRs read from the ELD</caption>
                  <colgroup>
                    <col className="dvx-eldm-c-unit" /><col className="dvx-eldm-c-unit" />
                    <col /><col className="dvx-eldm-c-st" /><col className="dvx-eldm-c-st" />
                    <col className="dvx-eldm-c-dist" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Vehicle</th><th scope="col">Trailer</th>
                      <th scope="col">Author</th><th scope="col">Status</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="num">Distance (mi)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td>{r['Vehicle Name'] || '—'}</td>
                        <td>{r['Trailer'] || '—'}</td>
                        <td>{r['Author'] || '—'}</td>
                        <td>{r['Status']}</td>
                        <td>{r['Type'] || '—'}</td>
                        <td className="num">{dist[r['Vehicle Name']] ?? '—'}</td>
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr><td colSpan={6} className="dvx-eldm-none">
                        No DVIRs for that day and company.
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <Btn kind="quiet" onClick={() => setShowRaw((v) => !v)}
                aria-expanded={showRaw}>
                {showRaw ? 'Hide raw ELD data' : 'Show raw ELD data'}
              </Btn>
            </div>
            {showRaw && (
              <pre className="dvx-eldm-raw" tabIndex={0}
                aria-label="Raw ELD data">
                {JSON.stringify(res.raw, null, 2)}
              </pre>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
