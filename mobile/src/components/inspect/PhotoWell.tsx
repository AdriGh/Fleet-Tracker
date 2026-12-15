// Botón de foto de un paso del walkaround (spec §5.3), privado de Inspect.
// Sin fotos es un pozo punteado (falta algo); con fotos pasa a borde sólido
// verde con un check y "N photos · add another". Abajo van las miniaturas con
// las URI locales que ya devuelve takePhoto(): son solo de la pantalla, no
// cambian nada de lo que se manda. Las fotos suben al sacarlas.
import { useState } from 'react'
import { ActivityIndicator, Image, Platform, Pressable, View } from 'react-native'

import { Icon, Txt } from '@/components/ui'
import { lines, makeStyles, radii, sp, useReducedMotion, useTheme } from '@/lib/theme'

const NATIVE = Platform.OS !== 'web'
const THUMB = 64

const useStyles = makeStyles((t) => ({
  wrap: { gap: sp[3] },
  well: {
    minHeight: 96, borderRadius: radii.well, alignItems: 'center', justifyContent: 'center',
    gap: sp[2], paddingVertical: sp[4], paddingHorizontal: sp[4],
  },
  empty: { borderWidth: lines.focus, borderStyle: 'dashed', borderColor: t.c.lineCtl },
  done: { borderWidth: lines.ctl, borderColor: t.c.ok },
  pressed: { backgroundColor: t.c.hover, transform: [{ translateY: 1 }] },
  // Anillo de foco nativo (teclado o D-pad); en web va por CSS :focus-visible.
  ring: { outlineWidth: lines.focus, outlineStyle: 'solid', outlineColor: t.c.focus, outlineOffset: 2 },
  text: { textAlign: 'center' },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: sp[2] },
  thumb: {
    width: THUMB, height: THUMB, borderRadius: radii.ctl, backgroundColor: t.c.surface2,
  },
}))

export function PhotoWell({ empty, count, uris, onPress, disabled, busy }: {
  /** Texto sin fotos: "Take photo (required)", "Add photo (optional)"… */
  empty: string
  count: number
  uris: readonly string[]
  onPress: () => void
  disabled: boolean
  /** Subiendo una foto: el indicador reemplaza al ícono (el reloj fijo con
   * "reducir movimiento") y se anuncia como ocupado. */
  busy?: boolean
}) {
  const t = useTheme()
  const st = useStyles()
  const reduce = useReducedMotion()
  const [focused, setFocused] = useState(false)
  const has = count > 0
  const label = has ? `${count} photo${count > 1 ? 's' : ''} · add another` : empty
  const lead = busy
    ? (reduce ? <Icon name="clock" size={28} color={t.c.ink2} />
      : <ActivityIndicator color={t.c.ink2} />)
    : <Icon name={has ? 'check' : 'camera'} size={28} color={has ? t.c.ok : t.c.ink2} />
  return (
    <View style={st.wrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={label}
        aria-busy={busy || undefined} disabled={disabled} onPress={onPress}
        {...(NATIVE ? { onFocus: () => setFocused(true), onBlur: () => setFocused(false) } : {})}
        style={({ pressed }) => [st.well, has ? st.done : st.empty,
          pressed && !disabled && st.pressed, NATIVE && focused && st.ring]}>
        {lead}
        <Txt v="rowTitle" style={st.text}>{label}</Txt>
      </Pressable>
      {uris.length ? (
        <View style={st.thumbs} aria-hidden>
          {uris.map((u, i) => (
            <Image key={`${i}-${u}`} source={{ uri: u }} style={st.thumb} resizeMode="cover" />
          ))}
        </View>
      ) : null}
    </View>
  )
}
