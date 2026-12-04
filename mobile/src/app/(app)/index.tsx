// "My unit": la unidad con su diagrama (última calificación de cada llanta
// del walkaround), el próximo PM y el botón para inspeccionarla.
// v2.23: el CHOFER invitado por su taller ve solo sus unidades asignadas
// (components/DriverHome.tsx, /api/me/*); el personal del taller elige
// cualquier unidad de la flota (abajo).
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

import { DriverHome } from '@/components/DriverHome'
import { UnitDiagram } from '@/components/UnitDiagram'
import { Body, Button, Card, ErrorText, Eyebrow, Screen, Title } from '@/components/ui'
import { hintsOf, type FleetUnit } from '@/lib/api'
import type { TireMap } from '@/lib/geometry'
import { useSession } from '@/lib/session'
import { colors, radius } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

function UnitPicker({ units, onPick }: {
  units: FleetUnit[]
  onPick: (u: string) => void
}) {
  const [q, setQ] = useState('')
  const list = units.filter((u) => !u.archived
    && `${u.unit} ${u.make} ${u.model}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <Card>
      <Body>Which unit are you driving?</Body>
      <TextInput placeholder="Search unit, make or model" value={q} onChangeText={setQ}
        placeholderTextColor={colors.muted} style={st.search} autoCorrect={false} />
      {list.slice(0, 40).map((u) => (
        <Pressable key={u.id || u.unit} onPress={() => onPick(u.unit)}
          accessibilityRole="button" style={st.row}>
          <Text style={st.rowUnit}>{u.unit}</Text>
          <Text style={st.rowMeta}>
            {[u.make, u.model].filter(Boolean).join(' ') || u.unit_type}
          </Text>
        </Pressable>
      ))}
      {list.length === 0 && <Body muted>No units match.</Body>}
    </Card>
  )
}

export default function MyUnit() {
  const { isDriver } = useSession()
  return isDriver ? <DriverHome /> : <StaffHome />
}

function StaffHome() {
  const { api, unit, setUnit } = useSession()
  const fleet = useAsync(() => api.fleet(), [api])
  const info = useMemo(
    () => (fleet.data ?? []).find((u) => u.unit === unit), [fleet.data, unit])
  const tires = useAsync(
    unit ? () => api.unitTires(unit, hintsOf(info)) : null, [api, unit, info?.kind])
  const pm = useAsync(() => api.pm(), [api])
  const pmUnit = (pm.data?.units ?? []).find((u) => u.unit === unit)

  if (!unit) {
    return (
      <Screen>
        <Eyebrow>My unit</Eyebrow>
        <Title>Pick your unit</Title>
        {fleet.error ? <ErrorText>{fleet.error}</ErrorText> : null}
        {fleet.data && <UnitPicker units={fleet.data} onPick={(u) => setUnit(u)} />}
        {fleet.loading && <Body muted>Loading the fleet…</Body>}
      </Screen>
    )
  }

  const map: TireMap = {}
  let last = ''
  for (const p of tires.data?.layout.walk ?? []) {
    const t = tires.data?.tires[p]
    if (!t) continue
    map[p] = t
    if (t.at && t.at > last) last = t.at
  }

  return (
    <Screen>
      <View style={st.head}>
        <View style={{ flex: 1 }}>
          <Eyebrow>My unit</Eyebrow>
          <Title>{unit}</Title>
          {info ? (
            <Body muted>{[info.year, info.make, info.model].filter(Boolean).join(' ')}</Body>
          ) : null}
        </View>
        <Pressable onPress={() => setUnit(null)} accessibilityRole="button"
          style={st.change}>
          <Text style={st.changeText}>Change</Text>
        </Pressable>
      </View>

      <Card>
        {tires.error ? <ErrorText>{tires.error}</ErrorText> : null}
        {tires.data ? (
          <>
            <UnitDiagram layout={tires.data.layout} tires={map} width={250} />
            <Body muted style={{ textAlign: 'center' }}>
              {tires.data.layout.label} · {last
                ? `tires checked ${new Date(last).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                : 'no tire inspection yet'}
            </Body>
          </>
        ) : !tires.error && <Body muted>Loading the unit map…</Body>}
      </Card>

      <Card>
        <Eyebrow>Next PM</Eyebrow>
        {pmUnit && pmUnit.remaining != null ? (
          <Text style={[st.pm, pmUnit.remaining < 0 && { color: colors.bad }]}>
            {pmUnit.remaining < 0
              ? `Overdue by ${Math.abs(pmUnit.remaining).toLocaleString('en-US')} mi`
              : `Due in ${pmUnit.remaining.toLocaleString('en-US')} mi`}
          </Text>
        ) : (
          <Body muted>{pm.loading ? 'Loading…' : 'No PM data for this unit yet.'}</Body>
        )}
        {pmUnit?.pm_type ? <Body muted>{pmUnit.pm_type}</Body> : null}
      </Card>

      <Button title="Start inspection" onPress={() => router.push('/inspect')} />
    </Screen>
  )
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  change: {
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.sm,
    borderWidth: 1.5, borderColor: colors.borderStrong,
  },
  changeText: { color: colors.text, fontWeight: '700' },
  search: {
    backgroundColor: colors.surface2, color: colors.text, borderColor: colors.borderStrong,
    borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 11,
  },
  row: {
    flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingVertical: 11,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  rowUnit: { color: colors.text, fontSize: 17, fontWeight: '800', minWidth: 64 },
  rowMeta: { color: colors.muted, fontSize: 14, flex: 1 },
  pm: { color: colors.text, fontSize: 22, fontWeight: '800' },
})
