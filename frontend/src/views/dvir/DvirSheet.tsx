// Hoja impresa de un DVIR (4.3, "Print"): la que el taller muestra en una
// auditoría. Mientras el cajón del DVIR está abierto vive en un portal
// .print-root fuera de pantalla (y fuera del árbol del lector: aria-hidden);
// @media print esconde todo lo demás, así que "Print" (o Ctrl+P con el cajón
// abierto) imprime solo esta hoja. Papel blanco y tinta negra en los dos
// temas; las fotos son las mismas URL que ya bajó el cajón.
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { getOrg, type EvidencePhoto } from '../../api'
import { resolutionLabel } from '../../appDefects'
import { useEvidencePhotoUrl } from '../../components/EvidenceGallery'
import type { DvirDetail } from '../../dvirApi'
import { stepOutcome, stepPhotos } from './steps'
import { fmtDay, fmtDuration, fmtWhen, kindLabel, plural, resultLabel } from './format'

function SheetPhoto({ photo, sign }: { photo: EvidencePhoto; sign?: boolean }) {
  const q = useEvidencePhotoUrl(photo.id)
  // En papel, un hueco tiene que decir qué es: cargando o sin archivo.
  if (!q.data) {
    return (
      <span className={`dvp-photo is-missing${sign ? ' is-sign' : ''}`}>
        {q.isError ? 'Image not available' : 'Loading…'}
      </span>
    )
  }
  return <img className={`dvp-photo${sign ? ' is-sign' : ''}`} src={q.data} alt="" />
}

function Removed({ photos }: { photos: EvidencePhoto[] }) {
  const gone = photos.filter((p) => p.redacted)
  if (gone.length === 0) return null
  return (
    <>
      {gone.map((t) => (
        <p key={t.id} className="dvp-tomb">
          Photo removed by {t.redacted_by_name || 'an admin'}
          {t.redacted_at ? ` on ${fmtWhen(t.redacted_at)}` : ''}
          {t.redact_reason ? `: ${t.redact_reason}` : ''}
        </p>
      ))}
    </>
  )
}

export function DvirSheet({ dvir: dv }: { dvir: DvirDetail }) {
  const orgQ = useQuery({ queryKey: ['org'], queryFn: getOrg, staleTime: 5 * 60_000 })
  const shop = orgQ.data?.shop?.name || orgQ.data?.branding?.app_name || ''
  const tires = dv.steps.flatMap((s) => s.tires ?? [])
  const sign = dv.steps.find((s) => s.type === 'sign')
  const signPhoto = sign?.photos.find((p) => !p.redacted)
  const duration = fmtDuration(dv.started_at, dv.signed_at)
  const facts: [string, string][] = [
    ['Unit', `${kindLabel(dv.unit_kind)} ${dv.unit}${dv.trailer ? ` · Trailer ${dv.trailer}` : ''}`],
    ['Driver', dv.driver || '—'],
    ['Company', dv.company || '—'],
    ['Signed', fmtWhen(dv.signed_at)],
    ['Fleet day', fmtDay(dv.fleet_day)],
    ['Duration', duration || '—'],
    ['Odometer', dv.odometer != null ? `${dv.odometer.toLocaleString('en-US')} mi` : '—'],
    ['Form', dv.workflow_name || '—'],
    ['Entered by', dv.entered_by || 'The driver, in the Rigsmith app'],
    ['Result', `${resultLabel(dv)}${dv.defects_count ? ` · ${dv.open_defects ? `${dv.open_defects} open` : 'all closed'}` : ''}`],
  ]

  return createPortal(
    <div className="print-root dvp-root" aria-hidden="true">
      <article className="dvp">
        <header className="dvp-head">
          <div>
            <p className="dvp-kicker">Driver vehicle inspection report</p>
            <h1 className="dvp-title">DVIR #{dv.id}</h1>
          </div>
          {shop && <p className="dvp-shop">{shop}</p>}
        </header>

        <dl className="dvp-facts">
          {facts.map(([k, v]) => (
            <div key={k} className="dvp-fact"><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>

        <h2 className="dvp-h">Steps</h2>
        <table className="dvp-table">
          <thead>
            <tr><th>#</th><th>Step</th><th>Result</th><th>Note</th><th>Photos</th></tr>
          </thead>
          <tbody>
            {dv.steps.map((s, i) => {
              const out = stepOutcome(s)
              const photos = stepPhotos(dv, s).filter((p) => !p.redacted)
              return (
                <tr key={s.id} className={out.mark === 'defect' ? 'is-defect' : undefined}>
                  <td className="dvp-num">{i + 1}</td>
                  <td>{s.label}</td>
                  <td>{out.text}</td>
                  <td>{s.type === 'tires' ? '' : s.note}</td>
                  <td className="dvp-num">{s.type === 'sign' ? '' : photos.length || ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {tires.length > 0 && (
          <>
            <h2 className="dvp-h">Tires{dv.layout ? ` · ${dv.layout.label}` : ''}</h2>
            <table className="dvp-table dvp-tires">
              <thead><tr><th>Tire</th><th>Condition</th><th>Tread</th><th>Note</th></tr></thead>
              <tbody>
                {tires.map((t) => (
                  <tr key={t.pos} className={t.rating === 'bad' ? 'is-defect' : undefined}>
                    <td className="dvp-num">{t.pos}</td>
                    <td>{t.rating === 'good' ? 'Good' : t.rating === 'fair' ? 'Fair' : 'Bad'}</td>
                    <td className="dvp-num">{t.tread != null ? `${t.tread}/32"` : '—'}</td>
                    <td>{t.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <h2 className="dvp-h">Defects</h2>
        {dv.defects.length === 0 ? (
          <p className="dvp-p">No defects reported.</p>
        ) : (
          <table className="dvp-table">
            <thead><tr><th>#</th><th>Defect</th><th>Status</th><th>Closed</th></tr></thead>
            <tbody>
              {dv.defects.map((d) => (
                <tr key={d.id}>
                  <td className="dvp-num">{d.id}</td>
                  <td>{d.detail}</td>
                  <td>{d.status === 'open' ? 'Open' : resolutionLabel(d.resolution)}</td>
                  <td>{d.resolved_at ? fmtWhen(d.resolved_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {dv.steps.some((s) => s.type !== 'sign' && stepPhotos(dv, s).length > 0) && (
          <>
            <h2 className="dvp-h">Photos</h2>
            <div className="dvp-photos">
              {dv.steps.filter((s) => s.type !== 'sign').map((s) => {
                const photos = stepPhotos(dv, s)
                if (photos.length === 0) return null
                return (
                  <figure key={s.id} className="dvp-fig">
                    <figcaption>{s.label} · {plural(photos.filter((p) => !p.redacted).length, 'photo')}</figcaption>
                    <div className="dvp-fig-row">
                      {photos.filter((p) => !p.redacted).map((p) => <SheetPhoto key={p.id} photo={p} />)}
                    </div>
                    <Removed photos={photos} />
                  </figure>
                )
              })}
            </div>
          </>
        )}

        <section className="dvp-sign">
          <h2 className="dvp-h">Signature</h2>
          {signPhoto ? <SheetPhoto photo={signPhoto} sign /> : <p className="dvp-p">Not signed.</p>}
          {sign && <Removed photos={sign.photos} />}
          <p className="dvp-p">
            Signed by {dv.driver || 'the driver'} · {fmtWhen(dv.signed_at)}
          </p>
        </section>

        <footer className="dvp-foot">
          Printed {fmtWhen(new Date().toISOString())} · Rigsmith · DVIR #{dv.id}
        </footer>
      </article>
    </div>,
    document.body,
  )
}
