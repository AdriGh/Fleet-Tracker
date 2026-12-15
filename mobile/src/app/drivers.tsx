// Personal del taller: invitar choferes desde el teléfono (v2.23). Genera
// el código de un chofer del roster y lo manda con la hoja de compartir del
// teléfono (chat, mensajes, email…), comparte el código del taller y
// aprueba o rechaza pedidos. Lo mismo que Settings → Driver app en la web
// (allá además: QR, desconectar y códigos sin usar). Pide permiso de roster
// (tms.edit) y plan Fleet o Premium: el backend corta igual.
//
// Estilo fusión (spec §6.4): cada bloque es una celda con su cabecera de
// sección; los códigos van en mono grande; el roster es una lista de filas.
// El único rojo es el aviso de un error que bloquea.
import { Redirect, router } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, Platform, Share, View } from 'react-native'

import {
  Button, Cell, ErrorState, Field, ListRow, LoadingState, Notice, Screen, ScreenHeader,
  SectionHeader, StatusCard, StatusChip, Txt,
} from '@/components/ui'
import type { DriverInviteRow, InviteOut } from '@/lib/api'
import { useSession } from '@/lib/session'
import { lines, makeStyles, sizes, sp } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

const useStyles = makeStyles((t) => ({
  // Cuerpo de una celda pad 0, debajo de su SectionHeader inset.
  body: { paddingHorizontal: sp[4], paddingBottom: sp[4], gap: sp[3] },
  search: { paddingHorizontal: sp[4], paddingBottom: sp[2] },
  noMatch: { minHeight: sizes.row, justifyContent: 'center', paddingHorizontal: sp[4] },
  codeOffRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: sp[3], rowGap: sp[2],
  },
  struck: { textDecorationLine: 'line-through' },
  reqActions: { flexDirection: 'row', gap: sp[2], paddingHorizontal: sp[4], paddingBottom: sp[4] },
  half: { flex: 1 },
  reqDivider: { height: lines.hair, marginLeft: sp[4], backgroundColor: t.c.line },
}))

/** Hoja de compartir del teléfono. En web (desarrollo) cae a copiar. */
async function shareMessage(message: string): Promise<string> {
  try {
    await Share.share({ message })
    return ''
  } catch {
    if (Platform.OS === 'web' && globalThis.navigator?.clipboard) {
      try {
        await globalThis.navigator.clipboard.writeText(message)
        return 'Message copied. Paste it in a chat or a text message.'
      } catch {
        /* sin permiso para copiar: abajo */
      }
    }
    return 'Couldn’t open sharing here. Send the code above by hand.'
  }
}

/** Buscador del roster: un campo sin etiqueta visible (la cabecera de la
 * celda ya dice qué es) y hasta 8 filas. Va dentro de una Cell pad 0. */
function RosterSearch({ names, label, placeholder, onPick, busy }: {
  names: string[]
  label: string
  placeholder: string
  onPick: (name: string) => void
  busy: boolean
}) {
  const st = useStyles()
  const [q, setQ] = useState('')
  const hits = q.trim()
    ? names.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase()))
    : names
  const shown = hits.slice(0, 8)
  return (
    <View>
      <View style={st.search}>
        <Field label={label} hideLabel placeholder={placeholder} value={q} onChangeText={setQ}
          autoCapitalize="none" autoCorrect={false} inputMode="search" returnKeyType="search" />
      </View>
      {/* Elegir un chofer hace su código (no navega): rol de botón. Mientras
          se hace uno, las filas quedan deshabilitadas y se anuncian así. */}
      {shown.map((n, i) => (
        <ListRow key={n} role="button" title={n} chevron disabled={busy}
          last={i === shown.length - 1} onPress={() => onPick(n)} />
      ))}
      {hits.length === 0 && (
        <View style={st.noMatch}>
          <Txt v="meta">No driver in the roster matches.</Txt>
        </View>
      )}
    </View>
  )
}

export default function Drivers() {
  const st = useStyles()
  const { ready, session, isDriver, api } = useSession()
  const over = useAsync(session && !isDriver ? () => api.driverApp() : null,
    [api, session, isDriver])
  const roster = useAsync(session && !isDriver ? () => api.rosterNames() : null,
    [api, session, isDriver])
  const [made, setMade] = useState<(InviteOut & { who: string }) | null>(null)
  const [approving, setApproving] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const names = useMemo(() => roster.data ?? [], [roster.data])

  // La confirmación ("… approved as …", "Request declined") aparece arriba,
  // lejos del botón tocado: el lector de pantalla la dice (iOS y Android).
  useEffect(() => {
    if (msg) AccessibilityInfo.announceForAccessibility(msg)
  }, [msg])

  if (ready && (!session || isDriver)) return <Redirect href="/" />

  async function act(fn: () => Promise<unknown>, ok = '') {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      await fn()
      if (ok) setMsg(ok)
      over.reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function invite(name: string) {
    await act(async () => {
      const out = await api.inviteDriver(name)
      setMade({ ...out, who: name })
    })
  }

  async function share(message: string) {
    const note = await shareMessage(message)
    if (note) setMsg(note)
  }

  const planBlocked = over.error && /plan/i.test(over.error)
  const data = over.data

  return (
    <Screen inTabs={false} gap={16}>
      <ScreenHeader eyebrow="Driver app" title="Invite drivers"
        sub={'Make a code for a driver and send it from your phone. They enter '
          + 'it in Rigsmith and see their truck right away.'} />

      {over.error ? (
        planBlocked ? (
          <StatusCard title="The driver app comes with the Fleet and Premium plans." />
        ) : (
          <ErrorState message={over.error} onRetry={over.reload} retrying={over.loading} />
        )
      ) : !data ? (
        <LoadingState label="Loading…" />
      ) : (
        <>
          {/* La confirmación aparece lejos del botón tocado: región viva (en
              web; en iOS y Android además la anuncia el efecto de arriba). */}
          {msg ? <Notice live>{msg}</Notice> : null}
          {error ? <Notice tone="urgent">{error}</Notice> : null}

          {made ? (
            <Cell pad={0} gap={0}>
              <SectionHeader inset title={`Code for ${made.who}`} />
              <View style={st.body}>
                <Txt v="code" selectable>{made.code}</Txt>
                <Txt v="bodyL" tone="ink2">{made.message}</Txt>
                <Button title="Share" icon="share" onPress={() => void share(made.message)} />
                <Txt v="meta">
                  {`Works once and expires in ${data.invite_days} days.`}
                  {made.replaces ? ' When they use it, their old phone '
                    + 'disconnects.' : ''}
                </Txt>
                <Button kind="outline" size="md" title="Done" onPress={() => setMade(null)} />
              </View>
            </Cell>
          ) : roster.error ? (
            // El roster no cargó: sin nombres, el buscador no sirve. Error de
            // carga, no urgente, con "Try again" (la misma llamada).
            <View>
              <SectionHeader title="Pick a driver from the roster" />
              <ErrorState message={roster.error} onRetry={roster.reload}
                retrying={roster.loading} />
            </View>
          ) : (
            <Cell pad={0} gap={0}>
              <SectionHeader inset title="Pick a driver from the roster" />
              <RosterSearch names={names} busy={busy} label="Search the roster"
                placeholder="Search the roster" onPick={(n) => void invite(n)} />
            </Cell>
          )}

          <Cell pad={0} gap={0}>
            <SectionHeader inset title="Shop code" />
            <View style={st.body}>
              {data.join.enabled ? (
                <Txt v="code" selectable>{data.join.code}</Txt>
              ) : (
                // Apagado: el código tachado y el chip "Off" (el tachado no
                // se lee en voz alta; el chip sí).
                <View style={st.codeOffRow}>
                  <Txt v="code" tone="ink2" selectable style={st.struck}>{data.join.code}</Txt>
                  <StatusChip status="neutral" label="Off" />
                </View>
              )}
              <Txt tone="ink2">
                {data.join.enabled
                  ? 'Drivers who enter this code ask to join. You approve them '
                    + 'here or on the web.'
                  : 'Turned off in Settings → Driver app on the web.'}
              </Txt>
              {data.join.enabled && (
                <Button kind="outline" size="md" icon="share" title="Share shop code"
                  onPress={() => void share(data.join.message)} />
              )}
            </View>
          </Cell>

          {data.requests.length > 0 && (
            <Cell pad={0} gap={0}>
              <SectionHeader inset title="Waiting for approval"
                detail={String(data.requests.length)} />
              {data.requests.map((r: DriverInviteRow, i) => (
                <View key={r.id}>
                  <ListRow title={r.name} last metaTabular
                    meta={`${r.phone}${r.phone_verified ? '' : ' · number not verified'}`} />
                  {approving === r.id ? (
                    <RosterSearch names={names} busy={busy}
                      label={`Who is ${r.name} in the roster?`}
                      placeholder={`Who is ${r.name} in the roster?`}
                      onPick={(n) => void act(async () => {
                        await api.approveRequest(r.id, n)
                        setApproving(null)
                      }, `${r.name} approved as ${n}`)} />
                  ) : (
                    <View style={st.reqActions}>
                      {/* El nombre accesible dice a quién se aprueba o rechaza. */}
                      <View style={st.half}>
                        <Button size="md" title="Approve…" disabled={busy}
                          accessibilityLabel={`Approve ${r.name}…`}
                          onPress={() => setApproving(r.id)} />
                      </View>
                      <View style={st.half}>
                        <Button kind="outline" size="md" title="Decline" disabled={busy}
                          accessibilityLabel={`Decline ${r.name}`}
                          onPress={() => void act(() => api.declineInvite(r.id),
                            'Request declined')} />
                      </View>
                    </View>
                  )}
                  {i < data.requests.length - 1 ? <View style={st.reqDivider} /> : null}
                </View>
              ))}
            </Cell>
          )}

          {!data.sms.on && (
            <Txt v="meta">
              Text messages aren’t set up on the server, so you send each code
              yourself. Disconnecting drivers and codes not used yet are in
              Settings → Driver app on the web.
            </Txt>
          )}
        </>
      )}
      <Button kind="outline" size="md" icon="chevronLeft" title="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} />
    </Screen>
  )
}
