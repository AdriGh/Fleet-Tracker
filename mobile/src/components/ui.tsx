// Primitivas de UI de la app móvil (mismo lenguaje visual que la web:
// superficies oscuras, rojo solo para la acción primaria y el peligro).
import type { ReactNode } from 'react'
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput,
  View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { colors, radius, space } from '@/lib/theme'

export function Screen({ children, scroll = true }: {
  children: ReactNode
  scroll?: boolean
}) {
  return (
    <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[s.content, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={s.eyebrow}>{children}</Text>
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={s.title} accessibilityRole="header">{children}</Text>
}

export function Body({ children, muted = false, style }: {
  children: ReactNode
  muted?: boolean
  style?: StyleProp<TextStyle>
}) {
  return <Text style={[s.body, muted && s.muted, style]}>{children}</Text>
}

export function Card({ children, style }: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return <View style={[s.card, style]}>{children}</View>
}

export function Button({ title, onPress, variant = 'primary', disabled,
  loading, accessibilityLabel }: {
  title: string
  onPress: () => void
  variant?: 'primary' | 'ghost'
  disabled?: boolean
  loading?: boolean
  accessibilityLabel?: string
}) {
  const off = disabled || loading
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn, variant === 'primary' ? s.btnPrimary : s.btnGhost,
        off && s.btnOff, pressed && !off && s.btnPressed,
      ]}>
      {loading
        ? <ActivityIndicator color={colors.text} />
        : <Text style={[s.btnText, variant === 'ghost' && s.btnGhostText]}>{title}</Text>}
    </Pressable>
  )
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={s.input}
        accessibilityLabel={label} {...props} />
    </View>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <Text style={s.error} accessibilityLiveRegion="polite">{children}</Text>
}

export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
  eyebrow: {
    color: colors.muted, fontSize: 11, fontWeight: '700',
    letterSpacing: 1.2, textTransform: 'uppercase',
  },
  title: { color: colors.text, fontSize: 26, fontWeight: '800' },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  muted: { color: colors.muted },
  card: {
    backgroundColor: colors.surface, borderColor: colors.border,
    borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md,
  },
  btn: {
    minHeight: 50, borderRadius: radius.md, alignItems: 'center',
    justifyContent: 'center', paddingHorizontal: space.lg,
  },
  btnPrimary: { backgroundColor: colors.accent },
  btnGhost: {
    backgroundColor: colors.surface, borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  btnOff: { opacity: 0.45 },
  btnPressed: { opacity: 0.85 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  btnGhostText: { color: colors.text },
  field: { gap: 6 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  input: {
    backgroundColor: colors.surface2, color: colors.text,
    borderColor: colors.borderStrong, borderWidth: 1, borderRadius: radius.sm,
    paddingHorizontal: 13, paddingVertical: 12, fontSize: 16,
  },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600' },
})
