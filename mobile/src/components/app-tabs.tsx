// Pestañas nativas (iOS / Android) — expo-router/native-tabs en SDK 58.
// La versión web vive en app-tabs.web.tsx (NativeTabs no corre en web).
import { NativeTabs } from 'expo-router/native-tabs'

import { colors } from '@/lib/theme'

export default function AppTabs() {
  return (
    <NativeTabs backgroundColor={colors.surface} indicatorColor={colors.surface3}
      labelStyle={{ selected: { color: colors.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>My unit</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="truck.box.fill" md="local_shipping" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inspect">
        <NativeTabs.Trigger.Label>Inspect</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checklist" md="fact_check" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
