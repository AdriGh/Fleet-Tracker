// Diagrama por unidad en el teléfono: la MISMA geometría que la web
// (frontend/src/unitGeometry.ts vía @/lib/geometry) pintada con
// react-native-svg. Llantas con su calificación (good / fair / bad / sin
// inspeccionar) y, con `onSelect`, tocables para inspeccionarlas.
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg'

import {
  geometryFor, type Part, type TireMap, type UnitLayout,
} from '@/lib/geometry'
import { colors } from '@/lib/theme'

interface Props {
  layout: UnitLayout
  tires?: TireMap
  zones?: Record<string, number>
  selected?: string
  onSelect?: (pos: string) => void
  width?: number
  legend?: boolean
}

const TIRE = {
  good: { fill: colors.good, stroke: '#1f8a64', text: '#ffffff' },
  fair: { fill: colors.fair, stroke: '#a77c12', text: '#1c1917' },
  bad: { fill: colors.bad, stroke: '#a8403f', text: '#ffffff' },
} as const

interface Paint { fill: string; stroke: string; dash?: string; sw?: number }

// Las mismas clases de pieza que usa la web (ud-panel, ud-glass…) mapeadas
// a colores del tema. El orden importa: ud-tail también es ud-light.
function paint(p: Part, hit: boolean): Paint {
  if (hit) return { fill: colors.has, stroke: colors.hasStroke }
  const c = p.cls
  if (c.includes('ud-frame')) return { fill: colors.chassis, stroke: 'none' }
  if (c.includes('ud-fifth')) {
    return { fill: 'none', stroke: colors.borderStrong, dash: '4 3', sw: 1.6 }
  }
  if (c.includes('ud-reefer')) return { fill: '#10293a', stroke: colors.info }
  if (c.includes('ud-glass')) return { fill: '#15303f', stroke: '#2a6b8c' }
  if (c.includes('ud-tail')) return { fill: '#7a2f30', stroke: colors.bad }
  if (c.includes('ud-light')) return { fill: '#b88a1d', stroke: colors.fair }
  if (c.includes('ud-door')) return { fill: colors.surface3, stroke: colors.borderStrong }
  if (c.includes('ud-deck')) {
    return { fill: 'none', stroke: colors.borderStrong, dash: '4 3' }
  }
  if (c.includes('ud-box')) return { fill: 'rgba(16,15,17,0.72)', stroke: colors.borderStrong }
  if (/ud-(trim|brake|spring|pin|leg|lock)/.test(c)) {
    return { fill: colors.borderStrong, stroke: colors.borderStrong }
  }
  return { fill: colors.surface2, stroke: colors.borderStrong }
}

export function UnitDiagram({
  layout, tires = {}, zones = {}, selected, onSelect, width = 260,
  legend = true,
}: Props) {
  const g = geometryFor(layout)
  const height = (width * g.height) / g.width
  const has = (z: string | null) => !!z && (zones[z] ?? 0) > 0

  const part = (p: Part, key: string) => {
    const pt = paint(p, has(p.zone))
    const common = {
      fill: pt.fill, stroke: pt.stroke, strokeWidth: pt.sw ?? 1.2,
      strokeDasharray: pt.dash,
    }
    return p.shape === 'circle'
      ? <Circle key={key} cx={p.x + p.w / 2} cy={p.y + p.h / 2} r={p.w / 2} {...common} />
      : <Rect key={key} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} {...common} />
  }

  return (
    <View style={st.wrap}>
      <Text style={st.front}>▲ FRONT</Text>
      <Svg width={width} height={height} viewBox={`0 0 ${g.width} ${g.height}`}
        accessibilityLabel={`${layout.label}, top view`}>
        {g.parts.map((p, i) => part(p, `p${i}`))}
        {g.axles.map((a, i) => (
          <Line key={`a${i}`} x1={a.x1} y1={a.y} x2={a.x2} y2={a.y}
            stroke={colors.borderStrong} strokeWidth={3.2} strokeLinecap="round" />
        ))}
        {g.tires.map((t) => {
          const state = tires[t.pos]
          const c = state ? TIRE[state.rating] : null
          const sel = selected === t.pos
          return (
            <G key={t.pos} onPress={onSelect ? () => onSelect(t.pos) : undefined}>
              {sel && (
                <Rect x={t.x - 3} y={t.y - 3} width={t.w + 6} height={t.h + 6}
                  rx={6} fill="none" stroke={colors.accent} strokeWidth={1.6}
                  strokeDasharray="3 2" />
              )}
              <Rect x={t.x} y={t.y} width={t.w} height={t.h} rx={t.r}
                fill={c ? c.fill : colors.surface}
                stroke={c ? c.stroke : colors.borderStrong} strokeWidth={1.4} />
              <SvgText x={t.x + t.w / 2} y={t.y + t.h / 2 + 2.4}
                fontSize={6.2} fontWeight="700" textAnchor="middle"
                fill={c ? c.text : colors.muted}>
                {t.pos}
              </SvgText>
            </G>
          )
        })}
        {g.overlay.map((p, i) => part(p, `o${i}`))}
        {g.caption && (
          <SvgText x={g.caption.x} y={g.caption.y + 3} fontSize={7}
            fontWeight="700" textAnchor="middle" fill={colors.info}>
            {g.caption.text}
          </SvgText>
        )}
      </Svg>
      {legend && (
        <View style={st.legend}>
          {([['Good', colors.good], ['Fair', colors.fair], ['Bad', colors.bad]] as const)
            .map(([label, color]) => (
              <View key={label} style={st.item}>
                <View style={[st.dot, { backgroundColor: color, borderColor: color }]} />
                <Text style={st.itemText}>{label}</Text>
              </View>
            ))}
          <View style={st.item}>
            <View style={st.dot} />
            <Text style={st.itemText}>Not inspected</Text>
          </View>
        </View>
      )}
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6 },
  front: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: {
    width: 11, height: 11, borderRadius: 3, borderWidth: 1.5,
    borderColor: colors.borderStrong, backgroundColor: colors.surface,
  },
  itemText: { color: colors.muted, fontSize: 12 },
})
