// Grupo (app): todo lo que exige sesión. Sin sesión -> login.
// Mientras la sesión carga (spec §2.4): fondo `bg` e indicador en `ink`; con
// "reducir movimiento", el reloj fijo en su lugar. Los dos se llaman "Loading".
import { Redirect } from 'expo-router'
import { ActivityIndicator, Platform, View } from 'react-native'

import AppTabs from '@/components/app-tabs'
import { Icon } from '@/components/Icon'
import { useSession } from '@/lib/session'
import { makeStyles, useReducedMotion, useTheme } from '@/lib/theme'

const useStyles = makeStyles((t) => ({
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.bg },
}))

export default function AppLayout() {
  const { ready, session } = useSession()
  const t = useTheme()
  const st = useStyles()
  const reduce = useReducedMotion()
  if (!ready) {
    return (
      <View style={st.boot}>
        {reduce ? (
          <View accessible={Platform.OS !== 'web'} accessibilityRole="progressbar"
            accessibilityLabel="Loading" aria-busy>
            <Icon name="clock" size={24} color={t.c.ink} />
          </View>
        ) : (
          <ActivityIndicator color={t.c.ink} accessibilityLabel="Loading" />
        )}
      </View>
    )
  }
  if (!session) return <Redirect href="/login" />
  return <AppTabs />
}
