// Íconos y logo de la app (spec §3.1). Los íconos son de trazo, en una
// grilla de 24, con trazo de 1,8 y puntas y uniones redondas. Siempre son
// decorativos: el texto de al lado lleva el sentido, así que el lector de
// pantalla no los lee. Reemplazan a los glifos de texto de antes.
import { Platform, Text, View } from 'react-native'
import Svg, { Circle, G, Path } from 'react-native-svg'

import { makeStyles, useTheme } from '@/lib/theme'

export type IconName =
  // copiados tal cual del mapa P de la maqueta (app.js):
  | 'fleet' | 'pm' | 'dot' | 'dvir' | 'walkaround' | 'defects' | 'clock' | 'pencil' | 'search'
  | 'signout' | 'arrowRight' | 'arrowUp' | 'arrowDown' | 'chevronsLeft'
  | 'stOpen' | 'stAssigned' | 'stProgress' | 'stParts' | 'stDone'
  // nuevos, dibujados en el mismo estilo:
  | 'trailer' | 'camera' | 'check' | 'x' | 'minus' | 'alert' | 'info' | 'chevronLeft'
  | 'chevronRight' | 'plus' | 'share' | 'user' | 'shop' | 'phone' | 'server' | 'wifiOff'
  | 'circleDashed' | 'refresh'

/** Una pieza del ícono: un trazo (`d`), un relleno (`d` + `fill`) o un círculo. */
type Part =
  | { readonly d: string; readonly fill?: true }
  | { readonly cx: number; readonly cy: number; readonly r: number; readonly dash?: string }

const P: Readonly<Record<IconName, readonly Part[]>> = {
  // --- de la maqueta ---
  dvir: [
    { d: 'M9 4h6a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2V5a1 1 0 0 1 1-1z' },
    { d: 'm9 13 2 2 4-4' },
  ],
  walkaround: [
    { d: 'M2.5 6.5h10v8h-10zM12.5 9.5h4l3 3v2h-7z' },
    { d: 'M5.5 17.5h.01M16.5 17.5h.01' },
    { d: 'm6 10 1.6 1.6L10.5 8.6' },
  ],
  defects: [
    { d: 'M10.3 3.5 1.8 18a1.5 1.5 0 0 0 1.3 2.2h17.8A1.5 1.5 0 0 0 22.2 18L13.7 3.5a1.5 1.5 0 0 0-2.6 0z' },
    { d: 'M12 9v4M12 17h.01' },
  ],
  fleet: [
    { d: 'M2 6h11v9H2zM13 9h4l3 3v3h-7z' },
    { cx: 6.5, cy: 17.5, r: 1.8 },
    { cx: 17.5, cy: 17.5, r: 1.8 },
  ],
  pm: [{ d: 'M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8 7.2 20l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.3-.5-.5-2.3z' }],
  dot: [
    { d: 'M9 4h6M9 4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2M9 4v2h6V4' },
    { d: 'm9.5 13 1.8 1.8 3.2-3.6' },
  ],
  arrowUp: [{ d: 'M12 19V5M6 11l6-6 6 6' }],
  arrowDown: [{ d: 'M12 5v14M6 13l6 6 6-6' }],
  arrowRight: [{ d: 'M5 12h14M13 6l6 6-6 6' }],
  clock: [{ cx: 12, cy: 12, r: 8.5 }, { d: 'M12 7.5V12l3 2' }],
  pencil: [{ d: 'M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z' }, { d: 'm14.5 7.5 3 3' }],
  stOpen: [{ cx: 12, cy: 12, r: 7.5 }],
  stAssigned: [
    { cx: 12, cy: 9, r: 3.2 },
    { d: 'M5.8 19.5c.7-3.3 3.2-5.2 6.2-5.2s5.5 1.9 6.2 5.2' },
  ],
  stProgress: [{ cx: 12, cy: 12, r: 7.5 }, { d: 'M12 4.5a7.5 7.5 0 0 1 0 15z', fill: true }],
  stParts: [{ cx: 12, cy: 12, r: 7.5 }, { d: 'M10 9v6M14 9v6' }],
  stDone: [{ cx: 12, cy: 12, r: 7.5 }, { d: 'm8.6 12.3 2.4 2.4 4.4-4.8' }],
  search: [{ cx: 11, cy: 11, r: 6.5 }, { d: 'm20 20-4.2-4.2' }],
  signout: [
    { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' },
    { d: 'm16 17 5-5-5-5M21 12H9' },
  ],
  chevronsLeft: [{ d: 'm11 17-5-5 5-5M18 17l-5-5 5-5' }],
  // --- nuevos ---
  // Semirremolque: caja larga, patas de apoyo adelante y dos ejes atrás.
  trailer: [
    { d: 'M2.5 5.5h17v10h-17z' },
    { d: 'M6 15.5V19M4.5 19h3' },
    { cx: 13.5, cy: 17.6, r: 1.8 },
    { cx: 17.5, cy: 17.6, r: 1.8 },
  ],
  camera: [
    { d: 'M3.5 8.5A1.5 1.5 0 0 1 5 7h2.5L9 4.5h6L16.5 7H19a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z' },
    { cx: 12, cy: 13, r: 3.5 },
  ],
  check: [{ d: 'm5 12.5 4.5 4.5L19 7.5' }],
  x: [{ d: 'M6.5 6.5l11 11M17.5 6.5l-11 11' }],
  minus: [{ d: 'M5.5 12h13' }],
  plus: [{ d: 'M12 5.5v13M5.5 12h13' }],
  // Octágono con signo de exclamación: urgente. Su silueta no es redonda como
  // la de los estados (stOpen, stDone...), así se distingue sin color.
  alert: [
    { d: 'M8.5 3.5h7l5 5v7l-5 5h-7l-5-5v-7z' },
    { d: 'M12 7.8v5M12 16.3h.01' },
  ],
  info: [{ cx: 12, cy: 12, r: 8.5 }, { d: 'M12 11v5.5M12 7.8h.01' }],
  chevronLeft: [{ d: 'm14.5 6-6 6 6 6' }],
  chevronRight: [{ d: 'm9.5 6 6 6-6 6' }],
  share: [
    { d: 'M12 14.5v-11M8 7.5l4-4 4 4' },
    { d: 'M8.5 10.5h-2A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5h-2' },
  ],
  // Persona dentro de un círculo: la cuenta (como el ícono nativo de la pestaña).
  user: [
    { cx: 12, cy: 12, r: 9 },
    { cx: 12, cy: 10, r: 3 },
    { d: 'M6.6 18.4c1.2-2.3 3.1-3.4 5.4-3.4s4.2 1.1 5.4 3.4' },
  ],
  // Taller: techo a dos aguas con un portón de taller.
  shop: [
    { d: 'M3.5 20V9.5L12 4l8.5 5.5V20' },
    { d: 'M7.5 20v-6.5h9V20M7.5 16.5h9' },
  ],
  phone: [
    { d: 'M8.7 2.5h6.6a2.2 2.2 0 0 1 2.2 2.2v14.6a2.2 2.2 0 0 1-2.2 2.2H8.7a2.2 2.2 0 0 1-2.2-2.2V4.7a2.2 2.2 0 0 1 2.2-2.2z' },
    { d: 'M10.5 18h3' },
  ],
  server: [
    { d: 'M5 4h14a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 19 11H5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 5 4zM5 13h14a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 5 13z' },
    { d: 'M7 7.5h.01M7 16.5h.01' },
  ],
  wifiOff: [
    { d: 'M2.5 9.3a13.5 13.5 0 0 1 19 0M5.8 12.8a8.8 8.8 0 0 1 12.4 0M9 16.2a4.3 4.3 0 0 1 6 0' },
    { d: 'M12 19.5h.01' },
    { d: 'M3.5 3.5l17 17' },
  ],
  // Ocho trazos cortos: "falta algo" (spec §3.7). Con puntas redondas, cada
  // trazo de 1,6 se ve de 3,4 y deja un hueco de 2,5.
  circleDashed: [{ cx: 12, cy: 12, r: 7.5, dash: '1.6 4.29' }],
  refresh: [
    { d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3l2.2 1.8' },
    { d: 'M19.5 4.5v4h-4' },
  ],
}

// Ocultos para el lector en las tres plataformas: aria-hidden en web,
// accessibilityElementsHidden en iOS e importantForAccessibility en Android.
// En web solo va aria-hidden: el Svg de web pasa sus props al DOM tal cual.
type HiddenProps = {
  'aria-hidden'?: boolean
  accessible?: boolean
  importantForAccessibility?: 'no-hide-descendants'
  accessibilityElementsHidden?: boolean
}
const HIDDEN: HiddenProps = Platform.OS === 'web'
  ? { 'aria-hidden': true }
  : { accessible: false, importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true }

// Un ícono no se encoge en una fila flex: mide siempre lo que dice `size`.
const NO_SHRINK = { flexShrink: 0 } as const

export function Icon({ name, size = 20, color, strokeWidth = 1.8 }: {
  name: IconName
  size?: number
  color?: string
  strokeWidth?: number
}) {
  const t = useTheme()
  const col = color ?? t.c.ink2
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={col}
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      pointerEvents="none" style={NO_SHRINK} {...HIDDEN}>
      {P[name].map((p, i) => ('d' in p
        ? <Path key={i} d={p.d} fill={p.fill ? col : 'none'} stroke={p.fill ? 'none' : col} />
        : <Circle key={i} cx={p.cx} cy={p.cy} r={p.r} strokeDasharray={p.dash} />))}
    </Svg>
  )
}

const useStyles = makeStyles((t) => ({
  logo: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'flex-start' },
  word: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4, color: t.c.ink },
}))

/** La marca de la maqueta: la R en tinta y la llave en rojo, sin recuadro ni
 * fondo y sin movimiento. `size` es el alto de la marca (40 -> 32x40). */
export function Logo({ size = 40, word = true }: { size?: number; word?: boolean }) {
  const t = useTheme()
  const st = useStyles()
  return (
    // En web no lleva `accessible` (lo volvería enfocable con Tab): ahí el
    // rol img ya agrupa y nombra el conjunto.
    <View style={st.logo} accessible={Platform.OS !== 'web'} accessibilityRole="image"
      accessibilityLabel="Rigsmith">
      <Svg width={(size * 120) / 148} height={size} viewBox="38 22 120 148" {...HIDDEN}>
        <G transform="translate(8 0) skewX(-7)">
          <Path fill={t.c.ink}
            d="M88 34 H130 Q154 34 154 57 V79 Q154 96 136 101 L164 152 L138 160 L110 104 H88 V82 H118 Q128 82 128 73 V63 Q128 56 118 56 H88 Z" />
          <G fill={t.c.red}>
            <Path fillRule="evenodd" transform="rotate(-45 65 40)"
              d="M51 58 L51 36 L58 26 L72 26 L79 36 L79 58 Z M58 26 H72 V43 Q72 50 65 50 Q58 50 58 43 Z" />
            <Path d="M57 50 H74 L71.5 136 H59.5 Z" />
            <Path fillRule="evenodd"
              d="M67 133 L81.7 141.5 V158.5 L67 167 L52.3 158.5 V141.5 Z M67 141 L74.8 145.5 V154.5 L67 159 L59.2 154.5 V145.5 Z" />
          </G>
        </G>
      </Svg>
      {word ? <Text style={st.word} {...HIDDEN}>Rigsmith</Text> : null}
    </View>
  )
}
