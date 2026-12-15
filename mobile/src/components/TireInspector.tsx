// Paso "Tire map" del walkaround en el teléfono (spec §5.5): resumen, mapa de
// la unidad, chips de posiciones en orden de recorrido, la llanta actual
// (Good / Fair / Bad, banda en 32avos y nota), la navegación entre llantas y
// "Mark the rest good". Mismas reglas que la web: una banda bajo el mínimo
// DOT (4/32" dirección, 2/32" el resto) deja la llanta en Bad.
import { useEffect, useRef } from 'react'
import {
  AccessibilityInfo, Platform, ScrollView, View, useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native'

import {
  Button, Cell, Chip, Field, Notice, Segmented, Txt, type IconName, type Status,
} from '@/components/ui'
import { UnitDiagram } from '@/components/UnitDiagram'
import {
  geometryFor, minTread, positionName, type TireMap, type TireRating, type UnitLayout,
} from '@/lib/geometry'
import { makeStyles, sp, useReducedMotion } from '@/lib/theme'

export type TireDraft = { rating: TireRating | ''; tread: number | null; note: string }
export type TireDrafts = Record<string, TireDraft>
export const EMPTY_TIRE: TireDraft = { rating: '', tread: null, note: '' }

const PRESETS = [18, 14, 10, 6, 4, 2]

// La forma (check, minus, x) va con el texto: no depende del color.
const RATINGS: readonly { value: TireRating; label: string; icon: IconName; tone: 'ok' | 'warn' | 'urgent' }[] = [
  { value: 'good', label: 'Good', icon: 'check', tone: 'ok' },
  { value: 'fair', label: 'Fair', icon: 'minus', tone: 'warn' },
  { value: 'bad', label: 'Bad', icon: 'x', tone: 'urgent' },
]

const CHIP_STATUS: Record<TireRating, Status> = { good: 'ok', fair: 'warn', bad: 'urgent' }

// Ancho del mapa (spec §5.5): lo limita el alto, unos 280 dp; nunca más que
// lo que deja la celda (pantalla menos 16 + 16 de margen y 16 + 16 de relleno).
const MAP_H = 280
const MAP_MAX_W = 326

// Medidas de la tira de chips: su ancho visible, el de su contenido y dónde
// cae cada chip.
type Box = { view: number; content: number; spots: Record<string, { x: number; w: number }> }

function center(sv: ScrollViewInstance | null, b: Box, pos: string, animated: boolean) {
  const s = b.spots[pos]
  if (!sv || !s || !b.view) return
  const x = Math.min(Math.max(0, b.content - b.view), Math.max(0, s.x + s.w / 2 - b.view / 2))
  sv.scrollTo({ x, animated })
}

export function ratedCount(walk: string[], drafts: TireDrafts): number {
  return walk.filter((p) => drafts[p]?.rating).length
}

const useStyles = makeStyles(() => ({
  wrap: { gap: sp[3] },
  summary: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: sp[3],
  },
  shrink: { flexShrink: 1 },
  map: { alignItems: 'center' },
  // La tira de chips llega hasta los bordes de la pantalla; 4 arriba y abajo
  // para que el anillo de foco no se recorte.
  strip: { marginHorizontal: -sp[4] },
  chips: { gap: sp[2], paddingHorizontal: sp[4], paddingVertical: sp[1] },
  titleRow: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: sp[3], rowGap: sp[1],
  },
  group: { gap: sp[2] },
  treadHead: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: sp[3],
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: sp[2] },
  gridCell: { flexBasis: '30%', flexGrow: 1 },
  nav: { flexDirection: 'row', gap: sp[2] },
  grow: { flex: 1 },
}))

export function TireInspector({ layout, drafts, cursor, onCursor, onPatch,
  onRestGood }: {
  layout: UnitLayout
  drafts: TireDrafts
  cursor: string
  onCursor: (pos: string) => void
  onPatch: (pos: string, p: Partial<TireDraft>) => void
  onRestGood: () => void
}) {
  const st = useStyles()
  const reduce = useReducedMotion()
  const { width: screenW } = useWindowDimensions()
  const walk = layout.walk
  const cur = walk.includes(cursor) ? cursor : walk[0]
  const idx = walk.indexOf(cur)
  const d = drafts[cur] ?? EMPTY_TIRE
  const min = minTread(cur)
  const below = d.tread != null && d.tread < min
  const rated = ratedCount(walk, drafts)
  const map: TireMap = {}
  for (const p of walk) {
    const t = drafts[p]
    if (t?.rating) map[p] = { rating: t.rating, tread: t.tread }
  }
  const setTread = (n: number | null) =>
    onPatch(cur, n != null && n < min ? { tread: n, rating: 'bad' } : { tread: n })

  const g = geometryFor(layout)
  const mapW = Math.max(120, Math.min(MAP_MAX_W, screenW - 4 * sp[4],
    Math.round((MAP_H * g.width) / g.height)))

  // La llanta elegida se lleva al centro de la tira de chips: al cambiar de
  // llanta (animado, salvo con "reducir movimiento") y al medirse la tira,
  // por si se vuelve al paso con otra llanta elegida.
  const strip = useRef<ScrollViewInstance | null>(null)
  const box = useRef<Box>({ view: 0, content: 0, spots: {} })
  useEffect(() => {
    center(strip.current, box.current, cur, !reduce)
  }, [cur, reduce])

  // El conteo es una región viva: en Android y en web se anuncia solo al
  // cambiar. iOS no tiene regiones vivas: ahí se anuncia a mano.
  const markRest = () => {
    onRestGood()
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(`${walk.length}/${walk.length} rated`)
    }
  }

  return (
    <View style={st.wrap}>
      <View style={st.summary}>
        <Txt v="meta" style={st.shrink}>{layout.label}</Txt>
        <Txt v="rowTitle" tabular accessibilityLiveRegion="polite">
          {`${rated}/${walk.length} rated`}
        </Txt>
      </View>

      <Cell style={st.map}>
        <UnitDiagram layout={layout} tires={map} selected={cur} onSelect={onCursor}
          width={mapW} />
      </Cell>

      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false}
        style={st.strip} contentContainerStyle={st.chips}
        accessibilityRole="tablist" accessibilityLabel="Tires"
        onLayout={(e) => {
          box.current.view = e.nativeEvent.layout.width
          center(strip.current, box.current, cur, false)
        }}
        onContentSizeChange={(w) => {
          box.current.content = w
          center(strip.current, box.current, cur, false)
        }}>
        {walk.map((p) => {
          const r = drafts[p]?.rating
          return (
            <View key={p} onLayout={(e) => {
              const l = e.nativeEvent.layout
              box.current.spots[p] = { x: l.x, w: l.width }
              if (p === cur) center(strip.current, box.current, p, false)
            }}>
              <Chip role="tab" label={p} selected={p === cur} onPress={() => onCursor(p)}
                status={r ? CHIP_STATUS[r] : 'missing'}
                accessibilityLabel={`${p}${r ? `, ${r}` : ', not inspected'}`} />
            </View>
          )
        })}
      </ScrollView>

      <Cell gap={sp[4]}>
        <View style={st.titleRow}>
          <Txt v="title" accessibilityRole="header">{cur}</Txt>
          <Txt v="meta" style={st.shrink}>{positionName(cur)}</Txt>
        </View>
        <Segmented size="lg" label="Tire condition" showLabel value={d.rating}
          onChange={(v) => onPatch(cur, { rating: v })}
          options={RATINGS.map((r) => ({ ...r, disabled: below && r.value !== 'bad' }))} />
        {/* Banda: la etiqueta (y el valor elegido a la derecha), los
            preajustes en una grilla de 3 y el campo para otro valor. */}
        <View style={st.group}>
          <View style={st.treadHead}>
            <Txt v="label" style={st.shrink}>Tread depth (32nds) · optional</Txt>
            {d.tread != null ? <Txt v="rowTitle" tabular>{`${d.tread}/32"`}</Txt> : null}
          </View>
          <View style={st.grid} accessibilityRole="radiogroup" accessibilityLabel="Tread depth">
            {PRESETS.map((n) => (
              <View key={n} style={st.gridCell}>
                <Chip role="radio" label={`${n}/32"`} selected={d.tread === n}
                  onPress={() => setTread(d.tread === n ? null : n)}
                  accessibilityLabel={`${n} thirty-seconds`} />
              </View>
            ))}
          </View>
          <Field label={`Tread depth of ${cur} in 32nds`} hideLabel placeholder="32nds"
            keyboardType="number-pad" inputMode="numeric"
            value={d.tread != null ? String(d.tread) : ''}
            onChangeText={(v) => {
              const n = v.trim() === '' ? null : Math.max(0, Math.min(32, Math.round(Number(v))))
              setTread(Number.isNaN(n as number) ? null : n)
            }} />
        </View>
        {below ? (
          <Notice tone="urgent">
            {`Below the DOT minimum (${min}/32" for this tire): rated Bad.`}
          </Notice>
        ) : null}
        {d.rating === 'fair' || d.rating === 'bad' ? (
          <Field label="What did you see? (optional)" value={d.note}
            onChangeText={(v) => onPatch(cur, { note: v })} />
        ) : null}
      </Cell>

      <View style={st.nav}>
        <View style={st.grow}>
          <Button kind="outline" size="md" title="Previous tire" icon="chevronLeft"
            disabled={idx <= 0} onPress={() => onCursor(walk[idx - 1])} />
        </View>
        <View style={st.grow}>
          <Button kind="outline" size="md" title="Next tire" iconRight="chevronRight"
            disabled={idx >= walk.length - 1} onPress={() => onCursor(walk[idx + 1])} />
        </View>
      </View>
      <Button kind="outline" size="md" title="Mark the rest good" icon="check"
        accessibilityLabel="Mark every tire you haven't touched as Good"
        disabled={rated === walk.length} onPress={markRest} />
    </View>
  )
}
