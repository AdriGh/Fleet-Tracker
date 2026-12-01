// Pestañas para la versión web (solo desarrollo: `npx expo start --web`).
// Tabs "headless" de expo-router/ui, con el mismo patrón que la plantilla
// oficial de SDK 58 (la barra recibe las props de TabList; cada botón, las de
// TabTrigger).
import {
  Pressable, StyleSheet, Text, View, type PressableProps,
} from 'react-native'
import {
  TabList, TabSlot, TabTrigger, Tabs, type TabListProps,
  type TabTriggerSlotProps,
} from 'expo-router/ui'

import { colors, radius } from '@/lib/theme'

function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  return (
    <Pressable {...(props as PressableProps)}
      style={[st.tab, isFocused && st.tabOn]}>
      <Text style={[st.tabText, isFocused && st.tabTextOn]}>{children}</Text>
    </Pressable>
  )
}

function TabBar(props: TabListProps) {
  return <View {...props} style={st.bar} />
}

export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <TabBar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>My unit</TabButton>
          </TabTrigger>
          <TabTrigger name="inspect" href="/inspect" asChild>
            <TabButton>Inspect</TabButton>
          </TabTrigger>
          <TabTrigger name="account" href="/account" asChild>
            <TabButton>Account</TabButton>
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  )
}

const st = StyleSheet.create({
  bar: {
    flexDirection: 'row', gap: 6, padding: 8, backgroundColor: colors.surface,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radius.sm, alignItems: 'center' },
  tabOn: { backgroundColor: colors.surface3 },
  tabText: { color: colors.muted, fontWeight: '700' },
  tabTextOn: { color: colors.text },
})
