// Settings → Driver app (v2.23, docs/APP-MOVIL.md §3).
//
// El taller conecta a sus choferes con la app móvil de dos maneras:
//  A) invitación desde el roster: SMS con un link (el chofer confirma su
//     número con un código y ve su unidad enseguida);
//  B) código del taller (o su QR): el chofer pide unirse y el taller lo
//     aprueba acá, emparejándolo con un chofer del roster.
// Acá también se ven las invitaciones pendientes y se desconecta a un
// chofer. Manda el backend (tms.edit); esta tarjeta solo se muestra a quien
// puede usarla.
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import {
  approveDriverRequest, declineDriverInvite, disconnectDriver, getDriverApp,
  inviteDriver, listTmsDrivers, updateDriverJoinCode,
  type DriverInvite, type TmsDriverRow,
} from '../api'
import { usePerms } from '../perms'
import { notifyErr, notifyOk } from '../toast'
import Skeleton from './Skeleton'

const isMasked = (phone: string) => phone.includes('•')

function day(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US',
    { month: 'short', day: 'numeric' })
}

/** +13125550161 → (312) 555-0161. Enmascarados u otros países, tal cual. */
function fmtPhone(phone: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(phone)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : phone
}

/** Chofer del roster que coincide con el nombre que escribió el chofer. */
function guessRoster(name: string, roster: TmsDriverRow[]): string {
  const n = name.trim().toLowerCase()
  return roster.find((d) => d.name.toLowerCase() === n)?.name ?? ''
}

export default function DriverAppCard() {
  const perms = usePerms()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const q = useQuery({ queryKey: ['driver-app'], queryFn: getDriverApp,
    enabled: perms.can('tms.edit') })
  const rosterQ = useQuery({ queryKey: ['tms-drivers'],
    queryFn: listTmsDrivers, enabled: open })
  const roster = useMemo(() => rosterQ.data ?? [], [rosterQ.data])
  const data = q.data

  const [rName, setRName] = useState('')
  const [rPhone, setRPhone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [lastLink, setLastLink] = useState('')
  const [match, setMatch] = useState<Record<number, string>>({})
  const [qrSvg, setQrSvg] = useState('')

  const joinLink = data?.join.link ?? ''
  useEffect(() => {
    let alive = true
    if (!joinLink) return
    QRCode.toString(joinLink,
      { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
      .then((svg) => { if (alive) setQrSvg(svg) })
      .catch(() => { if (alive) setQrSvg('') })
    return () => { alive = false }
  }, [joinLink])

  if (!perms.can('tms.edit')) return null

  const connected = new Set((data?.drivers ?? []).map((d) => d.roster_name))
  const requests = data?.requests ?? []
  const refresh = () => qc.invalidateQueries({ queryKey: ['driver-app'] })

  function pickRoster(name: string) {
    setRName(name)
    const d = roster.find((r) => r.name === name)
    // Con PII enmascarada el teléfono no se muestra: vacío = el del roster.
    if (d) setRPhone(d.phone && !isMasked(d.phone) ? d.phone : '')
  }

  async function run(key: string, fn: () => Promise<unknown>, ok: string,
                     okDesc?: string) {
    setBusy(key)
    try {
      await fn()
      refresh()
      notifyOk(ok, okDesc)
    } catch (e) {
      notifyErr('Couldn’t do that', e)
    } finally {
      setBusy(null)
    }
  }

  async function sendInvite(name: string, phone: string) {
    setBusy(`invite:${name}`)
    try {
      const out = await inviteDriver(name, phone)
      setLastLink(out.link)
      refresh()
      notifyOk(`Invite sent to ${name}`, out.replaces
        ? 'Their old phone disconnects when they accept.'
        : out.sms.simulated ? 'SMS is in test mode: see the server log.'
          : undefined)
      setRName(''); setRPhone('')
    } catch (e) {
      notifyErr('Couldn’t send the invite', e)
    } finally {
      setBusy(null)
    }
  }

  function inviteRow(inv: DriverInvite) {
    return (
      <tr key={inv.id}>
        <td>
          <span className="nf-driver-text">
            <strong>{inv.roster_name}</strong>
            <span className="nf-units">{fmtPhone(inv.phone)} · sent {day(inv.created_at)}</span>
          </span>
        </td>
        <td>
          {inv.expired
            ? <span className="set-badge is-danger">Expired</span>
            : <span className="set-badge is-muted">Until {day(inv.expires_at)}</span>}
        </td>
        <td className="drv-actions">
          <button className="btn btn-ghost btn-xs"
            disabled={busy !== null}
            onClick={() => sendInvite(inv.roster_name,
              isMasked(inv.phone) ? '' : inv.phone)}>
            Resend
          </button>
          <button className="btn btn-ghost btn-xs"
            disabled={busy !== null}
            onClick={() => run(`decline:${inv.id}`,
              () => declineDriverInvite(inv.id), 'Invite canceled')}>
            Cancel
          </button>
        </td>
      </tr>
    )
  }

  return (
    <section className="card settings-card">
      <button className="collapse-head" onClick={() => setOpen((o) => !o)}
        aria-expanded={open}>
        <svg className={`collapse-chevron ${open ? 'open' : ''}`}
          viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 18 6-6-6-6" />
        </svg>
        <div>
          <h2>Driver app</h2>
          <span className="sub">
            Drivers report problems and see their PM schedule on their phone
            {data?.drivers.length ? ` · ${data.drivers.length} connected` : ''}
          </span>
        </div>
        {requests.length > 0 && (
          <span className="set-badge is-info drv-head-badge">
            {requests.length} waiting
          </span>
        )}
      </button>

      {open && (
        <div className="card-body">
          {q.isPending ? (
            <Skeleton h={220} />
          ) : !data ? (
            <div className="empty mini"><p>Could not load the driver app.</p></div>
          ) : (
            <>
              {(!data.sms.configured || data.sms.dry_run) && (
                <p className="drv-warn">
                  Text messages are in test mode: invites and codes aren’t
                  sent, they’re written to the server log. Set up SMS
                  (Twilio) under Integrations to send them for real.
                </p>
              )}

              {/* Datalist compartido: elegir del roster o escribir. */}
              <datalist id="drv-roster-names">
                {roster.map((d) => <option key={d.name} value={d.name} />)}
              </datalist>

              <h3 className="settings-sub-h">Invite a driver</h3>
              <div className="settings-add-row">
                <input className="cell-input" list="drv-roster-names"
                  placeholder="Driver from the roster" value={rName}
                  onChange={(e) => pickRoster(e.target.value)} />
                <input className="cell-input" inputMode="tel"
                  placeholder={rName ? 'Phone on file' : 'Mobile phone'}
                  value={rPhone} onChange={(e) => setRPhone(e.target.value)} />
                <button className="btn btn-primary btn-xs"
                  disabled={!rName.trim() || busy !== null}
                  onClick={() => sendInvite(rName.trim(), rPhone.trim())}>
                  {busy?.startsWith('invite:') ? 'Sending…' : 'Send invite'}
                </button>
              </div>
              <p className="settings-help" style={{ marginTop: 8 }}>
                We text them a link (valid {data.invite_days} days). They
                confirm the number with a code and see their truck right away.
                {connected.size > 0 && ' Inviting a connected driver with a new number moves them to that phone.'}
              </p>
              {lastLink && (
                <div className="drv-link">
                  <span>Invite link</span>
                  <code>{lastLink}</code>
                  <button className="btn btn-ghost btn-xs"
                    onClick={() => navigator.clipboard?.writeText(lastLink)
                      .then(() => notifyOk('Link copied'))
                      .catch(() => notifyErr('Couldn’t copy'))}>
                    Copy
                  </button>
                </div>
              )}

              <hr className="settings-divider" />
              <h3 className="settings-sub-h">Shop code</h3>
              <div className="drv-code-row">
                {qrSvg && (
                  <div className="drv-qr" aria-label="QR code to join"
                    dangerouslySetInnerHTML={{ __html: qrSvg }} />
                )}
                <div className="drv-code-body">
                  <div className={`drv-code ${data.join.enabled ? '' : 'is-off'}`}>
                    {data.join.code}
                  </div>
                  <p className="settings-help">
                    Drivers type this code in the app — or scan the QR — to
                    ask to join. You approve each request before they see
                    anything. Post it in the shop or send it to your drivers.
                  </p>
                  <div className="drv-code-actions">
                    <label className="drv-toggle">
                      <input type="checkbox" checked={data.join.enabled}
                        disabled={busy !== null}
                        onChange={(e) => run('code',
                          () => updateDriverJoinCode({ enabled: e.target.checked }),
                          e.target.checked ? 'Shop code on' : 'Shop code off')} />
                      Accept requests with this code
                    </label>
                    <button className="btn btn-ghost btn-xs"
                      disabled={busy !== null}
                      onClick={() => {
                        if (!window.confirm('Make a new shop code? The '
                          + 'current one stops working. Connected drivers '
                          + 'stay connected.')) return
                        run('code', () => updateDriverJoinCode({ rotate: true }),
                          'New shop code ready')
                      }}>
                      New code
                    </button>
                  </div>
                </div>
              </div>

              {requests.length > 0 && (
                <>
                  <hr className="settings-divider" />
                  <h3 className="settings-sub-h">Waiting for approval</h3>
                  <table className="defects-table drv-table">
                    <tbody>
                      {requests.map((r) => {
                        const pick = match[r.id] ?? guessRoster(r.name, roster)
                        return (
                          <tr key={r.id}>
                            <td>
                              <span className="nf-driver-text">
                                <strong>{r.name}</strong>
                                <span className="nf-units">
                                  {fmtPhone(r.phone)} · {day(r.created_at)}
                                </span>
                              </span>
                            </td>
                            <td>
                              <input className="cell-input" list="drv-roster-names"
                                placeholder="Who is this in the roster?"
                                aria-label={`Roster driver for ${r.name}`}
                                value={pick}
                                onChange={(e) => setMatch((m) => ({
                                  ...m, [r.id]: e.target.value }))} />
                            </td>
                            <td className="drv-actions">
                              <button className="btn btn-primary btn-xs"
                                disabled={!pick.trim() || busy !== null}
                                onClick={() => run(`approve:${r.id}`,
                                  () => approveDriverRequest(r.id, pick.trim()),
                                  `${r.name} approved`,
                                  `Connected as ${pick.trim()}`)}>
                                Approve
                              </button>
                              <button className="btn btn-ghost btn-xs"
                                disabled={busy !== null}
                                onClick={() => run(`decline:${r.id}`,
                                  () => declineDriverInvite(r.id),
                                  'Request declined')}>
                                Decline
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </>
              )}

              {data.invites.length > 0 && (
                <>
                  <hr className="settings-divider" />
                  <h3 className="settings-sub-h">Invites sent</h3>
                  <table className="defects-table drv-table">
                    <tbody>{data.invites.map(inviteRow)}</tbody>
                  </table>
                </>
              )}

              <hr className="settings-divider" />
              <h3 className="settings-sub-h">Connected drivers</h3>
              {data.drivers.length === 0 ? (
                <p className="settings-help" style={{ marginTop: 8 }}>
                  No drivers connected yet.
                </p>
              ) : (
                <table className="defects-table drv-table">
                  <tbody>
                    {data.drivers.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <span className="nf-driver-text">
                            <strong>{d.roster_name}</strong>
                            <span className="nf-units">
                              {d.name !== d.roster_name ? `${d.name} · ` : ''}
                              {fmtPhone(d.phone)} · since {day(d.since)}
                            </span>
                          </span>
                        </td>
                        <td className="drv-actions">
                          <button className="btn btn-ghost btn-xs"
                            disabled={busy !== null}
                            onClick={() => {
                              if (!window.confirm(`Disconnect ${d.roster_name}? `
                                + 'The app on their phone signs out right away.'))
                                return
                              run(`disc:${d.id}`, () => disconnectDriver(d.id),
                                `${d.roster_name} disconnected`)
                            }}>
                            Disconnect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
