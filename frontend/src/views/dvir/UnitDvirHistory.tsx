// Perfil de la unidad (4.5, fase 3): "DVIR history", los últimos 10 DVIR
// de la unidad. Hoy son los de la app; los del ELD llegan con E2 y, hasta
// entonces, siguen por día en DVIR → Daily reports. Un clic abre el detalle
// en el cajón ancho; "All DVIRs for this unit" lleva a la pestaña DVIRs con
// el filtro de la unidad puesto.
import type { UseQueryResult } from '@tanstack/react-query'
import type { DvirListPage } from '../../dvirApi'
import { Btn } from '../../components/cockpit'
import { useNav } from '../../cockpit/nav'
import { DefectsCell, ResultCell } from './DvirList'
import { fmtSigned, plural } from './format'
import '../../styles/dvir-f3.css'

export function UnitDvirHistory({ unit, q }: {
  unit: string
  q: UseQueryResult<DvirListPage>
}) {
  const { navigate, openDvir } = useNav()
  const rows = q.data?.dvirs ?? []
  const total = q.data?.total ?? 0
  const sub = !q.data ? ''
    : total > rows.length ? `Last ${rows.length} of ${total.toLocaleString('en-US')}`
      : plural(total, 'DVIR')

  return (
    <section className="card up-dvirs" aria-labelledby="up-dvirs-h">
      <div className="card-head up-dvirs-head">
        <h2 id="up-dvirs-h">DVIR history</h2>
        {sub && <span className="sub">{sub}</span>}
        {total > 0 && (
          <button type="button" className="ck-link up-dvirs-all"
            onClick={() => navigate('dvir', { kind: 'dvir-tab', tab: 'dvirs', unit })}>
            All DVIRs for this unit
          </button>
        )}
      </div>
      <div className="card-body no-pad">
        {q.isPending ? (
          <p className="up-dvirs-msg" role="status">Loading DVIRs…</p>
        ) : q.isError && !q.data ? (
          <div className="up-dvirs-msg" role="alert">
            <span>Couldn’t load the DVIRs of this unit.</span>
            <Btn size="sm" onClick={() => { void q.refetch() }}>Try again</Btn>
          </div>
        ) : rows.length === 0 ? (
          <p className="up-dvirs-msg">
            No DVIRs for this unit yet. One shows up here when a driver signs it
            in the Rigsmith app or someone in the shop does a New DVIR.
          </p>
        ) : (
          <div className="ck-table-wrap">
            <table className="ck-table dvx-table up-dvirs-table">
              <caption className="sr-only">Last DVIRs of {unit}, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Signed</th>
                  <th scope="col">Driver</th>
                  <th scope="col">Result</th>
                  <th scope="col">Defects</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const when = fmtSigned(r.signed_at)
                  return (
                    <tr key={r.id} className="dvx-row" onClick={(e) => {
                      e.currentTarget.querySelector<HTMLButtonElement>('.dvx-rowbtn')?.focus()
                      openDvir(r.id)
                    }}>
                      <td>
                        <button type="button" className="ck-rowbtn dvx-rowbtn"
                          aria-label={`Open DVIR #${r.id}, ${when}`}
                          onClick={(e) => { e.stopPropagation(); openDvir(r.id) }}>
                          <span className="dvx-when">{when}</span>
                          <span className="dvx-no">#{r.id}</span>
                        </button>
                      </td>
                      <td>
                        <span className="dvx-driver">{r.driver || '—'}</span>
                        {r.entered_by && (
                          <span className="dvx-by">Entered by {r.entered_by}</span>
                        )}
                      </td>
                      <td><ResultCell r={r} /></td>
                      <td><DefectsCell r={r} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
