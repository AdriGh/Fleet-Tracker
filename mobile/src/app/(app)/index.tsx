// "My unit": la unidad con su diagrama (última calificación de cada llanta
// del walkaround), el próximo PM y el botón para inspeccionarla.
// v2.23: el CHOFER invitado por su taller ve solo sus unidades asignadas
// (components/DriverHome.tsx, /api/me/*); el personal del taller elige
// cualquier unidad de la flota (abajo).
//
// Estilo fusión (spec §4.4 y §4.5): el personal elige la unidad en una lista
// con buscador; con la unidad elegida ve el número en grande, el bento
// Next PM · Open defects, la celda de llantas y "Start inspection" fijo en la
// ActionBar. Rojo solo en el PM vencido y en las llantas malas.
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'

import { DriverHome } from '@/components/DriverHome'
import { Bento, type BentoItem } from '@/components/myunit/Bento'
import { TiresCell } from '@/components/myunit/TiresCell'
import {
  Button, Cell, ErrorState, Field, ListRow, LoadingState, Screen, ScreenHeader, Txt,
} from '@/components/ui'
import { hintsOf, type FleetUnit } from '@/lib/api'
import { useSession } from '@/lib/session'
import { lines, makeStyles, sp } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'

const NATIVE = Platform.OS !== 'web'
// Espacio duro: "500 mi" y "Dec 14" no se parten al final de una línea.
const NB = '\u00a0'

// Solo web: el anillo de foco de la fila va por dentro (data-focus-inset en
// la hoja de estilo de theme.ts), como en ListRow.
const INSET_FOCUS = (Platform.OS === 'web' ? { dataSet: { focusInset: 'true' } } : {}) as object
// Solo nativo: el contenido de la fila no se lee aparte; el botón ya lleva
// el nombre completo ("Unit 305, …").
const HIDE_INNER = NATIVE
  ? { importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const
  : {}

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).replace(/ /g, NB)

const useStyles = makeStyles((t) => ({
  top: { marginBottom: sp[3] },
  pressed: { backgroundColor: t.c.hover },
  ringIn: {
    outlineWidth: lines.focus, outlineStyle: 'solid', outlineColor: t.c.focus, outlineOffset: -2,
  },
  none: { minHeight: 56, justifyContent: 'center', padding: sp[4] },
}))

/** Una unidad de la lista: la fila de lista del sistema con su chevron, pero
 * con rol de botón. Elegirla cambia lo que muestra esta misma pantalla (no
 * navega), y el banco la busca como botón: ListRow con chevron sería un
 * enlace (pedido a base en PEDIDOS.md). */
function UnitRow({ u, onPick, last }: {
  u: FleetUnit
  onPick: (unit: string) => void
  last: boolean
}) {
  const st = useStyles()
  // Anillo de foco nativo (teclado o D-pad), con estado; en web va por CSS.
  const [focus, setFocus] = useState(false)
  const meta = [u.make, u.model].filter(Boolean).join(' ') || u.unit_type
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={meta ? `Unit ${u.unit}, ${meta}` : `Unit ${u.unit}`}
      onPress={() => onPick(u.unit)}
      onFocus={NATIVE ? () => setFocus(true) : undefined}
      onBlur={NATIVE ? () => setFocus(false) : undefined}
      {...INSET_FOCUS}
      style={({ pressed }) => [pressed ? st.pressed : null, focus ? st.ringIn : null]}>
      <View {...HIDE_INNER}>
        <ListRow title={u.unit} meta={meta || undefined}
          leading={u.kind === 'trailer' ? 'trailer' : 'fleet'} chevron last={last} />
      </View>
    </Pressable>
  )
}

function UnitPicker({ units, onPick }: {
  units: FleetUnit[]
  onPick: (u: string) => void
}) {
  const st = useStyles()
  const [q, setQ] = useState('')
  const list = units.filter((u) => !u.archived
    && `${u.unit} ${u.make} ${u.model}`.toLowerCase().includes(q.toLowerCase()))
  const shown = list.slice(0, 40)
  return (
    <>
      <Field label="Which unit are you driving?" placeholder="Search unit, make or model"
        value={q} onChangeText={setQ} inputMode="search" autoCapitalize="none"
        autoCorrect={false} returnKeyType="search" />
      <Cell pad={0} gap={0}>
        {shown.map((u, i) => (
          <UnitRow key={u.id || u.unit} u={u} onPick={onPick} last={i === shown.length - 1} />
        ))}
        {list.length === 0 ? (
          <View style={st.none}>
            <Txt v="meta">No units match.</Txt>
          </View>
        ) : null}
      </Cell>
    </>
  )
}

export default function MyUnit() {
  const { isDriver } = useSession()
  return isDriver ? <DriverHome /> : <StaffHome />
}

function StaffHome() {
  const { api, unit, setUnit } = useSession()
  const st = useStyles()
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
        <ScreenHeader eyebrow="My unit" title="Pick your unit" />
        {fleet.error
          ? <ErrorState message={fleet.error} onRetry={fleet.reload} retrying={fleet.loading} />
          : null}
        {fleet.data ? <UnitPicker units={fleet.data} onPick={(u) => void setUnit(u)} />
          : !fleet.error && <LoadingState label="Loading the fleet…" shape="list" />}
      </Screen>
    )
  }

  // Antes de la primera respuesta también es "cargando" (useAsync arranca
  // en false hasta que corre su efecto).
  const pmLoading = pm.loading || (!pm.data && !pm.error)
  const fleetLoading = fleet.loading || (!fleet.data && !fleet.error)

  const pmItem: BentoItem = pmUnit && pmUnit.remaining != null
    ? {
      label: 'Next PM', icon: 'pm',
      value: pmUnit.remaining < 0
        ? `Overdue by ${Math.abs(pmUnit.remaining).toLocaleString('en-US')}${NB}mi`
        : `Due in ${pmUnit.remaining.toLocaleString('en-US')}${NB}mi`,
      tone: pmUnit.remaining < 0 ? 'urgent' : 'ink',
      context: pmUnit.pm_type || undefined,
    }
    : {
      label: 'Next PM', icon: 'pm', tone: 'muted',
      value: pmLoading ? 'Loading…' : 'No PM data for this unit yet.',
      context: pmUnit?.pm_type || undefined,
    }
  // Defectos abiertos: ya llegan en /api/fleet (sin llamadas nuevas). Si la
  // unidad no está en la flota, no se sabe: la métrica no se muestra.
  const defectsItem: BentoItem | null = info
    ? info.open_defects > 0
      ? { label: 'Open defects', icon: 'defects', value: `${info.open_defects} open`, tone: 'warn' }
      : { label: 'Open defects', icon: 'defects', value: 'None', tone: 'muted' }
    : fleetLoading
      ? { label: 'Open defects', icon: 'defects', value: 'Loading…', tone: 'muted' }
      : null
  const sub = info ? [info.year, info.make, info.model].filter(Boolean).join(' ') : ''

  return (
    <Screen footer={
      <Button title="Start inspection" iconRight="arrowRight"
        onPress={() => router.push('/inspect')} />
    }>
      <View style={st.top}>
        <ScreenHeader hero eyebrow="My unit" title={unit} sub={sub || undefined}
          right={
            <Button kind="outline" size="md" title="Change" accessibilityLabel="Change unit"
              onPress={() => void setUnit(null)} />
          } />
      </View>

      <Bento items={defectsItem ? [pmItem, defectsItem] : [pmItem]} />

      {tires.error
        ? <ErrorState message={tires.error} onRetry={tires.reload} retrying={tires.loading} />
        : null}
      {tires.data ? (
        <TiresCell layout={tires.data.layout} tires={tires.data.tires} checked={shortDay} />
      ) : !tires.error && (
        <TiresCell layout={null} checked={shortDay} loading="Loading the unit map…" />
      )}
    </Screen>
  )
}
