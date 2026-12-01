// Cuenta: quién está conectado, a qué servidor y con qué taller.
// Personal del taller: usuario, rol y plan. Chofer (v2.23): su taller, su
// nombre en el roster y su teléfono (enmascarado); la conexión la maneja el
// taller desde Settings → Driver app.
import { router } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import { Body, Button, Card, Eyebrow, Screen, Title } from '@/components/ui'
import { useSession } from '@/lib/session'
import { colors } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.row}>
      <Text style={st.label}>{label}</Text>
      <Text style={st.value}>{value}</Text>
    </View>
  )
}

export default function Account() {
  const { api, session, signOut, isDriver } = useSession()
  const status = useAsync(isDriver ? null : () => api.status(), [api, isDriver])
  const me = useAsync(isDriver ? () => api.me() : null, [api, isDriver])
  const user = session?.user
  const wait = (loading: boolean) => (loading ? '…' : '—')

  return (
    <Screen>
      <Eyebrow>Account</Eyebrow>
      <Title>{user?.name || user?.username || 'Signed in'}</Title>
      {isDriver ? (
        <>
          <Card>
            <Row label="Shop" value={me.data?.shop ?? session?.shop ?? wait(me.loading)} />
            <Row label="Driver" value={me.data?.user.roster_name || wait(me.loading)} />
            <Row label="Phone" value={me.data?.user.phone ?? wait(me.loading)} />
            <Row label="Status" value={me.data
              ? (me.data.status === 'active' ? 'Connected' : 'Waiting for approval')
              : wait(me.loading)} />
            <Row label="Server" value={api.base} />
          </Card>
          <Body muted>
            Your shop manages this connection. New phone? Sign out and sign in
            again with your number.
          </Body>
        </>
      ) : (
        <>
          <Card>
            <Row label="Username" value={user?.username ?? '—'} />
            <Row label="Role" value={user?.role ?? '—'} />
            <Row label="Plan" value={status.data?.plan?.label ?? wait(status.loading)} />
            <Row label="Server" value={api.base} />
          </Card>
          <Body muted>
            Shop staff accounts see the whole fleet. Drivers join from the
            invite their shop texts them, or with the shop code (Settings →
            Driver app on the web).
          </Body>
        </>
      )}
      <Button variant="ghost" title="Sign out" onPress={async () => {
        await signOut()
        router.replace(isDriver ? '/join' : '/login')
      }} />
    </Screen>
  )
}

const st = StyleSheet.create({
  row: {
    flexDirection: 'row', justifyContent: 'space-between', gap: 12,
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  label: { color: colors.muted, fontWeight: '700', fontSize: 12, textTransform: 'uppercase' },
  value: { color: colors.text, flexShrink: 1, textAlign: 'right' },
})
