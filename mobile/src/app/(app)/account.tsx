// Cuenta: quién está conectado, a qué servidor y con qué plan del taller.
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
  const { api, session, signOut } = useSession()
  const status = useAsync(() => api.status(), [api])
  const user = session?.user

  return (
    <Screen>
      <Eyebrow>Account</Eyebrow>
      <Title>{user?.name || user?.username || 'Signed in'}</Title>
      <Card>
        <Row label="Username" value={user?.username ?? '—'} />
        <Row label="Role" value={user?.role ?? '—'} />
        <Row label="Plan" value={status.data?.plan?.label ?? (status.loading ? '…' : '—')} />
        <Row label="Server" value={api.base} />
      </Card>
      <Body muted>
        Shop staff accounts see the whole fleet. Driver accounts, by
        invitation from the shop, are coming next.
      </Body>
      <Button variant="ghost" title="Sign out" onPress={async () => {
        await signOut()
        router.replace('/login')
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
