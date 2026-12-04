// "My unit" del chofer (v2.23): SUS unidades (las que el taller le asignó
// en el roster), cada una con su diagrama y la última calificación de cada
// llanta, cuándo le toca el PM y la inspección DOT, lo que está abierto en el
// taller (solo para ver) y los problemas ya reportados. Mientras el taller
// no lo aprueba (entró con el código del taller) ve solo la espera.
// Una cuenta, varios talleres: arriba elige el taller y abajo suma otro.
import { router } from 'expo-router'
import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { UnitDiagram } from '@/components/UnitDiagram'
import { Body, Button, Card, ErrorText, Eyebrow, Screen, Title } from '@/components/ui'
import type { DriverMe, DriverUnitView, DueStatus } from '@/lib/api'
import type { TireMap } from '@/lib/geometry'
import { useSession } from '@/lib/session'
import { colors, radius } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

const mi = (n: number) => `${Math.abs(n).toLocaleString('en-US')} mi`

function day(iso: string): string {
  // Fechas YYYY-MM-DD del server: sin zona, no correr al día anterior.
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

function pmLine(pm: DueStatus | null): { text: string; tone: string } {
  if (!pm || pm.status === 'never') {
    return { text: 'No PM on record yet', tone: colors.muted }
  }
  if (pm.to_due == null) {
    return { text: 'Waiting for a mileage reading', tone: colors.muted }
  }
  if (pm.to_due < 0) return { text: `Overdue by ${mi(pm.to_due)}`, tone: colors.bad }
  return { text: `Due in ${mi(pm.to_due)}`,
    tone: pm.status === 'upcoming' ? colors.fair : colors.text }
}

function dotLine(dot: DueStatus | null): { text: string; tone: string } {
  if (!dot || !dot.next_due_date || dot.to_due == null) {
    return { text: 'No annual inspection on record', tone: colors.muted }
  }
  if (dot.to_due < 0) {
    return { text: `Overdue since ${day(dot.next_due_date)}`, tone: colors.bad }
  }
  return { text: `Due ${day(dot.next_due_date)} · ${dot.to_due} days`,
    tone: dot.status === 'upcoming' ? colors.fair : colors.text }
}

const WO_STATUS: Record<string, string> = {
  open: 'Waiting', assigned: 'Assigned', in_progress: 'In progress',
}

function UnitDetail({ view }: { view: DriverUnitView }) {
  const map: TireMap = {}
  let last = ''
  for (const p of view.layout.walk) {
    const t = view.tires[p]
    if (!t) continue
    map[p] = t
    if (t.at && t.at > last) last = t.at
  }
  const pm = pmLine(view.pm)
  const dot = dotLine(view.dot)
  return (
    <>
      <Card>
        <UnitDiagram layout={view.layout} tires={map} width={250} />
        <Body muted style={{ textAlign: 'center' }}>
          {view.layout.label} · {last
            ? `tires checked ${day(last)}`
            : 'no tire inspection yet'}
        </Body>
      </Card>

      <Card>
        <Eyebrow>Next PM</Eyebrow>
        <Text style={[st.big, { color: pm.tone }]}>{pm.text}</Text>
        {view.pm?.next_due_miles != null && view.pm.to_due != null ? (
          <Body muted>
            {`At ${view.pm.next_due_miles.toLocaleString('en-US')} mi`}
            {view.pm.last_date ? ` · last one ${day(view.pm.last_date)}` : ''}
          </Body>
        ) : null}
      </Card>

      <Card>
        <Eyebrow>DOT annual inspection</Eyebrow>
        <Text style={[st.mid, { color: dot.tone }]}>{dot.text}</Text>
      </Card>

      {view.work_orders.length > 0 && (
        <Card>
          <Eyebrow>At the shop</Eyebrow>
          {view.work_orders.map((w) => (
            <View key={w.id} style={st.row}>
              <Text style={st.rowText} numberOfLines={2}>{w.title}</Text>
              <Text style={st.rowMeta}>
                {w.waiting_parts ? 'Waiting on parts'
                  : WO_STATUS[w.status] ?? w.status}
                {w.service_date ? ` · ${day(w.service_date)}` : ''}
              </Text>
            </View>
          ))}
        </Card>
      )}

      {view.open_defects > 0 && (
        <Card>
          <Eyebrow>{`Reported problems · ${view.open_defects} open`}</Eyebrow>
          {view.defects.slice(0, 5).map((d) => (
            <View key={d.id} style={st.row}>
              <Text style={st.rowText} numberOfLines={2}>{d.detail}</Text>
              <Text style={st.rowMeta}>{day(d.date)}</Text>
            </View>
          ))}
          <Body muted>Already reported: no need to report these again.</Body>
        </Card>
      )}
    </>
  )
}

/** Talleres de la cuenta (chips) + "Add a shop". Con uno solo, solo el
 *  botón. */
function ShopBar({ me, shopId, onPick }: {
  me: DriverMe
  shopId: number | null
  onPick: (id: number) => void
}) {
  if (me.shops.length < 2) return null
  return (
    <View style={st.switch}>
      {me.shops.map((s) => (
        <Pressable key={s.id} onPress={() => onPick(s.id)}
          accessibilityRole="tab"
          accessibilityState={{ selected: s.id === shopId }}
          style={[st.chip, s.id === shopId && st.chipOn]}>
          <Text style={st.chipText} numberOfLines={1}>{s.name}</Text>
          {s.status !== 'active' || !s.available ? (
            <Text style={st.chipMeta}>
              {!s.available ? 'not on plan' : 'waiting'}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  )
}

function AddShopButton() {
  return (
    <Button variant="ghost" title="Add a shop"
      onPress={() => router.push('/add-shop')} />
  )
}

export function DriverHome() {
  const {
    api, unit, setUnit, shopId, setShop, refreshToken, notice, clearNotice,
  } = useSession()
  // `asked`: con qué taller se pidió. Al cambiar de taller, la respuesta
  // anterior queda vieja: no se muestra ni se usa para elegir.
  const q = useAsync(() => api.me().then((d) => ({ d, asked: shopId })), [api])
  const fresh = q.data && q.data.asked === shopId ? q.data.d : null
  const me = { ...q, data: fresh }
  const shop = fresh?.shop ?? null
  const units = shop?.units ?? []
  const current = units.find((u) => u.unit === unit) ?? units[0]
  const view = useAsync(
    current ? () => api.myUnit(current.unit) : null, [api, current?.unit])

  // Sesión deslizante: el server manda un token renovado.
  useEffect(() => { void refreshToken(q.data?.d.token) }, [q.data, refreshToken])

  // El server confirma el taller elegido (o, con uno solo, lo elige él);
  // si el elegido ya no está, el primero que funcione.
  useEffect(() => {
    if (!fresh || fresh.shops.length === 0) return
    if (fresh.shop) {
      if (shopId !== fresh.shop.id) void setShop(fresh.shop.id)
      return
    }
    const pick = fresh.shops.find((s) => s.status === 'active' && s.available)
      ?? fresh.shops[0]
    void setShop(pick.id)
  }, [fresh, shopId, setShop])

  // La unidad elegida vive en la sesión (la usa la inspección).
  useEffect(() => {
    if (current && current.unit !== unit) void setUnit(current.unit)
  }, [current, unit, setUnit])

  if (!me.data) {
    return (
      <Screen>
        <Eyebrow>My unit</Eyebrow>
        {me.error ? (
          <>
            <ErrorText>{me.error}</ErrorText>
            <Button title="Try again" onPress={me.reload} />
          </>
        ) : <Body muted>Loading…</Body>}
      </Screen>
    )
  }

  const bar = (
    <>
      {notice ? (
        <Card>
          <Body>{notice}</Body>
          <Button variant="ghost" title="OK" onPress={clearNotice} />
        </Card>
      ) : null}
      <ShopBar me={me.data} shopId={shop?.id ?? shopId}
        onPick={(id) => void setShop(id)} />
    </>
  )

  if (me.data.shops.length === 0) {
    return (
      <Screen>
        <Eyebrow>My unit</Eyebrow>
        <Title>No shop yet</Title>
        <Card>
          <Body>
            You’re not connected to any shop right now. Ask the shop that
            services your truck for a code.
          </Body>
          <Button title="Add a shop" onPress={() => router.push('/add-shop')} />
          <Button variant="ghost" title="Check again" onPress={me.reload}
            loading={me.loading} />
        </Card>
      </Screen>
    )
  }

  if (!shop) {
    return (
      <Screen>
        <Eyebrow>My unit</Eyebrow>
        {bar}
        <Body muted>Loading your shop…</Body>
      </Screen>
    )
  }

  if (!shop.available) {
    return (
      <Screen>
        <Eyebrow>{shop.name}</Eyebrow>
        <Title>Not available</Title>
        {bar}
        <Card>
          <Body>
            {`${shop.name}’s Rigsmith plan doesn’t include the driver app `
              + 'right now. Ask them about it.'}
          </Body>
          <Button title="Check again" onPress={me.reload} loading={me.loading} />
        </Card>
        <AddShopButton />
      </Screen>
    )
  }

  if (shop.status === 'pending_approval') {
    return (
      <Screen>
        <Eyebrow>{shop.name}</Eyebrow>
        <Title>Waiting for approval</Title>
        {bar}
        <Card>
          <Body>
            {`${shop.name} needs to confirm who you are before you see your `
              + 'truck. Check again after they approve you.'}
          </Body>
          <Button title="Check again" onPress={me.reload} loading={me.loading} />
        </Card>
        <AddShopButton />
      </Screen>
    )
  }

  if (!current) {
    return (
      <Screen>
        <Eyebrow>{shop.name}</Eyebrow>
        <Title>No unit yet</Title>
        {bar}
        <Card>
          <Body>
            {`You’re connected, but ${shop.name} hasn’t assigned you a truck `
              + 'in the roster yet. Ask them to add it.'}
          </Body>
          <Button title="Check again" onPress={me.reload} loading={me.loading} />
        </Card>
        <AddShopButton />
      </Screen>
    )
  }

  return (
    <Screen>
      <View>
        <Eyebrow>{`My unit · ${shop.name}`}</Eyebrow>
        <Title>{current.unit}</Title>
        {current.title ? <Body muted>{current.title}</Body> : null}
      </View>
      {bar}

      {units.length > 1 && (
        <View style={st.switch}>
          {units.map((u) => (
            <Pressable key={u.unit} onPress={() => setUnit(u.unit)}
              accessibilityRole="tab"
              accessibilityState={{ selected: u.unit === current.unit }}
              style={[st.chip, u.unit === current.unit && st.chipOn]}>
              <Text style={st.chipText}>
                {`${u.kind === 'trailer' ? 'Trailer' : 'Truck'} ${u.unit}`}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {view.error ? <ErrorText>{view.error}</ErrorText> : null}
      {view.data && view.data.unit === current.unit
        ? <UnitDetail view={view.data} />
        : !view.error && <Body muted>Loading your unit…</Body>}

      <Button title="Start inspection" onPress={() => router.push('/inspect')} />
      <AddShopButton />
    </Screen>
  )
}

const st = StyleSheet.create({
  big: { fontSize: 22, fontWeight: '800' },
  mid: { fontSize: 17, fontWeight: '700' },
  switch: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.sm,
    borderWidth: 1.5, borderColor: colors.borderStrong,
  },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.surface2 },
  chipText: { color: colors.text, fontWeight: '700' },
  chipMeta: { color: colors.muted, fontSize: 11, marginTop: 1 },
  row: {
    flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingVertical: 9,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  rowText: { color: colors.text, flex: 1, fontSize: 14 },
  rowMeta: { color: colors.muted, fontSize: 12 },
})
