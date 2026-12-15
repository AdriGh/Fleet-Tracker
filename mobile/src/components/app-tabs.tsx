// Pestañas nativas (iOS / Android): expo-router/native-tabs en SDK 58.
// La versión web vive en app-tabs.web.tsx (NativeTabs no corre en web).
//
// Colores del tema del sistema (spec §2.5). En iOS no hay placa: la pestaña
// elegida va en `ink`. En Android, el ícono en `ink` sobre una placa clara
// (la píldora del sistema): surface3 en claro y hover en oscuro, como la
// placa de la versión web; nunca un bloque de tinta debajo del botón
// principal. Las etiquetas quedan en 13/600, el tamaño de sistema de las
// barras; la pestaña entera cumple los 48 dp. En iOS 26 y posteriores el
// fondo de la barra lo dibuja el sistema y backgroundColor y shadowColor no
// tienen efecto.
import { NativeTabs } from 'expo-router/native-tabs'

import { useTheme } from '@/lib/theme'

export default function AppTabs() {
  const { c, dark } = useTheme()
  const label = { fontSize: 13, fontWeight: '600' } as const
  // Fondo de cada pantalla: el del tema, también durante la transición.
  const content = { backgroundColor: c.bg }
  return (
    <NativeTabs
      backgroundColor={c.bar}
      indicatorColor={dark ? c.hover : c.surface3}
      iconColor={{ default: c.ink3, selected: c.ink }}
      labelStyle={{ default: { ...label, color: c.ink3 }, selected: { ...label, color: c.ink } }}
      rippleColor={c.hover}
      labelVisibilityMode="labeled"
      tintColor={c.ink}
      shadowColor={c.line}>
      <NativeTabs.Trigger name="index" contentStyle={content}>
        <NativeTabs.Trigger.Label>My unit</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="truck.box.fill" md="local_shipping" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inspect" contentStyle={content}>
        <NativeTabs.Trigger.Label>Inspect</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checklist" md="fact_check" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="account" contentStyle={content}>
        <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
