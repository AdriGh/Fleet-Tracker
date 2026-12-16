// "My unit": la unidad con su diagrama (última calificación de cada llanta
// del walkaround), el próximo PM y el botón para inspeccionarla.
// v2.23: el CHOFER invitado por su taller ve solo sus unidades asignadas
// (components/DriverHome.tsx, /api/me/*); el personal del taller elige
// cualquier unidad de la flota (abajo).
//
// Estilo fusión (spec §4.4 y §4.5): el personal elige la unidad en una lista
// con buscador; con la unidad elegida ve el número en grande, el bento
// Next PM · Open defects, la celda de llantas y "Start DVIR" fijo en la
// ActionBar. Rojo solo en el PM vencido y en las llantas malas; los defectos
// abiertos van en tinta (ya están en el taller: la cifra alcanza).
//
// Fase 4 del DVIR (propuesta 5.3): "Last DVIR" de la unidad, de cualquier
// chofer (/api/dvirs, que lee cualquier usuario del taller), con quién lo
// firmó; abre su detalle. Con un servidor anterior no se muestra.
import { router } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'

import { DriverHome } from '@/components/DriverHome'
import { LastDvirCell } from '@/components/dvir/DvirParts'
import { Bento, type BentoItem } from '@/components/myunit/Bento'
import { TiresCell } from '@/components/myunit/TiresCell'
import {
  Button, Cell, ErrorState, Field, ListRow, LoadingState, Screen, ScreenHeader, Txt,
} from '@/components/ui'
import { hintsOf, type FleetUnit } from '@/lib/api'
import { useSession } from '@/lib/session'
import { makeStyles, sp } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'
import { usePullToRefresh } from '@/lib/usePullToRefresh'
import { useRefreshOnReturn } from '@/lib/useRefreshOnReturn'

// Espacio duro: "500 mi" y "Dec 14" no se parten al final de una línea.
const NB = '\u00a0'

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).replace(/ /g, NB)

const useStyles = makeStyles(() => ({
  top: { marginBottom: sp[3] },
  none: { minHeight: 56, justifyContent: 'center', padding: sp[4] },
}))

/** Una unidad de la lista: fila con chevron pero con rol de botón. Elegirla
 * cambia lo que muestra esta misma pantalla (no navega), y el banco la busca
 * como botón. El número va en cifras tabulares, para que 212, 305 y 4127 se
 * alineen. */
function UnitRow({ u, onPick, last }: {
  u: FleetUnit
  onPick: (unit: string) => void
  last: boolean
}) {
  const meta = [u.make, u.model].filter(Boolean).join(' ') || u.unit_type
  return (
    <ListRow role="button" title={u.unit} titleTabular meta={meta || undefined}
      leading={u.kind === 'trailer' ? 'trailer' : 'fleet'} chevron last={last}
      accessibilityLabel={meta ? `Unit ${u.unit}, ${meta}` : `Unit ${u.unit}`}
      onPress={() => onPick(u.unit)} />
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
  // El último DVIR de la unidad. `asked`: la unidad pedida (al cambiar de
  // unidad, el de la anterior no se muestra).
  const dq = useAsync(
    unit ? () => api.unitDvirs(unit, 1).then((list) => ({ list, asked: unit })) : null,
    [api, unit])
  const dvirs = { ...dq, data: dq.data && dq.data.asked === unit ? dq.data : null }

  // Al volver a My unit (de la inspección, de otra pestaña o con la app de
  // vuelta al frente): los defectos abiertos, las llantas, el PM y el último
  // DVIR.
  const reloadFleet = fleet.reload
  const reloadTires = tires.reload
  const reloadPm = pm.reload
  const reloadDvirs = dq.reload
  const refresh = useCallback(() => {
    reloadFleet()
    reloadTires()
    reloadPm()
    reloadDvirs()
  }, [reloadFleet, reloadTires, reloadPm, reloadDvirs])
  useRefreshOnReturn(refresh)
  const pull = usePullToRefresh(refresh,
    fleet.loading || tires.loading || pm.loading || dq.loading)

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
      value: pmLoading ? 'Loading…' : pm.error ? 'Couldn’t load' : 'No PM data for this unit yet.',
      context: pmUnit?.pm_type || undefined,
    }
  // Defectos abiertos: ya llegan en /api/fleet (sin llamadas nuevas). Si la
  // unidad no está en la flota, no se sabe: la métrica no se muestra.
  const defectsItem: BentoItem | null = info
    ? info.open_defects > 0
      ? { label: 'Open defects', icon: 'defects', value: `${info.open_defects} open`, tone: 'ink' }
      : { label: 'Open defects', icon: 'defects', value: 'None', tone: 'muted' }
    : fleetLoading
      ? { label: 'Open defects', icon: 'defects', value: 'Loading…', tone: 'muted' }
      : fleet.error
        ? { label: 'Open defects', icon: 'defects', value: 'Couldn’t load', tone: 'muted' }
        : null
  // Si el PM o la flota no cargaron, el porqué y "Try again" van debajo del
  // bento (la métrica solo dice "Couldn't load"). Reintenta solo lo que falló.
  const loadError = pm.error || fleet.error
  const retryLoad = () => {
    if (pm.error) pm.reload()
    if (fleet.error) fleet.reload()
  }
  const sub = info ? [info.year, info.make, info.model].filter(Boolean).join(' ') : ''

  return (
    <Screen onRefresh={pull.onRefresh} refreshing={pull.refreshing} footer={
      <Button title="Start DVIR" iconRight="arrowRight"
        onPress={() => router.push('/inspect')} />
    }>
      <View style={st.top}>
        <ScreenHeader hero eyebrow="My unit" title={unit} sub={sub || undefined}
          right={
            <Button kind="outline" size="md" title="Change" accessibilityLabel="Change unit"
              onPress={() => void setUnit(null)} />
          } />
      </View>

      <LastDvirCell state={dvirs} unit={unit} empty="No DVIR for this unit yet." showDriver />

      <Bento items={defectsItem ? [pmItem, defectsItem] : [pmItem]} />
      {loadError ? (
        <ErrorState message={loadError} onRetry={retryLoad}
          retrying={pm.loading || fleet.loading} />
      ) : null}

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
