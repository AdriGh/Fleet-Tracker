// Recarga de una pantalla de pestaña al volver a ella (fase 1 de la fusión
// DVIR). My unit queda montada mientras el usuario inspecciona: sin esto,
// "Back to my unit" mostraba la unidad de antes del walkaround, y lo que el
// taller cerraba seguía a la vista hasta reiniciar la app.
//
// Recarga cuando la pestaña vuelve a estar a la vista (desde otra pestaña o
// con "Back to my unit" al terminar la inspección) y cuando la app vuelve al
// frente con la pestaña a la vista (en web, al volver a la pestaña del
// navegador). La primera vez no: la pantalla ya carga al montarse. useAsync
// conserva los datos mientras recarga, así que nada parpadea.
import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useEffect, useRef } from 'react'
import { AppState } from 'react-native'

/** `refresh` tiene que ser estable (los `reload` de useAsync lo son). */
export function useRefreshOnReturn(refresh: () => void): void {
  const navigation = useNavigation()
  const shown = useRef(false)

  useFocusEffect(useCallback(() => {
    if (shown.current) refresh()
    shown.current = true
  }, [refresh]))

  useEffect(() => {
    let state = AppState.currentState
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && state !== 'active' && navigation.isFocused()) refresh()
      state = next
    })
    return () => sub?.remove()
  }, [navigation, refresh])
}
