// Raíz de la app: sesión + navegación en stack. Las pestañas viven en el
// grupo (app), que además exige sesión; login y join quedan afuera.
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

import { SessionProvider } from '@/lib/session'
import { colors } from '@/lib/theme'

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }} />
    </SessionProvider>
  )
}
