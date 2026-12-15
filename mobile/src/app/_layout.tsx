// Raíz de la app: sesión, tema que sigue al sistema y navegación en stack.
// Las pestañas viven en el grupo (app), que además exige sesión; login y
// join quedan afuera.
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect, useInsertionEffect } from 'react'
import { Platform } from 'react-native'

import { SessionProvider } from '@/lib/session'
import { useReducedMotion, useTheme, webChromeCss } from '@/lib/theme'

/** Solo web: crea una vez `<style id="rs-chrome">` con webChromeCss() (fondo
 * de la página, foco con :focus-visible y reduced-motion). En nativo no hace
 * nada: el fondo lo pone SystemUI, el foco va con estado en cada primitiva y
 * el movimiento con useReducedMotion. */
function useWebChrome() {
  useInsertionEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    if (document.getElementById('rs-chrome')) return
    const el = document.createElement('style')
    el.id = 'rs-chrome'
    el.textContent = webChromeCss()
    document.head.appendChild(el)
  }, [])
}

export default function RootLayout() {
  const t = useTheme()
  const reduce = useReducedMotion()
  useWebChrome()
  // Pinta la vista raíz (en web, el body): evita el destello al rotar o al
  // abrir el teclado.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(t.c.bg).catch(() => {})
  }, [t.c.bg])
  const nav = t.dark ? DarkTheme : DefaultTheme
  return (
    <SessionProvider>
      <ThemeProvider value={{
        ...nav,
        colors: {
          ...nav.colors,
          primary: t.c.ink,
          background: t.c.bg,
          card: t.c.bar,
          text: t.c.ink,
          border: t.c.line,
          notification: t.c.red,
        },
      }}>
        <StatusBar style="auto" />
        <Stack screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: t.c.bg },
          animation: reduce ? 'none' : 'default',
        }} />
      </ThemeProvider>
    </SessionProvider>
  )
}
