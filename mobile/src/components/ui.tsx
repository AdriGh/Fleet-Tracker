// Primitivas de UI de la app móvil, estilo fusión (spec §3). Todo color sale
// del tema (useTheme / makeStyles): acá no hay hex ni rgba. Las pantallas
// importan todo de '@/components/ui', íconos y logo incluidos.
//
// Accesibilidad, igual en iOS, Android y web:
// - Los estados (selected, checked, busy) van con las props aria-*: React
//   Native las pasa a accessibilityState en iOS y Android, y
//   react-native-web 0.21 solo entiende esas (ignora el objeto
//   accessibilityState). `disabled` lo pone Pressable en las dos.
// - Los grupos no interactivos llevan `accessible` solo en nativo: en web lo
//   volvería enfocable con Tab.
// - El anillo de foco: en web lo dibuja el CSS de :focus-visible (theme.ts);
//   en nativo, cada control lo dibuja con estado (onFocus/onBlur), porque el
//   toque no mueve el foco y así el anillo no aparece al tocar.
import {
  Children, createContext, useContext, useEffect, useState, type ReactNode,
} from 'react'
import {
  AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  RefreshControl, ScrollView, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'

import { Icon, type IconName } from '@/components/Icon'
import {
  lines, makeStyles, radii, sizes, sp, textScaleCap, useReducedMotion, useTheme,
  type TextVariant, type Theme,
} from '@/lib/theme'

export { Icon, Logo } from '@/components/Icon'
export type { IconName } from '@/components/Icon'

export type Status = 'urgent' | 'warn' | 'ok' | 'progress' | 'neutral' | 'missing'
export type ButtonKind = 'ink' | 'outline' | 'quiet' | 'danger'
type Tone = 'ink' | 'ink2' | 'red' | 'warn' | 'ok'
type SegTone = 'ok' | 'warn' | 'urgent'

const NATIVE = Platform.OS !== 'web'

// Solo web: marca una fila para que el CSS dibuje su anillo por dentro
// (data-focus-inset). En nativo la fila lo hace con outlineOffset -2.
const INSET_FOCUS = (Platform.OS === 'web' ? { dataSet: { focusInset: 'true' } } : {}) as object

// Variantes de 24 o más: ahí el texto rojo de claro va en `red` (spec §3.3).
const BIG_TEXT: ReadonlySet<TextVariant> = new Set<TextVariant>(
  ['hero', 'title', 'metric', 'metricSm', 'inputXl', 'code'])

const useStyles = makeStyles((t) => {
  const c = t.c
  const ring = { outlineWidth: lines.focus, outlineStyle: 'solid', outlineColor: c.focus } as const
  return {
    grow: { flex: 1 },
    shrink: { flexShrink: 1 },
    tabular: { fontVariant: ['tabular-nums'] },
    clip: { overflow: 'hidden' },
    ring: { ...ring, outlineOffset: 2 },
    ringIn: { ...ring, outlineOffset: -2 },
    pressHover: { backgroundColor: c.hover },
    selBar: {
      position: 'absolute', left: 0, right: 0, bottom: 0, height: lines.bar,
      backgroundColor: c.ink,
    },

    // Screen y ActionBar
    safe: { flex: 1, backgroundColor: c.bg },
    content: { paddingHorizontal: sp[4], paddingTop: sp[4], paddingBottom: sp[6] },
    barSafe: { backgroundColor: c.bar, borderTopWidth: lines.hair, borderTopColor: c.line },
    bar: {
      flexDirection: 'row', alignItems: 'center', gap: sp[2],
      paddingVertical: sp[3], paddingHorizontal: sp[4],
    },

    // Cabecera
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: sp[3] },
    eyebrowGap: { marginBottom: sp[1] },
    subGap: { marginTop: sp[2] },

    // Button
    btn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: sp[2],
      borderRadius: radii.well,
    },
    btnLg: { minHeight: sizes.button, paddingHorizontal: 20, paddingVertical: 10 },
    btnMd: { minHeight: sizes.buttonSm, paddingHorizontal: sp[4], paddingVertical: sp[2] },
    btnInk: { backgroundColor: c.inverse, borderWidth: lines.ctl, borderColor: c.inverseLine },
    btnOutline: { backgroundColor: c.surface, borderWidth: lines.ctl, borderColor: c.lineCtl },
    btnQuiet: { backgroundColor: 'transparent' },
    btnDanger: { backgroundColor: c.surface, borderWidth: lines.ctl, borderColor: c.red },
    // Deshabilitado: el de tinta pasa a una placa apagada (sin el borde claro
    // en oscuro); los de borde conservan su fondo y bajan el borde a line2.
    // Ninguno pesa más que uno activo.
    offInk: t.dark
      ? { backgroundColor: c.surface2, borderColor: c.line2 }
      : { backgroundColor: c.surface3, borderColor: c.surface3 },
    offLine: { borderColor: c.line2 },
    // Tinta presionada: en claro baja la opacidad; en oscuro la placa pasa a
    // hover, como la web.
    pressInk: t.dark ? { backgroundColor: c.hover } : { opacity: 0.88 },
    pressDanger: { backgroundColor: c.redTint },
    shift: { transform: [{ translateY: 1 }] },
    flex2: { flex: 2 },
    selfStretch: { alignSelf: 'stretch' },
    selfStart: { alignSelf: 'flex-start' },
    btnText: { textAlign: 'center', flexShrink: 1 },

    // Metric y KeyValue
    metric: { gap: sp[2] },
    metricHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    kv: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      gap: sp[3], minHeight: sizes.row, paddingVertical: sp[3],
    },
    kvCompact: { minHeight: sizes.target, paddingVertical: sp[2] },
    kvLine: { borderBottomWidth: lines.hair, borderBottomColor: c.line },
    kvValue: { flexShrink: 1, textAlign: 'right' },

    // ListRow y SectionHeader
    row: {
      flexDirection: 'row', alignItems: 'center', gap: sp[3], minHeight: sizes.row,
      paddingVertical: sp[3], paddingHorizontal: sp[4],
    },
    rowTwo: { minHeight: sizes.rowTwo },
    rowMain: {
      flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
      columnGap: sp[3], rowGap: 6,
    },
    rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', gap: 2 },
    rowPlain: { fontWeight: '400' },
    rowDivider: {
      position: 'absolute', left: sp[4], right: 0, bottom: 0, height: lines.hair,
      backgroundColor: c.line,
    },
    rowDividerIcon: { left: 52 },
    section: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      gap: sp[3], minHeight: sizes.target,
    },
    sectionInset: { paddingHorizontal: sp[4] },

    // StatusChip y Chip
    chip: {
      flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', flexShrink: 1,
      gap: 6, minHeight: 32, paddingLeft: sp[2], paddingRight: sp[3],
      borderRadius: radii.chip, borderWidth: lines.ctl,
    },
    chipDashed: { borderStyle: 'dashed' },
    chipText: { fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1 },
    pick: {
      flexDirection: 'row', alignItems: 'center', gap: sp[2], minHeight: sizes.chip,
      paddingHorizontal: sp[4], borderRadius: radii.well, borderWidth: lines.ctl,
      borderColor: c.lineCtl, backgroundColor: 'transparent', overflow: 'hidden',
    },
    pickOn: { backgroundColor: c.activeBg, borderColor: c.activeBg },
    pickCenter: { justifyContent: 'center' },
    pickText: { ...t.text.rowTitle, flexShrink: 1 },

    // Segmented y ProgressSteps
    segWrap: { gap: sp[2] },
    seg: {
      flexDirection: 'row', gap: sp[1], padding: sp[1], borderWidth: lines.ctl,
      borderColor: c.lineCtl, borderRadius: radii.well, backgroundColor: c.surface,
    },
    segOpt: {
      flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
      gap: sp[2], paddingHorizontal: sp[2], borderRadius: radii.ctl,
      borderWidth: lines.focus, borderColor: 'transparent', overflow: 'hidden',
    },
    segLg: { minHeight: sizes.button },
    segMd: { minHeight: sizes.buttonSm },
    segOn: { backgroundColor: c.activeBg, borderColor: c.activeBg },
    segOk: { backgroundColor: c.okBg, borderColor: c.ok },
    segWarn: { backgroundColor: c.warnBg, borderColor: c.warnLine },
    segUrgent: { backgroundColor: c.redTint, borderColor: c.red },
    segText: { ...t.text.rowTitle, textAlign: 'center', flexShrink: 1 },
    steps: { flexDirection: 'row', gap: sp[1] },
    step: { flex: 1, height: 6, borderRadius: 3 },

    // Field
    field: { gap: sp[2] },
    input: {
      borderRadius: radii.well, borderWidth: lines.ctl, borderColor: c.lineCtl,
      backgroundColor: c.field, paddingHorizontal: sp[4], color: c.ink,
    },
    inputMd: { minHeight: sizes.field, paddingVertical: sp[3], fontSize: 18, fontWeight: '400' },
    inputXl: {
      minHeight: sizes.fieldXl, paddingVertical: sp[3], fontSize: 28, fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    inputMulti: { lineHeight: 24, paddingVertical: 14, textAlignVertical: 'top' },
    inputError: { borderWidth: lines.focus, borderColor: c.red },
    inputFocus: { borderWidth: lines.focus, borderColor: c.focus },

    // Estados
    notice: { borderRadius: radii.well, borderWidth: lines.ctl, padding: sp[4], gap: sp[2] },
    noticeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[3] },
    noticeText: { flex: 1, gap: sp[1] },
    noticeActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: sp[2] },
    empty: {
      alignItems: 'center', gap: sp[2], padding: sp[5], borderRadius: radii.cell,
      borderWidth: lines.focus, borderStyle: 'dashed', borderColor: c.slotLine,
      backgroundColor: c.bg,
    },
    emptyText: { textAlign: 'center', maxWidth: 280 },
    emptyActions: { alignSelf: 'stretch', gap: sp[2], marginTop: sp[2] },
    loading: { gap: sp[3] },
    skelCell: { minHeight: 120, padding: sp[4], gap: sp[3], justifyContent: 'center' },
    skelBar: { height: 12, borderRadius: radii.chip, backgroundColor: c.surface3 },
    skelRow: { minHeight: sizes.row, paddingHorizontal: sp[4], justifyContent: 'center' },
    skelRowLine: { borderBottomWidth: lines.hair, borderBottomColor: c.line },
    w40: { width: '40%' },
    w55: { width: '55%' },
    w60: { width: '60%' },
    w70: { width: '70%' },
    errRow: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[3] },
    errText: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[2] },
    errTextIcon: { marginTop: 1 },
    errTextTxt: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '500', color: c.redInk },

    // StatusCard y FinalScreen
    scHead: {
      flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
      justifyContent: 'space-between', columnGap: sp[3], rowGap: sp[2],
    },
    scTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
    scActions: { gap: sp[2] },
    finalMark: {
      width: 72, height: 72, borderRadius: radii.pill, alignItems: 'center',
      justifyContent: 'center',
    },
    facts: { paddingHorizontal: sp[4] },
  }
})

/** Anillo de foco nativo, con estado. En web no hace nada: va por CSS.
 * `extra` corre al recibir el foco en todas las plataformas. */
function useFocusRing(extra?: () => void) {
  const [on, setOn] = useState(false)
  return {
    on: NATIVE && on,
    handlers: NATIVE
      ? { onFocus: () => { setOn(true); extra?.() }, onBlur: () => setOn(false) }
      : extra ? { onFocus: extra } : {},
  }
}

// --- Screen y ActionBar ---
const InActionBar = createContext(false)

/** Pantalla: área segura con fondo `bg`, teclado que no tapa los campos y
 * contenido con scroll (16 a los lados y arriba, 32 abajo). Con `footer`, la
 * ActionBar queda fija abajo. `inTabs` (por defecto) es para las pantallas
 * de (app): ahí el borde de abajo lo resuelven las pestañas. `onRefresh`
 * suma "tirar para actualizar" al scroll, en iOS y Android (en web no hay
 * gesto); `refreshing` muestra el indicador. */
export function Screen({
  children, footer, inTabs = true, scroll = true, gap = 12, testID, onRefresh, refreshing = false,
}: {
  children: ReactNode
  footer?: ReactNode
  inTabs?: boolean
  scroll?: boolean
  gap?: 12 | 16 | 24
  testID?: string
  onRefresh?: () => void
  refreshing?: boolean
}) {
  const t = useTheme()
  const st = useStyles()
  const edges: Edge[] = !inTabs && !footer
    ? ['top', 'left', 'right', 'bottom']
    : ['top', 'left', 'right']
  return (
    <SafeAreaView style={st.safe} edges={edges} testID={testID}>
      {/* Android va de borde a borde (SDK 58): 'height' se revisa en el
          dispositivo (spec §9.1); si no alcanza, se prueba 'padding'. */}
      <KeyboardAvoidingView style={st.grow}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
        {scroll ? (
          <ScrollView style={st.grow} contentContainerStyle={[st.content, { gap }]}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh && NATIVE ? (
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh}
                tintColor={t.c.ink2} colors={[t.c.ink]} progressBackgroundColor={t.c.surface} />
            ) : undefined}>
            {children}
          </ScrollView>
        ) : (
          <View style={[st.grow, st.content, { gap }]}>{children}</View>
        )}
        {footer ? <ActionBar>{footer}</ActionBar> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

/** Barra fija de acciones: fondo `bar`, borde de 1 arriba y a lo sumo dos
 * botones (el de tinta ocupa el doble que el secundario). Dentro de una
 * pestaña nativa de iOS el área segura incluye la barra de pestañas, así que
 * queda encima de ella. */
export function ActionBar({ children }: { children: ReactNode }) {
  const st = useStyles()
  return (
    <SafeAreaView edges={['bottom']} style={st.barSafe}>
      <View style={st.bar}>
        <InActionBar.Provider value>{children}</InActionBar.Provider>
      </View>
    </SafeAreaView>
  )
}

// --- Texto y cabecera ---
function toneColor(t: Theme, tone: Tone, v: TextVariant): string {
  switch (tone) {
    case 'ink': return t.c.ink
    case 'ink2': return t.c.ink2
    case 'warn': return t.c.warnInk
    case 'ok': return t.c.okInk
    case 'red': return !t.dark && BIG_TEXT.has(v) ? t.c.red : t.c.redInk
  }
}

/** Texto con una variante de la escala (spec §1.4). Sin `tone`, el color de
 * la variante: ink, o ink2 en label, meta y mono. */
export function Txt({ v = 'body', tone, tabular, style, maxFontSizeMultiplier, ...rest }:
  TextProps & { v?: TextVariant; tone?: Tone; tabular?: boolean }) {
  const t = useTheme()
  const st = useStyles()
  return (
    <Text {...rest} maxFontSizeMultiplier={maxFontSizeMultiplier ?? textScaleCap[v]}
      style={[t.text[v], tone ? { color: toneColor(t, tone, v) } : null,
        tabular ? st.tabular : null, style]} />
  )
}

/** Ceja (mono), 4, título (o hero), 8 y subtítulo. `right` va centrado con
 * el título, por ejemplo un botón "Change". */
export function ScreenHeader({ eyebrow, title, hero, sub, right }: {
  eyebrow?: string
  title: string
  hero?: boolean
  sub?: string
  right?: ReactNode
}) {
  const st = useStyles()
  const head = (
    <Txt v={hero ? 'hero' : 'title'} accessibilityRole="header" style={right ? st.grow : undefined}>
      {title}
    </Txt>
  )
  return (
    <View>
      {eyebrow ? <Txt v="mono" style={st.eyebrowGap}>{eyebrow}</Txt> : null}
      {right ? <View style={st.headerRow}>{head}{right}</View> : head}
      {sub ? <Txt v="bodyL" tone="ink2" style={st.subGap}>{sub}</Txt> : null}
    </View>
  )
}

// --- Button ---
/** Botón (spec §3.4). `ink` es la acción principal (una por pantalla);
 * `outline` las secundarias; `quiet` las terciarias; `danger` solo lo
 * destructivo. No hay botones de relleno rojo. */
export function Button({
  title, onPress, kind = 'ink', size = 'lg', icon, iconRight, loading = false, disabled = false,
  full, accessibilityLabel, accessibilityHint, testID,
}: {
  title: string
  onPress: () => void
  kind?: ButtonKind
  size?: 'lg' | 'md'
  icon?: IconName
  iconRight?: IconName
  loading?: boolean
  disabled?: boolean
  /** true: estira al ancho; false: al ancho del texto. Sin valor, el del contenedor. */
  full?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  testID?: string
}) {
  const t = useTheme()
  const st = useStyles()
  const reduce = useReducedMotion()
  const inBar = useContext(InActionBar)
  const ring = useFocusRing()
  const k = kind
  const off = disabled || loading
  const fg = disabled ? (k === 'ink' ? t.c.ink2 : t.c.ink3)
    : k === 'ink' ? t.c.onInverse
      : k === 'quiet' ? t.c.ink2
        : k === 'danger' ? t.c.redInk
          : t.c.ink
  const kindStyle = k === 'ink' ? st.btnInk
    : k === 'outline' ? st.btnOutline
      : k === 'quiet' ? st.btnQuiet
        : st.btnDanger
  const pressStyle = k === 'ink' ? st.pressInk : k === 'danger' ? st.pressDanger : st.pressHover
  // Ocupado: el indicador reemplaza al ícono de la izquierda; con "reducir
  // movimiento", el reloj fijo. El texto no cambia.
  const lead = loading
    ? (reduce ? <Icon name="clock" color={fg} /> : <ActivityIndicator color={fg} size="small" />)
    : icon ? <Icon name={icon} color={fg} /> : null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      aria-busy={loading || undefined}
      disabled={off}
      onPress={onPress}
      testID={testID}
      {...ring.handlers}
      style={({ pressed }) => [
        st.btn, size === 'md' ? st.btnMd : st.btnLg, kindStyle,
        disabled && (k === 'ink' ? st.offInk : st.offLine),
        pressed && !off && [pressStyle, st.shift],
        inBar && (k === 'ink' ? st.flex2 : st.grow),
        full === true && st.selfStretch,
        full === false && st.selfStart,
        ring.on && st.ring,
      ]}>
      {lead}
      <Text style={[size === 'md' ? t.text.buttonSm : t.text.button, st.btnText, { color: fg }]}>
        {title}
      </Text>
      {iconRight ? <Icon name={iconRight} color={fg} /> : null}
    </Pressable>
  )
}

// --- Cell, Metric y KeyValue ---
/** Celda bento: fondo `surface`, radio 20; en claro, borde de 1 y sombra
 * suave; en oscuro, nada de eso. Con `pad={0}` es para listas: las filas
 * traen su propio relleno y la celda recorta sus esquinas. */
export function Cell({ children, pad = 16, gap = 12, style }: {
  children: ReactNode
  pad?: 0 | 16 | 24
  gap?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const st = useStyles()
  return (
    <View style={[t.cell, { padding: pad, gap }, pad === 0 ? st.clip : null, style]}>
      {children}
    </View>
  )
}

/** Métrica: etiqueta, 8, cifra, 8 y contexto (spec §3.5). `urgent` lleva
 * además el ícono alert; `muted` es "no hay dato" ("No PM on record yet"):
 * bodyL en ink2, para que no compita con una cifra de verdad. */
export function Metric({ label, icon, value, tone = 'ink', size = 'lg', context, footer }: {
  label: string
  icon?: IconName
  value: string
  tone?: 'ink' | 'urgent' | 'warn' | 'ok' | 'muted'
  size?: 'lg' | 'md'
  context?: string
  footer?: ReactNode
}) {
  const t = useTheme()
  const st = useStyles()
  const muted = tone === 'muted'
  const v: TextVariant = muted ? 'bodyL' : size === 'md' ? 'metricSm' : 'metric'
  const color = tone === 'urgent' ? (t.dark ? t.c.redInk : t.c.red)
    : tone === 'warn' ? t.c.warnInk
      : tone === 'ok' ? t.c.okInk
        : muted ? t.c.ink2 : t.c.ink
  const lead = tone === 'urgent'
    ? <Icon name="alert" size={18} color={t.c.red} />
    : icon ? <Icon name={icon} size={18} color={t.c.ink2} /> : null
  return (
    <View style={st.metric}>
      <View style={st.metric} accessible={NATIVE}
        accessibilityLabel={NATIVE ? [label, value, context].filter(Boolean).join(', ') : undefined}>
        <View style={st.metricHead}>
          {lead}
          <Txt v="label" style={st.shrink}>{label}</Txt>
        </View>
        <Txt v={v} tabular={!muted} style={{ color }}>{value}</Txt>
        {context ? <Txt v="meta">{context}</Txt> : null}
      </View>
      {footer}
    </View>
  )
}

/** Fila de dato: etiqueta mono a la izquierda y valor a la derecha, con
 * divisor. `compact` (alto 48) es para StatusCard; `last` va sin divisor.
 * Varias seguidas van en un View o en una Cell con gap={0}: la fila ya trae
 * su alto y su divisor. */
export function KeyValue({ label, value, tabular, compact, last }: {
  label: string
  value: string
  tabular?: boolean
  compact?: boolean
  last?: boolean
}) {
  const st = useStyles()
  return (
    <View style={[st.kv, compact ? st.kvCompact : null, last ? null : st.kvLine]}
      accessible={NATIVE} accessibilityLabel={NATIVE ? `${label}: ${value}` : undefined}>
      <Txt v="mono" style={st.shrink}>{label}</Txt>
      <Txt v="rowTitle" tabular={tabular} style={st.kvValue}>{value}</Txt>
    </View>
  )
}

// --- ListRow y SectionHeader ---
/** Fila de lista (spec §3.6): 56 o más (64 con meta), divisor con sangría
 * de 16 (52 con ícono). Sin onPress no es interactiva. Con onPress es un
 * botón, o un enlace si lleva `chevron` (navega); `role` manda sobre esa
 * regla (una fila con chevron que no navega es un botón). `disabled` la
 * apaga como al botón: no responde, el título baja a ink2 y se anuncia. */
export function ListRow({
  title, plain, titleTabular, titleLines, meta, metaTone = 'ink2', metaTabular, leading,
  leadingTone = 'ink2', status, trailing, onPress, role, disabled, chevron, selected,
  accessibilityLabel, accessibilityHint, last,
}: {
  title: string
  plain?: boolean
  titleTabular?: boolean
  /** Tope de líneas del título (numberOfLines). */
  titleLines?: number
  meta?: string
  metaTone?: 'ink2' | 'red'
  metaTabular?: boolean
  leading?: IconName
  leadingTone?: 'ink2' | 'ok' | 'warn' | 'urgent' | 'missing'
  status?: { status: Status; label: string; icon?: IconName }
  trailing?: string
  onPress?: () => void
  role?: 'button' | 'link'
  disabled?: boolean
  chevron?: boolean
  selected?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  last?: boolean
}) {
  const t = useTheme()
  const st = useStyles()
  const ring = useFocusRing()
  const name = accessibilityLabel ?? [title, meta, status?.label].filter(Boolean).join(', ')
  const leadColor = leadingTone === 'ok' ? t.c.ok
    : leadingTone === 'warn' ? t.c.warn
      : leadingTone === 'urgent' ? t.c.red
        : t.c.ink2
  const base = [st.row, meta ? st.rowTwo : null]
  // Elegida: como en Chip, aria-selected solo donde vale. En web, un botón
  // lleva aria-pressed y una fila sin rol no lleva nada (lo dice el check y
  // el texto); en nativo, selected.
  const pressedRole = !NATIVE && (role ?? (chevron ? 'link' : 'button')) === 'button'
  // En web, react-native-web deja el Enter de un rol `link` al navegador
  // (lo trata como un <a>), y el div con ese rol no hace nada: la fila que
  // navega se abre a mano. Una sola vez por tecla (sin la repetición).
  const enterKey = !NATIVE && onPress && !disabled
    && (role ?? (chevron ? 'link' : 'button')) === 'link'
    ? {
      onKeyDown: (e: { nativeEvent: { key?: string; repeat?: boolean } }) => {
        if (e.nativeEvent.key === 'Enter' && !e.nativeEvent.repeat) onPress()
      },
    } as object
    : {}
  const inner = (
    <>
      {leading ? <Icon name={leading} size={24} color={leadColor} /> : null}
      <View style={st.rowMain}>
        <View style={st.rowText}>
          <Txt v="rowTitle" tabular={titleTabular} numberOfLines={titleLines}
            style={[plain ? st.rowPlain : null, disabled ? { color: t.c.ink2 } : null]}>
            {title}
          </Txt>
          {meta ? (
            <Txt v="meta" tone={metaTone === 'red' ? 'red' : 'ink2'} tabular={metaTabular}>
              {meta}
            </Txt>
          ) : null}
        </View>
        {status ? <StatusChip status={status.status} label={status.label} icon={status.icon} /> : null}
      </View>
      {trailing ? <Txt v="meta" tabular>{trailing}</Txt> : null}
      {selected ? <Icon name="check" color={t.c.ink} /> : null}
      {chevron ? <Icon name="chevronRight" color={disabled ? t.c.ink3 : t.c.ink2} /> : null}
      {last ? null : <View style={[st.rowDivider, leading ? st.rowDividerIcon : null]} />}
    </>
  )
  if (!onPress) {
    return (
      <View style={base} accessible={NATIVE} accessibilityLabel={NATIVE ? name : undefined}
        aria-selected={NATIVE ? selected : undefined}>
        {inner}
      </View>
    )
  }
  return (
    <Pressable
      accessibilityRole={role ?? (chevron ? 'link' : 'button')}
      accessibilityLabel={name}
      accessibilityHint={accessibilityHint}
      aria-selected={NATIVE ? selected : undefined}
      aria-pressed={pressedRole ? selected : undefined}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onPress={onPress}
      {...enterKey}
      {...ring.handlers}
      {...INSET_FOCUS}
      style={({ pressed }) => [base, pressed && !disabled && st.pressHover, ring.on && st.ringIn]}>
      {inner}
    </Pressable>
  )
}

/** Cabecera de sección: mono ink2 con rol header, " · detalle" y una acción
 * quiet a la derecha. `inset` le pone 16 a los lados (dentro de Cell pad 0). */
export function SectionHeader({ title, detail, action, inset }: {
  title: string
  detail?: string
  action?: { label: string; onPress: () => void; icon?: IconName }
  inset?: boolean
}) {
  const st = useStyles()
  return (
    <View style={[st.section, inset ? st.sectionInset : null]}>
      <Txt v="mono" accessibilityRole="header" style={st.shrink}>
        {detail ? `${title} · ${detail}` : title}
      </Txt>
      {action ? (
        <Button kind="quiet" size="md" title={action.label} onPress={action.onPress}
          icon={action.icon} />
      ) : null}
    </View>
  )
}

// --- StatusChip y Chip ---
type StatusLook = { bg: string; border: string; fg: string; glyph: string; icon: IconName; dashed?: true }

// Punteado quiere decir "falta algo"; ámbar, "espera" (spec §3.7). Los que no
// llevan borde lo tienen del color del fondo, así todos miden lo mismo.
function statusLook(t: Theme, s: Status): StatusLook {
  const c = t.c
  switch (s) {
    case 'urgent': return { bg: c.redTint, border: c.red, fg: c.redInk, glyph: c.red, icon: 'alert' }
    case 'warn': return { bg: c.warnBg, border: c.warnLine, fg: c.warnInk, glyph: c.warn, icon: 'stParts' }
    case 'ok': return { bg: c.okBg, border: c.okBg, fg: c.okInk, glyph: c.ok, icon: 'stDone' }
    case 'progress': return {
      bg: c.progressBg, border: t.dark ? c.lineCtl : c.progressBg, fg: c.progressInk,
      glyph: c.progressInk, icon: 'stProgress',
    }
    case 'neutral': return { bg: c.surface, border: c.lineCtl, fg: c.ink, glyph: c.ink2, icon: 'stOpen' }
    case 'missing': return {
      bg: 'transparent', border: c.lineCtl, fg: c.ink2, glyph: c.ink2, icon: 'circleDashed', dashed: true,
    }
  }
}

/** Chip de estado (no interactivo): ícono de 16 y texto 15/600 en una línea. */
export function StatusChip({ status, label, icon }: { status: Status; label: string; icon?: IconName }) {
  const t = useTheme()
  const st = useStyles()
  const k = statusLook(t, status)
  return (
    <View style={[st.chip, { backgroundColor: k.bg, borderColor: k.border }, k.dashed ? st.chipDashed : null]}
      accessible={NATIVE} accessibilityLabel={NATIVE ? label : undefined}>
      <Icon name={icon ?? k.icon} size={16} color={k.glyph} />
      <Text style={[st.chipText, { color: k.fg }]} numberOfLines={1}>{label}</Text>
    </View>
  )
}

const CHIP_GLYPH: Partial<Record<Status, IconName>> = {
  ok: 'check', warn: 'minus', urgent: 'x', missing: 'circleDashed',
}

/** Chip elegible (48 o más). Elegido: en claro, placa de tinta; en oscuro,
 * placa un escalón más clara y barra de tinta abajo. El contenedor de una
 * fila de chips lleva accessibilityRole "tablist" (o "radiogroup") y nombre.
 * `onFocus` corre en las tres plataformas (la fila con scroll lo usa para
 * traer a la vista el chip enfocado); `align="center"` es para grillas. */
export function Chip({
  label, selected, onPress, role = 'tab', icon, status, meta, accessibilityLabel, onFocus,
  align = 'start',
}: {
  label: string
  selected: boolean
  onPress: () => void
  role?: 'tab' | 'radio' | 'button'
  icon?: IconName
  status?: Status
  meta?: string
  accessibilityLabel?: string
  onFocus?: () => void
  align?: 'start' | 'center'
}) {
  const t = useTheme()
  const st = useStyles()
  const ring = useFocusRing(onFocus)
  const plate = selected && !t.dark
  const fg = selected ? t.c.activeInk : t.c.ink
  const glyph = status ? CHIP_GLYPH[status] : undefined
  const glyphColor = plate ? t.c.activeInk
    : status === 'ok' ? t.c.ok
      : status === 'warn' ? t.c.warn
        : status === 'urgent' ? t.c.red
          : t.c.ink2
  // Estado según el rol: radio -> checked; tab -> selected; button -> pressed
  // en web (aria-selected no vale en un botón) y selected en nativo (RN no
  // tiene "pressed" en accessibilityState).
  const pressedRole = role === 'button' && !NATIVE
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={accessibilityLabel}
      aria-checked={role === 'radio' ? selected : undefined}
      aria-selected={role !== 'radio' && !pressedRole ? selected : undefined}
      aria-pressed={pressedRole ? selected : undefined}
      onPress={onPress} {...ring.handlers}
      style={({ pressed }) => [st.pick, align === 'center' && st.pickCenter, selected && st.pickOn,
        pressed && !selected && st.pressHover, ring.on && st.ring]}>
      {icon ? <Icon name={icon} color={fg} /> : null}
      <Text style={[st.pickText, { color: fg }]}>
        {label}
        {meta ? <Text style={{ color: plate ? t.c.activeInk : t.c.ink2 }}>{` · ${meta}`}</Text> : null}
      </Text>
      {glyph ? <Icon name={glyph} size={16} color={glyphColor} /> : null}
      {selected && t.dark ? <View style={st.selBar} /> : null}
    </Pressable>
  )
}

// --- Segmented y ProgressSteps ---
const TONE_GLYPH: Record<SegTone, IconName> = { ok: 'check', warn: 'minus', urgent: 'x' }

type SegOptionData<V extends string> = {
  value: V
  label: string
  icon?: IconName
  tone?: SegTone
  disabled?: boolean
  accessibilityLabel?: string
}

/** Control segmentado: grupo de radios (spec §3.8). Elegida sin tono, placa
 * de tinta (más la barra en oscuro); con tono, tinte, borde de 2, barra de 3
 * abajo del color del tono (el mismo lenguaje de "elegido" que la placa) e
 * ícono de forma (check, minus, x), que no depende del color. */
export function Segmented<V extends string>({ label, showLabel, options, value, onChange, size = 'lg' }: {
  label: string
  showLabel?: boolean
  options: SegOptionData<V>[]
  value: V | ''
  onChange: (v: V) => void
  size?: 'lg' | 'md'
}) {
  const st = useStyles()
  return (
    <View style={st.segWrap}>
      {showLabel ? <Txt v="label">{label}</Txt> : null}
      <View style={st.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => (
          <SegOption key={o.value} option={o} checked={value === o.value} size={size}
            onPress={() => onChange(o.value)} />
        ))}
      </View>
    </View>
  )
}

function SegOption<V extends string>({ option: o, checked, size, onPress }: {
  option: SegOptionData<V>
  checked: boolean
  size: 'lg' | 'md'
  onPress: () => void
}) {
  const t = useTheme()
  const st = useStyles()
  const ring = useFocusRing()
  const tone = checked ? o.tone : undefined
  const fg = tone === 'ok' ? t.c.okInk
    : tone === 'warn' ? t.c.warnInk
      : tone === 'urgent' ? t.c.redInk
        : checked ? t.c.activeInk
          : o.disabled ? t.c.ink3 : t.c.ink
  const toneStyle = tone === 'ok' ? st.segOk : tone === 'warn' ? st.segWarn : tone === 'urgent' ? st.segUrgent : null
  const toneBar = tone === 'ok' ? t.c.ok : tone === 'warn' ? t.c.warn : tone === 'urgent' ? t.c.red : null
  const ic = tone ? TONE_GLYPH[tone] : o.icon
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={o.accessibilityLabel}
      aria-checked={checked} disabled={o.disabled} onPress={onPress} {...ring.handlers}
      style={({ pressed }) => [st.segOpt, size === 'md' ? st.segMd : st.segLg,
        checked && !tone && st.segOn, toneStyle, pressed && !checked && st.pressHover,
        ring.on && st.ring]}>
      {ic ? <Icon name={ic} color={checked ? fg : t.c.ink2} /> : null}
      <Text style={[st.segText, { color: fg }]}>{o.label}</Text>
      {checked && !tone && t.dark ? <View style={st.selBar} /> : null}
      {toneBar ? <View style={[st.selBar, { backgroundColor: toneBar }]} /> : null}
    </Pressable>
  )
}

/** Avance por pasos: un segmento por paso, sin números ni marcas. El dato va
 * en el rol progressbar ("Step i of n"); los segmentos son decorativos. */
export function ProgressSteps({ total, current, flagged }: {
  total: number
  current: number
  flagged?: boolean[]
}) {
  const t = useTheme()
  const st = useStyles()
  const n = Math.max(1, total)
  const now = Math.min(Math.max(current, 0), n - 1) + 1
  return (
    <View style={st.steps} accessible={NATIVE} accessibilityRole="progressbar"
      aria-valuemin={1} aria-valuemax={n} aria-valuenow={now} aria-valuetext={`Step ${now} of ${n}`}>
      {Array.from({ length: n }, (_, k) => (
        <View key={k} style={[st.step, {
          backgroundColor: k < current ? (flagged?.[k] ? t.c.red : t.c.ink3)
            : k === current ? t.c.ink : t.c.line2,
        }]} />
      ))}
    </View>
  )
}

// --- Field ---
/** Campo de texto: etiqueta visible (también es el nombre accesible), caja y
 * pista o error. `xl` es el odómetro. Con foco, borde de 2 en `focus`. */
export function Field({ label, hint, error, size = 'md', hideLabel, style, onFocus, onBlur, ...props }:
  TextInputProps & {
    label: string
    hint?: string
    error?: string
    size?: 'md' | 'xl'
    hideLabel?: boolean
  }) {
  const t = useTheme()
  const st = useStyles()
  const [focused, setFocused] = useState(false)
  return (
    <View style={st.field}>
      {hideLabel ? null : <Txt v="label">{label}</Txt>}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.c.ink3}
        selectionColor={t.c.ink}
        {...props}
        // Error: aria-invalid en web; en nativo, el texto del error en la pista.
        aria-invalid={error ? true : undefined}
        accessibilityHint={NATIVE && error ? error : props.accessibilityHint}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          onBlur?.(e)
        }}
        style={[st.input, size === 'xl' ? st.inputXl : st.inputMd,
          props.multiline ? st.inputMulti : null, error ? st.inputError : null,
          focused ? st.inputFocus : null, style]}
      />
      {error ? <FieldError>{error}</FieldError> : hint ? <Txt v="meta">{hint}</Txt> : null}
    </View>
  )
}

// --- Estados ---
type NoticeTone = 'info' | 'warn' | 'urgent' | 'ok'

function noticeLook(t: Theme, tone: NoticeTone): { bg: string; border: string; fg: string; glyph: string; icon: IconName } {
  const c = t.c
  switch (tone) {
    case 'warn': return { bg: c.warnBg, border: c.warnLine, fg: c.warnInk, glyph: c.warn, icon: 'clock' }
    case 'urgent': return { bg: c.redTint, border: c.red, fg: c.redInk, glyph: c.red, icon: 'alert' }
    case 'ok': return { bg: c.okBg, border: c.okBg, fg: c.okInk, glyph: c.ok, icon: 'check' }
    case 'info': return { bg: c.surface2, border: c.surface2, fg: c.ink, glyph: c.ink2, icon: 'info' }
  }
}

/** Aviso con tono (spec §3.10). warn y urgent se anuncian; urgent además es
 * una alerta. `live` anuncia también info y ok (una confirmación que aparece
 * lejos del botón tocado). `onDismiss` agrega "OK" (quiet); `action`, un
 * botón outline. */
export function Notice({ tone = 'info', title, children, icon, action, onDismiss, live }: {
  tone?: NoticeTone
  title?: string
  children: ReactNode
  icon?: IconName
  action?: { label: string; onPress: () => void }
  onDismiss?: () => void
  live?: boolean
}) {
  const t = useTheme()
  const st = useStyles()
  const k = noticeLook(t, tone)
  const textOnly = Children.toArray(children).every((ch) => typeof ch === 'string' || typeof ch === 'number')
  return (
    <View style={[st.notice, { backgroundColor: k.bg, borderColor: k.border }]}
      accessibilityRole={tone === 'urgent' ? 'alert' : undefined}
      accessibilityLiveRegion={live || tone === 'warn' || tone === 'urgent' ? 'polite' : undefined}>
      <View style={st.noticeRow}>
        <Icon name={icon ?? k.icon} color={k.glyph} />
        <View style={st.noticeText}>
          {title ? <Txt v="rowTitle" style={{ color: k.fg }}>{title}</Txt> : null}
          {textOnly ? <Txt v="body" style={{ color: k.fg }}>{children}</Txt> : children}
        </View>
      </View>
      {action || onDismiss ? (
        <View style={st.noticeActions}>
          {action ? <Button kind="outline" size="md" title={action.label} onPress={action.onPress} /> : null}
          {onDismiss ? <Button kind="quiet" size="md" title="OK" onPress={onDismiss} /> : null}
        </View>
      ) : null}
    </View>
  )
}

/** Estado vacío: la celda punteada (el borde es decorativo; el título dice
 * qué falta) con botones md apilados a todo el ancho. */
export function EmptyState({ title, body, icon, actions }: {
  title: string
  body?: string
  icon?: IconName
  actions?: { label: string; onPress: () => void; kind?: ButtonKind; loading?: boolean }[]
}) {
  const t = useTheme()
  const st = useStyles()
  return (
    <View style={st.empty}>
      {icon ? <Icon name={icon} size={28} color={t.c.ink2} /> : null}
      <Txt v="h3" tone="ink2" style={st.emptyText}>{title}</Txt>
      {body ? <Txt v="body" tone="ink2" style={st.emptyText}>{body}</Txt> : null}
      {actions?.length ? (
        <View style={st.emptyActions}>
          {actions.map((a) => (
            <Button key={a.label} size="md" title={a.label} onPress={a.onPress} kind={a.kind}
              loading={a.loading} />
          ))}
        </View>
      ) : null}
    </View>
  )
}

/** Carga: el texto siempre visible (el banco lo espera) y un esqueleto
 * estático, sin brillo. */
export function LoadingState({ label, shape = 'cells' }: {
  label: string
  shape?: 'cells' | 'list' | 'inline'
}) {
  const t = useTheme()
  const st = useStyles()
  return (
    <View style={st.loading} aria-busy>
      <Txt v="meta" accessibilityLiveRegion="polite">{label}</Txt>
      {shape === 'cells' ? [0, 1].map((i) => (
        <View key={i} style={[t.cell, st.skelCell]}>
          <View style={[st.skelBar, st.w40]} />
          <View style={[st.skelBar, st.w70]} />
          <View style={[st.skelBar, st.w55]} />
        </View>
      )) : null}
      {shape === 'list' ? (
        <View style={[t.cell, st.clip]}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[st.skelRow, i < 3 ? st.skelRowLine : null]}>
              <View style={[st.skelBar, st.w60]} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}

/** true si el mensaje es el de "sin conexión" que arma api.ts. */
export function isOfflineError(message: string | null | undefined): boolean {
  return !!message && /^Can't reach the server/.test(message)
}

/** Error de carga: celda sólida, no roja (un error de red no es un estado
 * urgente del producto), con "Try again" si hay onRetry. */
export function ErrorState({ message, onRetry, retrying, retryLabel = 'Try again' }: {
  message: string
  onRetry?: () => void
  retrying?: boolean
  retryLabel?: string
}) {
  const t = useTheme()
  const st = useStyles()
  return (
    <Cell>
      <View style={st.errRow} accessibilityLiveRegion="polite">
        <Icon name={isOfflineError(message) ? 'wifiOff' : 'alert'} size={24} color={t.c.ink2} />
        <Txt v="body" style={st.grow}>{message}</Txt>
      </View>
      {onRetry ? (
        <Button kind="outline" size="md" title={retryLabel} onPress={onRetry} loading={retrying} />
      ) : null}
    </Cell>
  )
}

/** Error de un Field: texto redInk con ícono, que se anuncia al aparecer.
 * Las pantallas usan Notice tone="urgent" o ErrorState. */
function FieldError({ children }: { children: ReactNode }) {
  const t = useTheme()
  const st = useStyles()
  if (children == null || children === false || children === '') return null
  return (
    <View style={st.errText} accessibilityRole="alert" accessibilityLiveRegion="polite"
      accessible={NATIVE}>
      <View style={st.errTextIcon}><Icon name="alert" size={18} color={t.c.red} /></View>
      <Text style={st.errTextTxt}>{children}</Text>
    </View>
  )
}

// --- StatusCard y FinalScreen ---
/** Tarjeta de estado: ceja, título con chip (a la derecha, o debajo si no
 * entra), cuerpo, datos compactos y acciones md apiladas. */
export function StatusCard({ eyebrow, title, body, status, lines: facts, action, secondary }: {
  eyebrow?: string
  title: string
  body?: string
  status?: { status: Status; label: string }
  lines?: { label: string; value: string }[]
  action?: { label: string; onPress: () => void; kind?: ButtonKind; icon?: IconName; loading?: boolean }
  secondary?: { label: string; onPress: () => void; loading?: boolean }
}) {
  const st = useStyles()
  return (
    <Cell>
      <View style={st.scHead}>
        <View style={st.scTitle}>
          {eyebrow ? <Txt v="mono" style={st.eyebrowGap}>{eyebrow}</Txt> : null}
          <Txt v="h3" accessibilityRole="header">{title}</Txt>
        </View>
        {status ? <StatusChip status={status.status} label={status.label} /> : null}
      </View>
      {body ? <Txt v="body" tone="ink2">{body}</Txt> : null}
      {facts?.length ? (
        <View>
          {facts.map((l, i) => (
            <KeyValue key={l.label} label={l.label} value={l.value} compact
              last={i === facts.length - 1} />
          ))}
        </View>
      ) : null}
      {action || secondary ? (
        <View style={st.scActions}>
          {action ? (
            <Button size="md" title={action.label} onPress={action.onPress} kind={action.kind}
              icon={action.icon} loading={action.loading} />
          ) : null}
          {secondary ? (
            <Button kind="outline" size="md" title={secondary.label} onPress={secondary.onPress}
              loading={secondary.loading} />
          ) : null}
        </View>
      ) : null}
    </Cell>
  )
}

/** Pantalla final (spec §3.11): la marca de 72 arriba a la izquierda (check;
 * con defectos, el triángulo de defectos), el título (que se anuncia una vez
 * al montarse), la nota, los datos en una celda y los botones en la
 * ActionBar. */
export function FinalScreen({ status, title, note, facts, primary, secondary }: {
  status: 'ok' | 'urgent'
  title: string
  note?: string
  facts: { label: string; value: string }[]
  primary: { label: string; onPress: () => void }
  secondary?: { label: string; onPress: () => void }
}) {
  const t = useTheme()
  const st = useStyles()
  const ok = status === 'ok'
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(title)
  }, [title])
  return (
    <Screen gap={16} footer={
      <>
        {secondary ? <Button kind="outline" title={secondary.label} onPress={secondary.onPress} /> : null}
        <Button title={primary.label} onPress={primary.onPress} />
      </>
    }>
      <View style={[st.finalMark, { backgroundColor: ok ? t.c.okBg : t.c.redTint }]}>
        <Icon name={ok ? 'check' : 'defects'} size={36} color={ok ? t.c.okInk : t.c.redInk} />
      </View>
      <View>
        <Txt v="title" accessibilityRole="header">{title}</Txt>
        {note ? <Txt v="bodyL" tone="ink2" style={st.subGap}>{note}</Txt> : null}
      </View>
      {facts.length ? (
        <Cell pad={0} gap={0}>
          <View style={st.facts}>
            {facts.map((f, i) => (
              <KeyValue key={f.label} label={f.label} value={f.value} tabular
                last={i === facts.length - 1} />
            ))}
          </View>
        </Cell>
      ) : null}
    </Screen>
  )
}
