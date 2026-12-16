// Pestañas para la versión web (export web y `npx expo start --web`).
// Tabs "headless" de expo-router/ui, con el mismo patrón que la plantilla
// oficial de SDK 58 (la barra recibe las props de TabList; cada botón, las de
// TabTrigger).
//
// Estilo de la spec §2.5: tres pestañas iguales de 56 o más, con el ícono de
// 24 y la etiqueta de 15/600 (texto operativo: en web no hay tamaño de
// sistema que respetar). La activa lleva la placa `hover` y una barra de
// tinta de 3 abajo y por dentro, en los dos temas: en claro no es un bloque
// de tinta, para no sumar otro bloque negro debajo del botón principal de la
// ActionBar. Texto e ícono en `ink`; las inactivas, en `ink2`. El foco lo
// dibuja el CSS de theme.ts. El estado elegido va con aria-selected
// (react-native-web no lee accessibilityState).
//
// Fase 4 del DVIR: la pestaña de la inspección dice "DVIR", con el ícono
// `dvir` de la maqueta; la ruta sigue siendo /inspect.
import {
  TabList, TabSlot, TabTrigger, Tabs, type TabListProps, type TabTriggerSlotProps,
} from 'expo-router/ui'
import { Pressable, Text, View, type PressableProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, type IconName } from '@/components/Icon'
import { lines, makeStyles, radii, sizes, sp, useTheme } from '@/lib/theme'

const useStyles = makeStyles((t) => ({
  slot: { flex: 1 },
  bar: {
    flexDirection: 'row', gap: sp[1], paddingHorizontal: sp[2], paddingTop: sp[1],
    backgroundColor: t.c.bar, borderTopWidth: lines.hair, borderTopColor: t.c.line,
  },
  tab: {
    flex: 1, minHeight: sizes.tab, alignItems: 'center', justifyContent: 'center', gap: 2,
    paddingVertical: 6, paddingHorizontal: sp[1], borderRadius: radii.well, overflow: 'hidden',
  },
  tabOn: { backgroundColor: t.c.hover },
  pressed: { backgroundColor: t.c.hover },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: t.c.ink2 },
  labelOn: { color: t.c.ink },
  selBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, height: lines.bar,
    backgroundColor: t.c.ink,
  },
}))

function TabButton({ children, icon, isFocused, ...props }: TabTriggerSlotProps & { icon: IconName }) {
  const t = useTheme()
  const st = useStyles()
  const on = !!isFocused
  return (
    <Pressable {...(props as PressableProps)} accessibilityRole="tab" aria-selected={on}
      style={({ pressed }) => [st.tab, on && st.tabOn, pressed && !on && st.pressed]}>
      <Icon name={icon} size={24} color={on ? t.c.ink : t.c.ink2} />
      <Text style={[st.label, on && st.labelOn]} numberOfLines={1}>{children}</Text>
      {on ? <View style={st.selBar} /> : null}
    </Pressable>
  )
}

function TabBar(props: TabListProps) {
  const st = useStyles()
  const insets = useSafeAreaInsets()
  return (
    <View {...props} accessibilityRole="tablist"
      style={[st.bar, { paddingBottom: sp[1] + insets.bottom }]} />
  )
}

export default function AppTabs() {
  const st = useStyles()
  return (
    <Tabs>
      <TabSlot style={st.slot} />
      <TabList asChild>
        <TabBar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon="fleet">My unit</TabButton>
          </TabTrigger>
          <TabTrigger name="inspect" href="/inspect" asChild>
            <TabButton icon="dvir">DVIR</TabButton>
          </TabTrigger>
          <TabTrigger name="account" href="/account" asChild>
            <TabButton icon="user">Account</TabButton>
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  )
}
