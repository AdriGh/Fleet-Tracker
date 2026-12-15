// Diagrama por unidad en el teléfono: la MISMA geometría que la web
// (frontend/src/unitGeometry.ts vía @/lib/geometry) pintada con
// react-native-svg y los tokens del tema (spec §5.8). Llantas con su
// calificación (good / fair / bad / sin inspeccionar) y, con `onSelect`,
// tocables para inspeccionarlas.
//
// El estado nunca va solo por color: Fair lleva una barra, Bad una X y la
// llanta sin inspeccionar va punteada. El diagrama es un atajo visual: los
// controles accesibles son los chips y "Previous tire" / "Next tire" del
// paso de llantas, y para el lector de pantalla todo el dibujo es una sola
// imagen con nombre.
import { Platform, View } from 'react-native'
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg'

import { Icon, Txt, type IconName } from '@/components/ui'
import {
  geometryFor, type Part, type TireMap, type TireShape, type UnitLayout,
} from '@/lib/geometry'
import { makeStyles, sp, useTheme, type Palette } from '@/lib/theme'

interface Props {
  layout: UnitLayout
  tires?: TireMap
  zones?: Record<string, number>
  selected?: string
  onSelect?: (pos: string) => void
  width?: number
  legend?: boolean
}

const NATIVE = Platform.OS !== 'web'

// Texto dentro del SVG: solo si se ve de 12 dp o más (spec §5.8). En
// unidades del viewBox eso es 12 / escala, y se dibuja solo hasta 8,2
// unidades (con un ancho de 322 dp o más). Más chico, lo llevan el resumen y
// los chips.
const MIN_TEXT_DP = 12
const MAX_TEXT_UNITS = 8.2
// Trazo de las marcas de estado (barra y X), en unidades del viewBox.
const MARK_W = 1.6

interface Paint { fill: string; stroke: string; dash?: string; sw?: number }

// Las mismas clases de pieza que usa la web (ud-panel, ud-glass…) mapeadas a
// los tokens del diagrama. El orden importa: ud-tail también es ud-light, y
// ud-box y ud-deck también son ud-panel. Sin azul ni rojo de adorno: faros,
// calaveras y equipo de frío van neutros para no confundirse con Fair y Bad.
function paint(c: Palette, p: Part, reported: boolean): Paint {
  if (reported) return { fill: c.dgReported, stroke: c.dgReportedLine, sw: 1.6 }
  const k = p.cls
  if (k.includes('ud-frame')) return { fill: c.dgLine, stroke: 'none' }
  if (k.includes('ud-fifth')) return { fill: 'none', stroke: c.dgLine, dash: '4 3', sw: 1.6 }
  if (k.includes('ud-reefer')) return { fill: c.dgGlass, stroke: c.dgLine }
  if (k.includes('ud-glass')) return { fill: c.dgGlass, stroke: c.dgLine }
  if (k.includes('ud-tail')) return { fill: c.dgGlass, stroke: c.dgLine }
  if (k.includes('ud-light')) return { fill: c.dgGlass, stroke: c.dgLine }
  if (k.includes('ud-door')) return { fill: c.surface3, stroke: c.dgLine }
  if (k.includes('ud-deck')) return { fill: 'none', stroke: c.dgLine, dash: '4 3' }
  if (k.includes('ud-box')) return { fill: c.dgPanel, stroke: c.dgLine }
  if (/ud-(trim|brake|spring|pin|leg|lock)/.test(k)) return { fill: c.dgLine, stroke: c.dgLine }
  return { fill: c.dgPanel, stroke: c.dgLine }
}

// Área de toque de una llanta: agranda la llanta hasta la mitad del hueco con
// sus vecinas (spec §5.8): 1 unidad del lado de su dual y 8 hacia afuera; 6
// arriba y abajo (los ejes en tándem dejan 14 entre llantas). Igual no llega
// a 48 dp: por eso los chips son los controles accesibles.
function hitArea(t: TireShape, all: readonly TireShape[]) {
  const dual = all.find((o) => o !== t && o.axle === t.axle && Math.abs(o.x - t.x) <= t.w + 4)
  const left = dual && dual.x < t.x ? 1 : 8
  const right = dual && dual.x > t.x ? 1 : 8
  return { x: t.x - left, y: t.y - 6, width: t.w + left + right, height: t.h + 12 }
}

const LEGEND: readonly { icon: IconName; label: string; color: (c: Palette) => string }[] = [
  { icon: 'check', label: 'Good', color: (c) => c.ok },
  { icon: 'minus', label: 'Fair', color: (c) => c.warn },
  { icon: 'x', label: 'Bad', color: (c) => c.red },
  { icon: 'circleDashed', label: 'Not inspected', color: (c) => c.ink2 },
]

const useStyles = makeStyles(() => ({
  wrap: { alignItems: 'center', gap: sp[2] },
  front: { flexDirection: 'row', alignItems: 'center', gap: sp[1] },
  legend: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center',
    columnGap: sp[4], rowGap: sp[1],
  },
  legendCol: { gap: sp[1] },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
}))

/** Leyenda del diagrama: en fila, debajo del dibujo, o en columna, al lado
 * (el mapa compacto del paso de llantas). */
export function DiagramLegend({ column }: { column?: boolean }) {
  const { c } = useTheme()
  const st = useStyles()
  return (
    <View style={column ? st.legendCol : st.legend}>
      {LEGEND.map((l) => (
        <View key={l.label} style={st.item}>
          <Icon name={l.icon} size={16} color={l.color(c)} />
          <Txt v="meta">{l.label}</Txt>
        </View>
      ))}
    </View>
  )
}

export function UnitDiagram({
  layout, tires = {}, zones = {}, selected, onSelect, width = 260,
  legend = true,
}: Props) {
  const t = useTheme()
  const c = t.c
  const st = useStyles()
  const g = geometryFor(layout)
  const height = (width * g.height) / g.width
  const fontSize = MIN_TEXT_DP / (width / g.width)
  const showText = fontSize <= MAX_TEXT_UNITS
  const reported = (z: string | null) => !!z && (zones[z] ?? 0) > 0
  const rated = g.tires.filter((x) => tires[x.pos]).length
  const bad = g.tires.filter((x) => tires[x.pos]?.rating === 'bad').length
  const sel = g.tires.find((x) => x.pos === selected)

  const part = (p: Part, key: string) => {
    const pt = paint(c, p, reported(p.zone))
    const common = {
      fill: pt.fill, stroke: pt.stroke, strokeWidth: pt.sw ?? 1.2,
      strokeDasharray: pt.dash,
    }
    return p.shape === 'circle'
      ? <Circle key={key} cx={p.x + p.w / 2} cy={p.y + p.h / 2} r={p.w / 2} {...common} />
      : <Rect key={key} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} {...common} />
  }

  // Marca de estado: barra (Fair) o X (Bad) en onStatus. Con el texto a la
  // vista, la marca va debajo del texto; si no, al centro de la llanta.
  const mark = (x: TireShape, rating: string | undefined) => {
    if (rating !== 'fair' && rating !== 'bad') return null
    const cx = x.x + x.w / 2
    const cy = showText ? x.y + x.h * 0.76 : x.y + x.h / 2
    const m = showText ? 3.5 : 5
    const line = { stroke: c.onStatus, strokeWidth: MARK_W, strokeLinecap: 'round' as const }
    return rating === 'fair'
      ? <Line x1={cx - m} y1={cy} x2={cx + m} y2={cy} {...line} />
      : (
        <G>
          <Line x1={cx - m} y1={cy - m} x2={cx + m} y2={cy + m} {...line} />
          <Line x1={cx + m} y1={cy - m} x2={cx - m} y2={cy + m} {...line} />
        </G>
      )
  }

  return (
    <View style={st.wrap}>
      <View style={st.front}>
        <Icon name="arrowUp" size={16} color={c.ink2} />
        <Txt v="mono">Front</Txt>
      </View>
      {/* Una sola imagen con nombre para el lector. En web no lleva
          `accessible` (lo volvería enfocable con Tab): ahí role img ya deja
          el dibujo como presentación. */}
      <View accessible={NATIVE} accessibilityRole="image"
        accessibilityLabel={`${layout.label}, top view. ${rated} of ${g.tires.length} tires rated, ${bad} bad.`}
        style={{ width, height }}>
        <Svg width={width} height={height} viewBox={`0 0 ${g.width} ${g.height}`}>
          {g.parts.map((p, i) => part(p, `p${i}`))}
          {g.axles.map((a, i) => (
            <Line key={`a${i}`} x1={a.x1} y1={a.y} x2={a.x2} y2={a.y}
              stroke={c.dgLine} strokeWidth={3.2} strokeLinecap="round" />
          ))}
          {g.tires.map((x) => {
            const rating = tires[x.pos]?.rating
            const fill = rating === 'good' ? c.ok
              : rating === 'fair' ? c.warn
                : rating === 'bad' ? c.red
                  : c.surface
            return (
              <G key={x.pos} onPress={onSelect ? () => onSelect(x.pos) : undefined}>
                {onSelect ? <Rect {...hitArea(x, g.tires)} fill="transparent" /> : null}
                <Rect x={x.x} y={x.y} width={x.w} height={x.h} rx={x.r}
                  fill={fill} stroke={rating ? fill : c.lineCtl}
                  strokeWidth={rating ? 1.2 : 1.5} strokeDasharray={rating ? undefined : '3 2'} />
                {mark(x, rating)}
                {showText ? (
                  <SvgText x={x.x + x.w / 2} y={x.y + x.h / 2 + fontSize * 0.1}
                    fontSize={fontSize} fontWeight="700" textAnchor="middle"
                    fill={rating ? c.onStatus : c.ink2}>
                    {x.pos}
                  </SvgText>
                ) : null}
              </G>
            )
          })}
          {/* La llanta elegida: anillo de foco, encima de todas las llantas
              para que su dual no lo tape. */}
          {sel ? (
            <Rect x={sel.x - 3} y={sel.y - 3} width={sel.w + 6} height={sel.h + 6}
              rx={(sel.r ?? 0) + 3} fill="none" stroke={c.focus} strokeWidth={2} />
          ) : null}
          {g.overlay.map((p, i) => part(p, `o${i}`))}
          {showText && g.caption ? (
            <SvgText x={g.caption.x} y={g.caption.y + fontSize * 0.35} fontSize={fontSize}
              fontWeight="700" textAnchor="middle" fill={c.ink2}>
              {g.caption.text}
            </SvgText>
          ) : null}
        </Svg>
      </View>
      {legend ? <DiagramLegend /> : null}
    </View>
  )
}
