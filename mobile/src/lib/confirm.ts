// Confirmación antes de una acción destructiva: la del sistema en iOS y
// Android (Alert) y la del navegador en web (solo desarrollo). La app no
// tiene modales propios (spec §1.1, `scrim`).
import { Alert, Platform } from 'react-native'

/** true si la persona confirma. `ok` es el botón destructivo y `keep` el que
 * no hace nada. En web el navegador pone sus botones (Aceptar y Cancelar):
 * el título y el mensaje tienen que alcanzar solos. */
export function confirm(title: string, message: string, ok: string,
  keep = 'Cancel'): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false)
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: keep, style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}
