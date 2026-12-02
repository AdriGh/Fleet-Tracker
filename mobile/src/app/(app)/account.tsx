// Cuenta: quién está conectado y a qué servidor.
// Personal del taller: usuario, rol y plan, y (con permiso de roster y plan
// Fleet o Premium) invitar choferes desde el teléfono.
// Chofer (v2.23): su cuenta (una sola) y sus talleres: sumar otro o dejar
// uno. Cada taller maneja su conexión desde Settings → Driver app.
import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, Platform, StyleSheet, Text, View } from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Screen, Title,
} from '@/components/ui'
import type { DriverShop } from '@/lib/api'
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

/** Confirmación nativa (en web, la del navegador). */
function confirm(title: string, message: string, ok: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false)
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

function shopState(s: DriverShop): string {
  if (!s.available) return 'Not on their plan'
  if (s.status !== 'active') return 'Waiting for approval'
  return s.roster_name ? `Connected as ${s.roster_name}` : 'Connected'
}

export default function Account() {
  const { api, session, signOut, isDriver, shopId, setShop } = useSession()
  const status = useAsync(isDriver ? null : () => api.status(), [api, isDriver])
  const me = useAsync(isDriver ? () => api.me() : null, [api, isDriver])
  const [leaving, setLeaving] = useState<number | null>(null)
  const [error, setError] = useState('')
  const user = session?.user
  const wait = (loading: boolean) => (loading ? '…' : '—')
  const canInvite = !isDriver && !!status.data
    && (user?.role === 'admin' || status.data.scopes.includes('tms.edit'))
    && !!status.data.plan?.features.includes('driver_app')

  async function leave(s: DriverShop) {
    if (!await confirm(`Leave ${s.name}?`,
      'You stop seeing this shop’s trucks. To come back you need a new code '
        + 'from them.', 'Leave')) return
    setLeaving(s.id)
    setError('')
    try {
      const r = await api.leaveShop(s.id)
      if (s.id === shopId) await setShop(r.shops[0]?.id ?? null)
      me.reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t leave the shop')
    } finally {
      setLeaving(null)
    }
  }

  const account = me.data?.account
  return (
    <Screen>
      <Eyebrow>Account</Eyebrow>
      <Title>{account?.name || user?.name || user?.username || 'Signed in'}</Title>
      {isDriver ? (
        <>
          <Card>
            <Row label="Phone" value={account
              ? `${account.phone}${account.phone_verified ? '' : ' · not verified'}`
              : wait(me.loading)} />
            <Row label="Server" value={api.base} />
          </Card>

          <Eyebrow>Your shops</Eyebrow>
          {me.data && me.data.shops.length === 0 && (
            <Body muted>You’re not connected to any shop right now.</Body>
          )}
          {(me.data?.shops ?? []).map((s) => (
            <Card key={s.id}>
              <View style={st.shopHead}>
                <View style={{ flex: 1 }}>
                  <Text style={st.shopName}>{s.name}</Text>
                  <Text style={st.shopMeta}>{shopState(s)}</Text>
                </View>
                <Button variant="ghost" title="Leave"
                  loading={leaving === s.id} disabled={leaving !== null}
                  onPress={() => void leave(s)} />
              </View>
            </Card>
          ))}
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Add a shop" onPress={() => router.push('/add-shop')} />
          <Body muted>
            One account for all your shops. New phone? Ask one of your shops
            for a code and enter it on the new phone.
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
          {canInvite && (
            <Card>
              <Body>
                Invite your drivers: make a code and send it from your phone
                with WhatsApp or a text.
              </Body>
              <Button title="Invite drivers" onPress={() => router.push('/drivers')} />
            </Card>
          )}
          <Body muted>
            Shop staff accounts see the whole fleet. Drivers join with a code
            from their shop (Settings → Driver app on the web).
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
  shopHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shopName: { color: colors.text, fontWeight: '800', fontSize: 16 },
  shopMeta: { color: colors.muted, fontSize: 13, marginTop: 2 },
})
