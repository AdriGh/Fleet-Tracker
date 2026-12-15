// Cuenta: quién está conectado y a qué servidor.
// Personal del taller: usuario, rol y plan, y (con permiso de roster y plan
// Fleet o Premium) invitar choferes desde el teléfono.
// Chofer (v2.23): su cuenta (una sola) y sus talleres: sumar otro o dejar
// uno. Cada taller maneja su conexión desde Settings → Driver app.
//
// Estilo fusión (spec §6.5): los datos en filas KeyValue dentro de una celda,
// cada taller del chofer en su celda con su chip de estado, y el único rojo
// es "Leave" (destructivo) y el aviso de un error que bloquea.
import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, Platform, View } from 'react-native'

import {
  Button, Cell, KeyValue, Notice, Screen, ScreenHeader, SectionHeader, StatusChip,
  Txt, type IconName, type Status,
} from '@/components/ui'
import type { DriverShop } from '@/lib/api'
import { useSession } from '@/lib/session'
import { makeStyles, sp } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

const useStyles = makeStyles(() => ({
  // KeyValue no trae relleno lateral: dentro de una Cell pad 0 lo pone esto.
  rows: { paddingHorizontal: sp[4] },
  shopHead: { flexDirection: 'row', alignItems: 'center', gap: sp[3] },
  grow: { flex: 1 },
}))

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

/** Estado de un taller del chofer, con el texto de siempre. Punteado es
 * "falta algo" (el plan no trae la app); ámbar, "espera". */
function shopState(s: DriverShop): { status: Status; label: string; icon?: IconName } {
  if (!s.available) return { status: 'missing', label: 'Not on their plan' }
  if (s.status !== 'active') return { status: 'warn', label: 'Waiting for approval', icon: 'clock' }
  return { status: 'ok', label: s.roster_name ? `Connected as ${s.roster_name}` : 'Connected' }
}

export default function Account() {
  const st = useStyles()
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
  const signOutButton = (
    <Button kind="outline" size="md" icon="signout" title="Sign out" onPress={async () => {
      await signOut()
      router.replace(isDriver ? '/join' : '/login')
    }} />
  )
  return (
    <Screen gap={16}>
      <ScreenHeader eyebrow="Account"
        title={account?.name || user?.name || user?.username || 'Signed in'} />
      {isDriver ? (
        <>
          <Cell pad={0} gap={0}>
            <View style={st.rows}>
              <KeyValue label="Phone" tabular value={account
                ? `${account.phone}${account.phone_verified ? '' : ' · not verified'}`
                : wait(me.loading)} />
              <KeyValue label="Server" value={api.base} last />
            </View>
          </Cell>

          <SectionHeader title="Your shops" />
          {me.data && me.data.shops.length === 0 && (
            <Txt tone="ink2">You’re not connected to any shop right now.</Txt>
          )}
          {(me.data?.shops ?? []).map((s) => {
            const state = shopState(s)
            return (
              <Cell key={s.id}>
                <View style={st.shopHead}>
                  <Txt v="rowTitle" style={st.grow}>{s.name}</Txt>
                  {/* El nombre accesible dice qué taller se deja. */}
                  <Button kind="danger" size="md" title="Leave"
                    accessibilityLabel={`Leave ${s.name}`}
                    loading={leaving === s.id} disabled={leaving !== null}
                    onPress={() => void leave(s)} />
                </View>
                <StatusChip status={state.status} label={state.label} icon={state.icon} />
              </Cell>
            )
          })}
          {error ? <Notice tone="urgent">{error}</Notice> : null}
          <Button size="md" icon="plus" title="Add a shop"
            onPress={() => router.push('/add-shop')} />
          <Txt v="meta">
            One account for all your shops. New phone? Ask one of your shops
            for a code and enter it on the new phone.
          </Txt>
          {signOutButton}
        </>
      ) : (
        <>
          <Cell pad={0} gap={0}>
            <View style={st.rows}>
              <KeyValue label="Username" value={user?.username ?? '—'} />
              <KeyValue label="Role" value={user?.role ?? '—'} />
              <KeyValue label="Plan" value={status.data?.plan?.label ?? wait(status.loading)} />
              <KeyValue label="Server" value={api.base} last />
            </View>
          </Cell>
          {canInvite && (
            <Cell>
              <Txt>
                Invite your drivers: make a code and send it from your phone
                in a chat or a text message.
              </Txt>
              <Button size="md" icon="plus" title="Invite drivers"
                onPress={() => router.push('/drivers')} />
            </Cell>
          )}
          <Txt v="meta">
            Shop staff accounts see the whole fleet. Drivers join with a code
            from their shop (Settings → Driver app on the web).
          </Txt>
          {signOutButton}
        </>
      )}
    </Screen>
  )
}
