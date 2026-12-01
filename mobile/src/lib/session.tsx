// Sesión de la app: servidor, token y usuario, más la unidad elegida.
//
// En el teléfono todo va al llavero del sistema (expo-secure-store: Keychain
// en iOS, Keystore en Android). SecureStore no existe en web; la versión web
// (solo para desarrollo, `npx expo start --web`) cae a localStorage.
import * as SecureStore from 'expo-secure-store'
import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode,
} from 'react'
import { Platform } from 'react-native'

import { createApi, normalizeBaseUrl, type Api, type SessionUser } from './api'

const KEY_SESSION = 'rigsmith.session'
const KEY_UNIT = 'rigsmith.unit'

// Servidor por defecto: EXPO_PUBLIC_API_URL (.env); se puede cambiar en el
// login (taller local vs. el VPS). Acceso estático: Expo lo inyecta al build.
export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:8765'

async function readKey(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null
  return SecureStore.getItemAsync(key)
}

async function writeKey(key: string, value: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (value === null) globalThis.localStorage?.removeItem(key)
    else globalThis.localStorage?.setItem(key, value)
    return
  }
  if (value === null) await SecureStore.deleteItemAsync(key)
  else await SecureStore.setItemAsync(key, value)
}

interface Stored {
  apiUrl: string
  token: string
  user: SessionUser
  shop?: string           // choferes: el taller que los invitó
}

interface SessionValue {
  ready: boolean
  session: Stored | null
  api: Api
  /** Cuenta de chofer (rol 'driver'): pantallas y rutas /api/me/*. */
  isDriver: boolean
  unit: string | null
  /** Por qué se cerró la sesión (el login lo muestra una vez). */
  notice: string
  signIn: (apiUrl: string, token: string, user: SessionUser,
    shop?: string) => Promise<void>
  signOut: (notice?: string) => Promise<void>
  setUnit: (unit: string | null) => Promise<void>
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Stored | null>(null)
  const [unit, setUnitState] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const raw = await readKey(KEY_SESSION)
        const savedUnit = await readKey(KEY_UNIT)
        if (!alive) return
        if (raw) setSession(JSON.parse(raw) as Stored)
        setUnitState(savedUnit)
      } catch {
        /* sesión corrupta: se empieza de cero */
      } finally {
        if (alive) setReady(true)
      }
    })()
    return () => { alive = false }
  }, [])

  const signIn = useCallback(async (apiUrl: string, token: string,
    user: SessionUser, shop?: string) => {
    const s: Stored = { apiUrl: normalizeBaseUrl(apiUrl), token, user, shop }
    await writeKey(KEY_SESSION, JSON.stringify(s))
    setNotice('')
    setSession(s)
  }, [])

  const signOut = useCallback(async (why = '') => {
    await writeKey(KEY_SESSION, null)
    await writeKey(KEY_UNIT, null)
    setNotice(why)
    setSession(null)
    setUnitState(null)
  }, [])

  const setUnit = useCallback(async (u: string | null) => {
    await writeKey(KEY_UNIT, u)
    setUnitState(u)
  }, [])

  const isDriver = session?.user.role === 'driver'
  const api = useMemo(
    () => createApi(session?.apiUrl ?? DEFAULT_API_URL, session?.token, {
      driver: isDriver,
      // Token que el server ya no acepta: el taller desconectó al chofer,
      // le cambiaron la contraseña al usuario o venció (30 días).
      onUnauthorized: () => {
        void signOut(isDriver
          ? 'Your shop disconnected this phone or your session ended. '
            + 'Join again with your number.'
          : 'Your session ended. Sign in again.')
      },
    }),
    [session, isDriver, signOut])

  const value = useMemo(() => ({
    ready, session, api, isDriver, unit, notice, signIn, signOut, setUnit,
  }), [ready, session, api, isDriver, unit, notice, signIn, signOut,
    setUnit])

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  )
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
