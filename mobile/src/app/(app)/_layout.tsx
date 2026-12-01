// Grupo (app): todo lo que exige sesión. Sin sesión → login.
import { Redirect } from 'expo-router'
import { ActivityIndicator, View } from 'react-native'

import AppTabs from '@/components/app-tabs'
import { useSession } from '@/lib/session'
import { colors } from '@/lib/theme'

export default function AppLayout() {
  const { ready, session } = useSession()
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center',
        backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    )
  }
  if (!session) return <Redirect href="/login" />
  return <AppTabs />
}
