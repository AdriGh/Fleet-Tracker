// Foto con la cámara para un paso del walkaround (expo-image-picker, SDK 58:
// mediaTypes como array, resultado { canceled, assets }). Devuelve null si
// el chofer cancela o no da permiso.
import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'

import type { UploadFile } from './api'

export async function takePhoto(): Promise<UploadFile | null> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) return null
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'], quality: 0.7,
  })
  if (result.canceled || !result.assets?.length) return null
  const a = result.assets[0]
  return {
    uri: a.uri,
    name: a.fileName ?? `photo-${Date.now()}.jpg`,
    type: a.mimeType ?? 'image/jpeg',
    file: a.file ?? undefined,
  }
}
