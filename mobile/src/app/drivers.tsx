// Personal del taller: invitar choferes desde el teléfono (v2.23). Genera
// el código de un chofer del roster y lo manda con la hoja de compartir del
// teléfono (WhatsApp, mensajes, email…), comparte el código del taller y
// aprueba o rechaza pedidos. Lo mismo que Settings → Driver app en la web
// (allá además: QR, desconectar y códigos sin usar). Pide permiso de roster
// (tms.edit) y plan Fleet o Premium: el backend corta igual.
import { Redirect, router } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Platform, Pressable, Share, StyleSheet, Text, TextInput, View,
} from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Screen, Title,
} from '@/components/ui'
import { ApiError } from '@/lib/api'
import type { DriverInviteRow, InviteOut } from '@/lib/api'
import { confirm } from '@/lib/confirm'
import { useSession } from '@/lib/session'
import { colors, radius } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

/** Hoja de compartir del teléfono. En web (desarrollo) cae a copiar. */
async function shareMessage(message: string): Promise<string> {
  try {
    await Share.share({ message })
    return ''
  } catch {
    if (Platform.OS === 'web' && globalThis.navigator?.clipboard) {
      try {
        await globalThis.navigator.clipboard.writeText(message)
        return 'Message copied. Paste it in WhatsApp or a text.'
      } catch {
        /* sin permiso para copiar: abajo */
      }
    }
    return 'Couldn’t open sharing here. Send the code above by hand.'
  }
}

function RosterSearch({ names, placeholder, onPick, busy }: {
  names: string[]
  placeholder: string
  onPick: (name: string) => void
  busy: boolean
}) {
  const [q, setQ] = useState('')
  const hits = q.trim()
    ? names.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase()))
    : names
  return (
    <View style={{ gap: 6 }}>
      <TextInput placeholder={placeholder} value={q} onChangeText={setQ}
        placeholderTextColor={colors.muted} style={st.search}
        autoCorrect={false} />
      {hits.slice(0, 8).map((n) => (
        <Pressable key={n} disabled={busy} onPress={() => onPick(n)}
          accessibilityRole="button" style={st.pick}>
          <Text style={st.pickText}>{n}</Text>
        </Pressable>
      ))}
      {hits.length === 0 && <Body muted>No driver in the roster matches.</Body>}
    </View>
  )
}

export default function Drivers() {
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

  // Un pedido nuevo aparece solo: con la pantalla abierta se vuelve a pedir
  // cada 30 s, en silencio (no parpadea ni borra los mensajes ni el código
  // que está en pantalla).
  const loaded = over.data !== null
  const refreshOver = over.refresh
  useEffect(() => {
    if (!loaded) return
    const timer = setInterval(refreshOver, 30_000)
    return () => clearInterval(timer)
  }, [loaded, refreshOver])

  if (ready && (!session || isDriver)) return <Redirect href="/" />

  /** `fn` devuelve false si el usuario canceló (ni mensaje ni recarga) o,
   *  si el mensaje de éxito depende de la respuesta, ese mensaje. */
  async function act(fn: () => Promise<unknown>, ok = '') {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      const done = await fn()
      if (done === false) return
      const note = typeof done === 'string' ? done : ok
      if (note) setMsg(note)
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
      // El nombre, como lo guardó el server (la escritura del roster).
      setMade({ ...out, who: out.invite?.roster_name || name })
    })
  }

  /** Aprueba un pedido como un chofer del roster. Si otro teléfono ya está
   *  conectado como ese chofer, el server no lo desconecta sin preguntar:
   *  avisa (roster_connected) y recién con el OK se reintenta. */
  async function approve(r: DriverInviteRow, name: string) {
    await act(async () => {
      let out
      try {
        out = await api.approveRequest(r.id, name)
      } catch (e) {
        if (!(e instanceof ApiError) || e.code !== 'roster_connected') throw e
        if (!await confirm(`Approve as ${name}?`, e.message, 'Approve')) {
          return false
        }
        out = await api.approveRequest(r.id, name, true)
      }
      setApproving(null)
      return `${r.name} approved as ${out.invite?.roster_name || name}`
    })
  }

  async function share(message: string) {
    const note = await shareMessage(message)
    if (note) setMsg(note)
  }

  const planBlocked = over.error && /plan/i.test(over.error)
  const data = over.data

  return (
    <Screen>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Eyebrow>Driver app</Eyebrow>
        <Title>Invite drivers</Title>
        <Body muted>
          Make a code for a driver and send it from your phone. They enter
          it in Rigsmith and see their truck right away.
        </Body>
      </View>

      {over.error ? (
        <Card>
          <ErrorText>{planBlocked
            ? 'The driver app comes with the Fleet and Premium plans.'
            : over.error}</ErrorText>
          {!planBlocked && <Button title="Try again" onPress={over.reload} />}
        </Card>
      ) : !data ? (
        <Body muted>Loading…</Body>
      ) : (
        <>
          {msg ? <Body>{msg}</Body> : null}
          {error ? <ErrorText>{error}</ErrorText> : null}

          {made ? (
            <Card>
              <Eyebrow>{`Code for ${made.who}`}</Eyebrow>
              <Text style={st.code}>{made.code}</Text>
              <Body muted>{made.message}</Body>
              <Button title="Share" onPress={() => void share(made.message)} />
              <Body muted>
                {`Works once and expires in ${data.invite_days} days.`}
                {made.replaces ? ' When they use it, their old phone '
                  + 'disconnects.' : ''}
              </Body>
              <Button variant="ghost" title="Done" onPress={() => setMade(null)} />
            </Card>
          ) : (
            <Card>
              <Eyebrow>Pick a driver from the roster</Eyebrow>
              {roster.error ? <ErrorText>{roster.error}</ErrorText> : null}
              <RosterSearch names={names} busy={busy}
                placeholder="Search the roster" onPick={(n) => void invite(n)} />
            </Card>
          )}

          <Card>
            <Eyebrow>Shop code</Eyebrow>
            <Text style={[st.code, !data.join.enabled && st.codeOff]}>
              {data.join.code}
            </Text>
            <Body muted>
              {data.join.enabled
                ? 'Drivers who enter this code ask to join. You approve them '
                  + 'here or on the web.'
                : 'Turned off in Settings → Driver app on the web.'}
            </Body>
            {data.join.enabled && (
              <Button variant="ghost" title="Share shop code"
                onPress={() => void share(data.join.message)} />
            )}
          </Card>

          {data.requests.length > 0 && (
            <>
              <Eyebrow>Waiting for approval</Eyebrow>
              {data.requests.map((r: DriverInviteRow) => (
                <Card key={r.id}>
                  <Text style={st.reqName}>{r.name}</Text>
                  <Text style={st.reqMeta}>
                    {r.phone}{r.phone_verified ? '' : ' · number not verified'}
                  </Text>
                  {approving === r.id ? (
                    <RosterSearch names={names} busy={busy}
                      placeholder={`Who is ${r.name} in the roster?`}
                      onPick={(n) => void approve(r, n)} />
                  ) : (
                    <View style={st.reqActions}>
                      <Button title="Approve…" disabled={busy}
                        onPress={() => setApproving(r.id)} />
                      <Button variant="ghost" title="Decline" disabled={busy}
                        onPress={() => void act(() => api.declineInvite(r.id),
                          'Request declined')} />
                    </View>
                  )}
                </Card>
              ))}
            </>
          )}

          {!data.sms.on && (
            <Body muted>
              Text messages aren’t set up on the server, so you send each code
              yourself. Disconnecting drivers and codes not used yet are in
              Settings → Driver app on the web.
            </Body>
          )}
        </>
      )}
      <Button variant="ghost" title="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} />
    </Screen>
  )
}

const st = StyleSheet.create({
  code: {
    color: colors.text, fontSize: 28, fontWeight: '800', letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },
  codeOff: { color: colors.muted, textDecorationLine: 'line-through' },
  search: {
    borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm,
    paddingHorizontal: 12, paddingVertical: 10, color: colors.text,
    backgroundColor: colors.surface2,
  },
  pick: {
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  pickText: { color: colors.text, fontWeight: '700' },
  reqName: { color: colors.text, fontWeight: '800', fontSize: 16 },
  reqMeta: { color: colors.muted, fontSize: 13 },
  reqActions: { flexDirection: 'row', gap: 8 },
})
