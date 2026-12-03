// Confirmación nativa antes de algo que no se deshace solo (en web, la del
// navegador). `ok` es el texto del botón que sigue adelante.
import { Alert, Platform } from 'react-native'

export function confirm(title: string, message: string,
  ok: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? false)
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}
