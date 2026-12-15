// Tema de la app móvil, estilo fusión (spec §1 y §2.1): tokens claro y
// oscuro, el tema que sigue al sistema, estilos por tema, "reducir
// movimiento" y la hoja de estilo de web. Es el único archivo con colores:
// fuera de acá no hay ni un hex ni un rgba.
//
// El esquema sale de useColorScheme(): 'dark' → oscuro; cualquier otro valor
// (incluido null) → claro. No hace falta un proveedor propio: el esquema del
// sistema es global (app.json: userInterfaceStyle "automatic") y cada
// componente que lo lee con useTheme() se vuelve a pintar cuando cambia.
import { useEffect, useState } from 'react'
import {
  AccessibilityInfo, Appearance, Easing, Platform, StyleSheet, useColorScheme,
  type ImageStyle, type TextStyle, type ViewStyle,
} from 'react-native'

export type Scheme = 'light' | 'dark'

export interface Palette {
  readonly bg: string
  readonly bar: string
  readonly surface: string
  readonly surface2: string
  readonly surface3: string
  readonly hover: string
  readonly field: string
  readonly ink: string
  readonly ink2: string
  readonly ink3: string
  readonly line: string
  readonly line2: string
  readonly cellBorder: string
  readonly lineCtl: string
  readonly red: string
  readonly redInk: string
  readonly redTint: string
  readonly onRed: string
  readonly warn: string
  readonly warnBg: string
  readonly warnInk: string
  readonly warnLine: string
  readonly ok: string
  readonly okBg: string
  readonly okInk: string
  readonly activeBg: string
  readonly activeInk: string
  readonly progressBg: string
  readonly progressInk: string
  readonly inverse: string
  readonly onInverse: string
  readonly focus: string
  readonly scrim: string
  readonly slotLine: string
  readonly onStatus: string
  readonly dgPanel: string
  readonly dgLine: string
  readonly dgGlass: string
  readonly dgReported: string
  readonly dgReportedLine: string
  readonly sigPaper: string
  readonly sigInk: string
  readonly sigBaseline: string
}

// Valores de la maqueta (spec §1.1). Los rgba del oscuro que van sobre celda
// ya están precalculados como sólidos; solo quedan dos rgba de verdad
// (warnLine oscuro y scrim), que siempre van sobre un fondo propio.
const LIGHT_C: Palette = {
  bg: '#f5f5f6',
  bar: '#ffffff',
  surface: '#ffffff',
  surface2: '#f1f1f3',
  surface3: '#e8e8eb',
  hover: '#f1f1f3',
  field: '#ffffff',
  ink: '#18181b',
  ink2: '#484852',
  ink3: '#6b6b76',
  line: '#ececef',
  line2: '#dcdce0',
  cellBorder: '#e2e2e6',
  lineCtl: '#767680',
  red: '#e11900',
  redInk: '#c01500',
  redTint: '#fce8e6',
  onRed: '#ffffff',
  warn: '#b45309',
  warnBg: '#fef3c7',
  warnInk: '#8a3c0b',
  warnLine: '#d97706',
  ok: '#047857',
  okBg: '#dcfce7',
  okInk: '#065f46',
  activeBg: '#18181b',
  activeInk: '#ffffff',
  progressBg: '#18181b',
  progressInk: '#ffffff',
  inverse: '#18181b',
  onInverse: '#ffffff',
  focus: '#18181b',
  scrim: 'rgba(24, 24, 27, 0.40)',
  slotLine: '#c9c9cf',
  onStatus: '#ffffff',
  dgPanel: '#f1f1f3',
  dgLine: '#86868e',
  dgGlass: '#e8e8eb',
  dgReported: '#fef3c7',
  dgReportedLine: '#b45309',
  sigPaper: '#ffffff',
  sigInk: '#18181b',
  sigBaseline: '#c9c9cf',
}

// El oscuro se diseña aparte (spec §1.3): un escalón de luz por nivel, sin
// bordes de celda ni sombras, selección con placa y barra, texto rojo en
// redInk y nada de rojo o ámbar grande de fondo.
const DARK_C: Palette = {
  bg: '#121316',
  bar: '#17181c',
  surface: '#1b1c20',
  surface2: '#24262b',
  surface3: '#33353c',
  hover: '#2c2e34',
  field: '#24262b',
  ink: '#f4f4f5',
  ink2: '#b4b4bc',
  ink3: '#8f8f98',
  line: '#26282d',
  line2: '#34363c',
  cellBorder: 'transparent',
  lineCtl: '#74757e',
  red: '#ff4438',
  redInk: '#ff6a52',
  redTint: '#322022',
  onRed: '#1a0806',
  warn: '#fbbf24',
  warnBg: '#383121',
  warnInk: '#fcd34d',
  warnLine: 'rgba(251, 191, 36, 0.55)',
  ok: '#34d399',
  okBg: '#1e3430',
  okInk: '#6ee7b7',
  activeBg: '#2c2e34',
  activeInk: '#f4f4f5',
  progressBg: '#3a3c44',
  progressInk: '#ffffff',
  inverse: '#f4f4f5',
  onInverse: '#121316',
  focus: '#f4f4f5',
  scrim: 'rgba(6, 6, 8, 0.62)',
  slotLine: '#3a3c43',
  onStatus: '#121316',
  dgPanel: '#24262b',
  dgLine: '#6e6f78',
  dgGlass: '#33353c',
  dgReported: '#383121',
  dgReportedLine: '#fbbf24',
  sigPaper: '#ffffff',
  sigInk: '#18181b',
  sigBaseline: '#c9c9cf',
}

export const palettes: Readonly<Record<Scheme, Palette>> = { light: LIGHT_C, dark: DARK_C }

// Sans: sin fontFamily, toma la del sistema de cada plataforma (en web, la
// pila de sistema de react-native-web). Mono: la del sistema. Sin fuentes de
// marca (spec §1.4).
export const fonts: { readonly mono: string } = {
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  }),
}

export type TextVariant = 'hero' | 'title' | 'metric' | 'metricSm' | 'h3' | 'rowTitle'
  | 'bodyL' | 'body' | 'label' | 'meta' | 'button' | 'buttonSm' | 'input' | 'inputXl'
  | 'mono' | 'code'

export const sp = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const
export const radii = { chip: 6, ctl: 8, well: 12, cell: 20, pill: 999 } as const
export const lines = { hair: 1, ctl: 1.5, focus: 2, bar: 3 } as const
export const sizes = {
  target: 48, button: 56, buttonSm: 48, field: 56, fieldXl: 72,
  row: 56, rowTwo: 64, chip: 48, tab: 56, icon: 20, iconSm: 16, iconLg: 24,
} as const
export const motion: { readonly ease: (v: number) => number; readonly d1: 160; readonly d2: 200 } = {
  ease: Easing.bezier(0.2, 0, 0, 1),
  d1: 160,
  d2: 200,
}

/** Tope de `maxFontSizeMultiplier` por variante (spec §1.4); el resto, sin
 * tope. Es una prop de `Text`, no de estilo: `Txt` lo aplica solo; quien use
 * `<Text>` con `t.text.*` lo pasa a mano. */
export const textScaleCap: Readonly<Partial<Record<TextVariant, number>>> = {
  hero: 1.3, title: 1.5, metric: 1.5, metricSm: 1.5,
}

const TABULAR: TextStyle['fontVariant'] = ['tabular-nums']

// Escala del teléfono (spec §1.4). Color por defecto: ink, salvo label, meta
// y mono, que la spec usa siempre en ink2. Las cifras grandes van en 600 en
// oscuro y en 700 en claro.
function textStyles(c: Palette, dark: boolean): Record<TextVariant, TextStyle> {
  const big = dark ? '600' : '700'
  return {
    hero: { fontSize: 56, lineHeight: 60, fontWeight: big, letterSpacing: -1.5, fontVariant: TABULAR, color: c.ink },
    title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6, color: c.ink },
    metric: { fontSize: 28, lineHeight: 32, fontWeight: big, letterSpacing: -0.6, color: c.ink },
    metricSm: { fontSize: 24, lineHeight: 28, fontWeight: big, letterSpacing: -0.5, color: c.ink },
    h3: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2, color: c.ink },
    rowTitle: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
    bodyL: { fontSize: 17, lineHeight: 24, fontWeight: '400', color: c.ink },
    body: { fontSize: 16, lineHeight: 22, fontWeight: '400', color: c.ink },
    label: { fontSize: 16, lineHeight: 20, fontWeight: '500', color: c.ink2 },
    meta: { fontSize: 15, lineHeight: 20, fontWeight: '400', color: c.ink2 },
    button: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.ink },
    buttonSm: { fontSize: 16, lineHeight: 20, fontWeight: '600', color: c.ink },
    input: { fontSize: 18, lineHeight: 24, fontWeight: '400', color: c.ink },
    inputXl: { fontSize: 28, lineHeight: 34, fontWeight: '600', fontVariant: TABULAR, color: c.ink },
    mono: {
      fontFamily: fonts.mono, fontSize: 13, lineHeight: 16, fontWeight: '600',
      letterSpacing: 1.2, textTransform: 'uppercase', color: c.ink2,
    },
    code: {
      fontFamily: fonts.mono, fontSize: 30, lineHeight: 36, fontWeight: '700',
      letterSpacing: 2, fontVariant: TABULAR, color: c.ink,
    },
  }
}

export interface Theme {
  readonly scheme: Scheme
  readonly dark: boolean
  readonly c: Palette
  /** Ya con el color por defecto y los pesos del esquema. */
  readonly text: Readonly<Record<TextVariant, TextStyle>>
  /** Fondo, radio, borde y sombra de celda ya resueltos. */
  readonly cell: ViewStyle
}

// Celda en claro: borde de 1 y la sombra de la web (tipada en RN 0.88; anda
// en iOS, Android y web). En oscuro: sin borde y sin sombra.
const CELL_SHADOW = '0 1px 2px rgba(24, 24, 27, 0.04)'

function buildTheme(scheme: Scheme): Theme {
  const c = palettes[scheme]
  const dark = scheme === 'dark'
  return {
    scheme,
    dark,
    c,
    text: textStyles(c, dark),
    cell: dark
      ? { backgroundColor: c.surface, borderRadius: radii.cell, borderWidth: 0 }
      : {
        backgroundColor: c.surface, borderRadius: radii.cell,
        borderWidth: lines.hair, borderColor: c.cellBorder, boxShadow: CELL_SHADOW,
      },
  }
}

const THEMES: Readonly<Record<Scheme, Theme>> = {
  light: buildTheme('light'),
  dark: buildTheme('dark'),
}

/** Tema del sistema: 'dark' → oscuro; cualquier otro valor (incluido null) → claro. */
export function useTheme(): Theme {
  return THEMES[useColorScheme() === 'dark' ? 'dark' : 'light']
}

type NamedStyles = Record<string, ViewStyle | TextStyle | ImageStyle>

/** Estilos por esquema: un StyleSheet.create por esquema y por llamada a
 * makeStyles, hechos una sola vez al cargar el módulo (así el render no
 * escribe nada). */
export function makeStyles<S extends NamedStyles>(fn: (t: Theme) => S): () => Readonly<S> {
  const sheets: Record<Scheme, Readonly<S>> = {
    light: StyleSheet.create(fn(THEMES.light)),
    dark: StyleSheet.create(fn(THEMES.dark)),
  }
  return function useThemedStyles() {
    return sheets[useTheme().scheme]
  }
}

// Último valor conocido de "reducir movimiento", para que cada montaje nuevo
// arranque con él y no con false.
let reduceKnown = false

/** "Reducir movimiento" del sistema (AccessibilityInfo + 'reduceMotionChanged').
 * Anda en iOS, Android y web (en web lee prefers-reduced-motion). */
export function useReducedMotion(): boolean {
  const [on, setOn] = useState(reduceKnown)
  useEffect(() => {
    let alive = true
    const set = (v: boolean) => {
      reduceKnown = v
      if (alive) setOn(v)
    }
    AccessibilityInfo.isReduceMotionEnabled().then(set, () => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', set)
    return () => {
      alive = false
      sub.remove()
    }
  }, [])
  return on
}

/** CSS de web (spec §2.6): fondo de html/body, color-scheme, :focus-visible y
 * reduced-motion. Lo inserta una sola vez el _layout raíz. Las filas
 * (ListRow) llevan data-focus-inset y su anillo va por dentro. */
export function webChromeCss(): string {
  const l = LIGHT_C
  const d = DARK_C
  return [
    ':root { color-scheme: light dark; }',
    `html, body, #root { background-color: ${l.bg}; }`,
    ':focus { outline: none; }',
    `:focus-visible { outline: 2px solid ${l.focus}; outline-offset: 2px; }`,
    '[data-focus-inset]:focus-visible { outline-offset: -2px; }',
    '@media (prefers-color-scheme: dark) {',
    `  html, body, #root { background-color: ${d.bg}; }`,
    `  :focus-visible { outline-color: ${d.focus}; }`,
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  *, *::before, *::after { animation: none !important; transition: none !important; }',
    '}',
  ].join('\n')
}

// ─── Puente de transición: se borra en la fase C ─────────────────────────
// Las pantallas que todavía no migraron (myunit, inspect y resto, fase B)
// leen `colors.x` en StyleSheet.create al nivel del módulo. Si estos alias
// quedaran con los valores oscuros de antes (como pedía la spec §2.7), en
// claro su texto #f4f4f5 caería sobre el papel y las celdas blancas nuevas y
// no se leería. Por eso el puente toma el esquema del sistema UNA vez, al
// cargar la app, y apunta cada clave vieja al token nuevo de ese esquema.
// Límites, a propósito: no sigue un cambio de tema en vivo (lo no migrado se
// actualiza al reabrir la app) y no toca los hex sueltos de esas pantallas.
// Las claves y su forma (#rrggbb, que TireInspector concatena con alfa)
// siguen iguales. `radius` y `space` quedan con los valores de hoy. No se
// crean alias nuevos: cada grupo pasa a useTheme()/makeStyles al migrar y C
// borra este bloque cuando `grep -rn "colors\.\|radius\.\|space\." src` da
// vacío fuera de este archivo.
function legacyColors(c: Palette) {
  return {
    bg: c.bg,
    surface: c.surface,
    surface2: c.surface2,
    surface3: c.surface3,
    text: c.ink,
    muted: c.ink2,
    border: c.line,
    borderStrong: c.lineCtl,
    accent: c.ink, // la selección ahora es de tinta, nunca roja (spec §0.2)
    accentSoft: c.hover,
    good: c.ok,
    fair: c.warn,
    bad: c.red,
    info: c.ink2, // el azul se va del sistema
    chassis: c.dgLine,
    has: c.dgReported,
    hasStroke: c.dgReportedLine,
    danger: c.redInk,
  }
}

/** @deprecated Puente de transición hasta C: claves de antes con los tokens
 * del esquema del sistema al abrir la app. Usar useTheme() o makeStyles(). */
export const colors: Readonly<ReturnType<typeof legacyColors>> =
  legacyColors(palettes[Appearance.getColorScheme() === 'dark' ? 'dark' : 'light'])

/** @deprecated Hasta C. Usar `radii`. */
export const radius = { sm: 10, md: 14, lg: 18 } as const

/** @deprecated Hasta C. Usar `sp`. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const
