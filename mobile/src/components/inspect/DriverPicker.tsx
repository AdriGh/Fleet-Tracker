// El chofer del roster, para el personal del taller que inspecciona por él
// (propuesta 5.5, D8). Privado de Inspect. Elegido: una fila con el nombre y
// "Change". Sin elegir: un buscador sin etiqueta visible (la cabecera de la
// celda ya dice qué es) y hasta 8 filas, primero los asignados a la unidad.
// El nombre viaja tal como vino del server (roster_name).
import { useState } from 'react'
import { View } from 'react-native'

import { Cell, Field, ListRow, SectionHeader, Txt } from '@/components/ui'
import type { RosterDriver } from '@/lib/api'
import { makeStyles, sizes, sp } from '@/lib/theme'

const SHOWN = 8

const useStyles = makeStyles(() => ({
  search: { paddingHorizontal: sp[4], paddingBottom: sp[2] },
  note: { minHeight: sizes.row, justifyContent: 'center', paddingHorizontal: sp[4] },
}))

/** La unidad sin espacios y en mayúsculas, como la compara la web
 * (appDefects.normUnit): "trl 4127" y "TRL4127" son la misma. */
const normUnit = (u: string | null | undefined) => (u ?? '').replace(/\s+/g, '').toUpperCase()

/** Asignado a la unidad en el roster (camión o tráiler). */
export const assignedTo = (d: RosterDriver, unit: string) => {
  const key = normUnit(unit)
  return !!key && (normUnit(d.truck) === key || normUnit(d.trailer) === key)
}

export function DriverPicker({ drivers, unit, value, onChange }: {
  drivers: readonly RosterDriver[]
  unit: string
  value: RosterDriver | null
  onChange: (d: RosterDriver) => void
}) {
  const st = useStyles()
  const [open, setOpen] = useState(value == null)
  const [q, setQ] = useState('')
  const meta = (d: RosterDriver) => (assignedTo(d, unit) ? `Assigned to ${unit}` : undefined)

  if (value && !open) {
    return (
      <Cell pad={0} gap={0}>
        <SectionHeader inset title="Driver"
          action={{ label: 'Change', onPress: () => setOpen(true) }} />
        <ListRow title={value.name} meta={meta(value)} leading="user" selected last />
      </Cell>
    )
  }

  const needle = q.trim().toLowerCase()
  const sorted = [...drivers].sort((a, b) =>
    Number(assignedTo(b, unit)) - Number(assignedTo(a, unit)) || a.name.localeCompare(b.name))
  const hits = needle ? sorted.filter((d) => d.name.toLowerCase().includes(needle)) : sorted
  const shown = hits.slice(0, SHOWN)
  return (
    <Cell pad={0} gap={0}>
      <SectionHeader inset title="Driver" detail="pick from the roster" />
      <View style={st.search}>
        <Field label="Search the roster" hideLabel placeholder="Search the roster" value={q}
          onChangeText={setQ} autoCapitalize="none" autoCorrect={false} inputMode="search"
          returnKeyType="search" />
      </View>
      {/* Elegir un chofer cambia esta misma pantalla (no navega): rol de
          botón, como las unidades de My unit. */}
      {shown.map((d, i) => (
        <ListRow key={d.name} role="button" title={d.name} meta={meta(d)} leading="user"
          selected={value?.name === d.name}
          last={i === shown.length - 1 && hits.length <= SHOWN}
          onPress={() => {
            onChange(d)
            setOpen(false)
            setQ('')
          }} />
      ))}
      {hits.length === 0 ? (
        <View style={st.note}><Txt v="meta">No driver in the roster matches.</Txt></View>
      ) : hits.length > SHOWN ? (
        <View style={st.note}>
          <Txt v="meta">{`${hits.length - SHOWN} more. Search by name.`}</Txt>
        </View>
      ) : null}
    </Cell>
  )
}
