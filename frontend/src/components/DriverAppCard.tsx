// Settings → Driver app (v2.23, docs/APP-MOVIL.md §3).
//
// El taller conecta a sus choferes con la app móvil:
//  A) código de invitación para un chofer del roster: se genera acá y se
//     comparte con el botón de compartir (WhatsApp, mensajes, email…) o, con
//     Twilio, por SMS. Un solo uso, 7 días. El chofer lo escribe en la app y
//     ve su unidad enseguida. Sirve también para un teléfono nuevo;
//  B) código del taller (o su QR): el chofer pide unirse y el taller lo
//     aprueba acá, emparejándolo con un chofer del roster.
// Viene en Fleet y Premium (en Basic, el aviso del plan). Manda el backend
// (tms.edit + plan); esta tarjeta solo se muestra a quien puede usarla.
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import {
  approveDriverRequest, declineDriverInvite, disconnectDriver, DriverAppError,
  getDriverApp, inviteDriver, listTmsDrivers, updateDriverJoinCode,
  type DriverInvite, type TmsDriverRow,
} from '../api'
import { usePerms } from '../perms'
import { usePlan } from '../plan'
import { notifyErr, notifyOk } from '../toast'
import { PlanBadge } from './PlanGate'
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

/** Sin espacios de más: así guarda los nombres el server. */
const tidyName = (name: string) => name.trim().replace(/\s+/g, ' ')

/** Para comparar nombres casi como el server (roster_key): sin mirar
 *  mayúsculas, espacios de más ni la forma Unicode en que vino escrito un
 *  acento. El paso por mayúsculas (después de pasar la ẞ mayúscula a ß)
 *  junta ß con SS y las dos sigmas griegas, como el casefold del server;
 *  también junta la ı turca con la i, que el server separa (sin daño: lo
 *  que se manda es la escritura del roster). */
const nameKey = (name: string) =>
  tidyName(name.normalize('NFKC')).toLowerCase().toUpperCase().toLowerCase()

/** Choferes del roster que coinciden con un nombre escrito a mano. */
function rosterHits(name: string, roster: TmsDriverRow[]): TmsDriverRow[] {
  const key = nameKey(name)
  return roster.filter((d) => nameKey(d.name) === key)
}

/** Chofer del roster que coincide con un nombre escrito a mano (por el
 *  chofer o por el taller). Si coinciden varios, solo el que está escrito
 *  igual. '' si no hay. */
function guessRoster(name: string, roster: TmsDriverRow[]): string {
  const typed = tidyName(name)
  const hits = rosterHits(typed, roster)
  const hit = hits.find((d) => d.name === typed)
    ?? (hits.length === 1 ? hits[0] : undefined)
  return hit?.name ?? ''
}

/** Hoja de compartir del sistema (teléfono, Windows, Mac) o, si no hay,
 *  copiar el mensaje. */
async function shareText(title: string, text: string): Promise<void> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return
    }
  }
  await navigator.clipboard.writeText(text)
  notifyOk('Message copied', 'Paste it in WhatsApp, a text or an email.')
}

function copyText(text: string, what = 'Message') {
  navigator.clipboard?.writeText(text)
    .then(() => notifyOk(`${what} copied`))
    .catch(() => notifyErr('Couldn’t copy'))
}

/** Lo que el taller acaba de generar y tiene que mandarle al chofer. */
interface Shareable {
  who: string
  code: string
  message: string
  phone: string            // E.164 o vacío (o enmascarado: no se usa)
  inviteId?: number
  replaces?: boolean
}

function ShareBox({ item, smsOn, busy, onTextIt, onClose }: {
  item: Shareable
  smsOn: boolean
  busy: boolean
  onTextIt: () => void
  onClose: () => void
}) {
  // wa.me quiere el número internacional sin '+': 10 dígitos = EE. UU. (+1).
  let digits = isMasked(item.phone) ? '' : item.phone.replace(/\D/g, '')
  if (digits.length === 10) digits = `1${digits}`
  const wa = `https://wa.me/${digits}?text=${encodeURIComponent(item.message)}`
  const mail = `mailto:?subject=${encodeURIComponent('Rigsmith driver app')}`
    + `&body=${encodeURIComponent(item.message)}`
  return (
    <div className="drv-share" role="region" aria-label={`Code for ${item.who}`}>
      <div className="drv-share-head">
        <div>
          <span className="drv-share-who">Code for {item.who}</span>
          <div className="drv-code">{item.code}</div>
        </div>
        <button className="btn btn-ghost btn-xs" onClick={onClose}>Done</button>
      </div>
      <p className="drv-share-msg">{item.message}</p>
      <div className="drv-share-actions">
        <button className="btn btn-primary btn-xs"
          onClick={() => void shareText('Rigsmith driver app', item.message)
            .catch(() => notifyErr('Couldn’t share'))}>
          Share…
        </button>
        <a className="btn btn-ghost btn-xs" href={wa} target="_blank"
          rel="noopener noreferrer">WhatsApp</a>
        <a className="btn btn-ghost btn-xs" href={mail}>Email</a>
        <button className="btn btn-ghost btn-xs"
          onClick={() => copyText(item.message)}>Copy message</button>
        <button className="btn btn-ghost btn-xs"
          onClick={() => copyText(item.code, 'Code')}>Copy code</button>
        {smsOn && (
          <button className="btn btn-ghost btn-xs" disabled={busy}
            onClick={onTextIt}>
            Text it from Rigsmith
          </button>
        )}
      </div>
      <p className="settings-help">
        The code works once and expires in a week. Only you see it now: if
        it gets lost, make a new one.
        {item.replaces && ' When they use it, their old phone disconnects.'}
      </p>
    </div>
  )
}

export default function DriverAppCard() {
  const perms = usePerms()
  const plan = usePlan()
  const included = plan.has('driver_app')
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  // Un pedido nuevo tiene que aparecer solo (el aviso "N waiting" sale de
  // acá): se refresca cada 30 s con la ventana a la vista y al volver a ella.
  const q = useQuery({ queryKey: ['driver-app'], queryFn: getDriverApp,
    enabled: perms.can('tms.edit') && included,
    refetchInterval: 30_000, refetchOnWindowFocus: 'always' })
  const rosterQ = useQuery({ queryKey: ['tms-drivers'],
    queryFn: listTmsDrivers, enabled: open && included })
  const roster = useMemo(() => rosterQ.data ?? [], [rosterQ.data])
  const data = q.data

  const [rName, setRName] = useState('')
  const [rPhone, setRPhone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [share, setShare] = useState<Shareable | null>(null)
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

  const requests = data?.requests ?? []
  const smsOn = !!data?.sms.on
  const refresh = () => qc.invalidateQueries({ queryKey: ['driver-app'] })

  function pickRoster(name: string) {
    setRName(name)
    const d = roster.find((r) => r.name === name)
    // Con PII enmascarada el teléfono no se muestra (para un SMS, el server
    // usa el del roster).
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

  /** Lo escrito a mano → el nombre que se manda. Si coincide con un chofer
   *  del roster (sin mirar mayúsculas ni espacios de más), su escritura: de
   *  ese nombre salen las unidades. Si el roster cargó y no está (o hay
   *  varios con ese nombre y ninguno escrito igual), pregunta antes de
   *  seguir (null = canceló). Sin roster a la vista no pregunta ni bloquea:
   *  el server acepta el texto libre. */
  function rosterNameFor(typed: string): string | null {
    const name = tidyName(typed)
    const hit = guessRoster(name, roster)
    if (hit) return hit
    if (roster.length === 0) return name
    const ask = rosterHits(name, roster).length > 1
      ? `The roster has more than one driver named ${name}. They’ll connect, `
        + 'but they may not see a truck unless you pick one of them from '
        + 'the list. Use this name anyway?'
      : `${name} isn’t in the roster. They’ll connect, but they won’t see a `
        + 'truck until the roster has a driver with that name. Use this name '
        + 'anyway?'
    return window.confirm(ask) ? name : null
  }

  /** Código nuevo para un chofer del roster (invitar, reemplazar uno
   *  perdido o entrar en un teléfono nuevo). */
  async function makeCode(name: string, phone: string) {
    setBusy(`invite:${name}`)
    try {
      const out = await inviteDriver(name, phone)
      // El del server ya viene en E.164 (salvo enmascarado, sin pii.view).
      const known = out.invite.phone && !isMasked(out.invite.phone)
        ? out.invite.phone : phone
      // El nombre, como lo guardó el server (la escritura del roster).
      setShare({ who: out.invite.roster_name || name, code: out.code,
        message: out.message,
        phone: known, inviteId: out.invite.id, replaces: out.replaces })
      refresh()
      setRName(''); setRPhone('')
    } catch (e) {
      notifyErr('Couldn’t make the code', e)
    } finally {
      setBusy(null)
    }
  }

  /** Aprueba un pedido como un chofer del roster. Si otro teléfono ya está
   *  conectado como ese chofer, el server no lo desconecta sin preguntar:
   *  avisa (roster_connected) y recién con el OK se reintenta. */
  async function approve(r: DriverInvite, typed: string) {
    const name = rosterNameFor(typed)
    if (name === null) return
    setBusy(`approve:${r.id}`)
    try {
      let out
      try {
        out = await approveDriverRequest(r.id, name)
      } catch (e) {
        if (!(e instanceof DriverAppError) || e.code !== 'roster_connected')
          throw e
        if (!window.confirm(`${e.message} Approve anyway?`)) return
        out = await approveDriverRequest(r.id, name, true)
      }
      refresh()
      notifyOk(`${r.name} approved`,
        `Connected as ${out.invite.roster_name || name}`)
    } catch (e) {
      notifyErr('Couldn’t do that', e)
    } finally {
      setBusy(null)
    }
  }

  /** Con Twilio: el mismo chofer, un código nuevo y por SMS (el que está en
   *  pantalla deja de servir). */
  async function textIt(item: Shareable) {
    setBusy(`sms:${item.who}`)
    try {
      const out = await inviteDriver(item.who,
        isMasked(item.phone) ? '' : item.phone, true)
      setShare(null)
      refresh()
      notifyOk(`Code texted to ${item.who}`,
        out.sms?.simulated ? 'Twilio is in test mode: see the server log.'
          : undefined)
    } catch (e) {
      notifyErr('Couldn’t text the code', e)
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
            <span className="nf-units">
              {inv.phone ? `${fmtPhone(inv.phone)} · ` : ''}made {day(inv.created_at)}
            </span>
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
            onClick={() => makeCode(inv.roster_name,
              isMasked(inv.phone) ? '' : inv.phone)}>
            New code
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

  const head = (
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
      {!included && <PlanBadge feature="driver_app" className="drv-head-badge" />}
      {included && requests.length > 0 && (
        <span className="set-badge is-info drv-head-badge">
          {requests.length} waiting
        </span>
      )}
    </button>
  )

  if (!included) {
    return (
      <section className="card settings-card">
        {head}
        {open && (
          <div className="card-body">
            <p className="settings-help" style={{ marginTop: 0 }}>
              The driver app comes with the Fleet and Premium plans. Your
              organization is on the {plan.label} plan. To change plans,
              contact your account manager.
            </p>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="card settings-card">
      {head}

      {open && (
        <div className="card-body">
          {q.isPending ? (
            <Skeleton h={220} />
          ) : !data ? (
            <div className="empty mini"><p>Could not load the driver app.</p></div>
          ) : (
            <>
              {!smsOn && (
                <p className="drv-note">
                  {data.sms.mode === 'test'
                    ? 'Text messages are in test mode (Twilio dry run). '
                    : 'Text messages aren’t set up. '}
                  Share each code yourself with the Share button: WhatsApp,
                  a text or an email. With SMS (Twilio) on, drivers also
                  confirm their number by text and can sign back in with it.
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
                  placeholder="Mobile phone (optional)"
                  value={rPhone} onChange={(e) => setRPhone(e.target.value)} />
                <button className="btn btn-primary btn-xs"
                  disabled={!rName.trim() || busy !== null}
                  onClick={() => {
                    const name = rosterNameFor(rName)
                    if (name !== null) void makeCode(name, rPhone.trim())
                  }}>
                  {busy?.startsWith('invite:') ? 'Making…' : 'Make code'}
                </button>
              </div>
              <p className="settings-help" style={{ marginTop: 8 }}>
                You get a one-time code (valid {data.invite_days} days) to
                send them. They enter it in Rigsmith and see their truck right
                away. The phone only helps open WhatsApp on their chat.
              </p>
              {share && (
                <ShareBox item={share} smsOn={smsOn}
                  busy={busy !== null}
                  onTextIt={() => void textIt(share)}
                  onClose={() => setShare(null)} />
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
                    <button className="btn btn-ghost btn-xs"
                      disabled={!data.join.enabled}
                      onClick={() => void shareText('Rigsmith driver app',
                        data.join.message)
                        .catch(() => notifyErr('Couldn’t share'))}>
                      Share…
                    </button>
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
                  {requests.some((r) => !r.phone_verified) && (
                    <p className="settings-help" style={{ marginTop: 4 }}>
                      Approve only drivers you recognize: numbers marked “not
                      verified” weren’t confirmed by text.
                    </p>
                  )}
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
                                  {fmtPhone(r.phone)}
                                  {r.phone_verified ? '' : ' (not verified)'}
                                  {' · '}{day(r.created_at)}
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
                                onClick={() => void approve(r, pick)}>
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
                  <h3 className="settings-sub-h">Codes not used yet</h3>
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
                            title="For a new phone: a one-time code to sign in"
                            onClick={() => makeCode(d.roster_name, '')}>
                            New phone code
                          </button>
                          <button className="btn btn-ghost btn-xs"
                            disabled={busy !== null}
                            onClick={() => {
                              if (!window.confirm(`Disconnect ${d.roster_name}? `
                                + 'They stop seeing this shop in the app right '
                                + 'away.'))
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
