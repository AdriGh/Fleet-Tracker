// Recarga de una pantalla de pestaña al volver a ella (fase 1 de la fusión
// DVIR). My unit queda montada mientras el usuario inspecciona: sin esto,
// "Back to my unit" mostraba la unidad de antes del walkaround, y lo que el
// taller cerraba seguía a la vista hasta reiniciar la app.
//
// Recarga cuando la pestaña vuelve a estar a la vista (desde otra pestaña o
// con "Back to my unit" al terminar la inspección) y cuando la app vuelve al
// frente con la pestaña a la vista (en web, al volver a la pestaña del
// navegador). Al montarse a la vista no: la pantalla ya carga sola. Si se
// montó sin estar a la vista (la app abrió en otra pestaña), la primera vez
// que se ve sí recarga, porque lo que cargó al montarse puede ser viejo.
// useAsync conserva los datos mientras recarga, así que nada parpadea.
//
// Al frente, solo si la app estuvo en segundo plano: en iOS 'inactive' →
// 'active' pasa sin salir de la app (el Centro de control, las
// notificaciones, Face ID, una llamada) y no hace falta pedir nada.
import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useEffect, useRef } from 'react'
import { AppState } from 'react-native'

/** `refresh` tiene que ser estable (los `reload` de useAsync lo son). */
export function useRefreshOnReturn(refresh: () => void): void {
  const navigation = useNavigation()
  // Si la próxima llamada de useFocusEffect es la del montaje. Esa llega
  // siempre después de los efectos del montaje (expo-router espera a tener
  // la navegación cargada), así que se decide acá con la pestaña de ese
  // momento: montada a la vista, se saltea; montada atrás, recarga.
  const skip = useRef(true)
  useEffect(() => {
    skip.current = navigation.isFocused()
  }, [navigation])

  useFocusEffect(useCallback(() => {
    if (skip.current) skip.current = false
    else refresh()
  }, [refresh]))

  useEffect(() => {
    let wasAway = false
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') wasAway = true
      else if (next === 'active' && wasAway) {
        wasAway = false
        if (navigation.isFocused()) refresh()
      }
    })
    return () => sub?.remove()
  }, [navigation, refresh])
}
