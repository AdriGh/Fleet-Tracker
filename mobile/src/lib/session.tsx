// Sesión de la app: servidor, token y usuario, más la unidad elegida y, para
// el chofer, el taller elegido (v2.23: una cuenta, varios talleres).
//
// En el teléfono todo va al llavero del sistema (expo-secure-store: Keychain
// en iOS, Keystore en Android). SecureStore no existe en web; la versión web
// (solo para desarrollo, `npx expo start --web`) cae a localStorage.
import * as SecureStore from 'expo-secure-store'
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef,
  useState, type ReactNode,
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

/** Vencimiento (epoch s) del token firmado del server: "<b64>.<firma>",
 * con el vencimiento al final del payload. 0 si no se puede leer. */
function tokenExpiry(token: string): number {
  try {
    const b64 = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const parts = globalThis.atob(b64).split('.')
    return Number(parts[parts.length - 1]) || 0
  } catch {
    return 0
  }
}

interface Stored {
  apiUrl: string
  token: string
  user: SessionUser
  shopId?: number | null  // chofer: el taller que está mirando
}

interface SessionValue {
  ready: boolean
  session: Stored | null
  api: Api
  /** Cuenta de chofer: pantallas y rutas /api/me/*. */
  isDriver: boolean
  unit: string | null
  /** Chofer: el taller elegido (null = la app elige el primero). */
  shopId: number | null
  /** Aviso para mostrar una vez: por qué se cerró la sesión (pantalla de
   * entrada) o qué pasó al entrar (My unit). */
  notice: string
  clearNotice: () => void
  signIn: (apiUrl: string, token: string, user: SessionUser,
    shopId?: number | null, notice?: string) => Promise<void>
  signOut: (notice?: string) => Promise<void>
  setUnit: (unit: string | null) => Promise<void>
  setShop: (shopId: number | null) => Promise<void>
  /** Token renovado por el server: se guarda sin rehacer el cliente. */
  refreshToken: (token: string | null | undefined) => Promise<void>
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Stored | null>(null)
  const [unit, setUnitState] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const tokenRef = useRef<string | null>(null)
  const sessionRef = useRef<Stored | null>(null)

  const store = useCallback(async (s: Stored | null) => {
    sessionRef.current = s
    tokenRef.current = s?.token ?? null
    await writeKey(KEY_SESSION, s ? JSON.stringify(s) : null)
    setSession(s)
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const raw = await readKey(KEY_SESSION)
        const savedUnit = await readKey(KEY_UNIT)
        if (!alive) return
        if (raw) {
          const s = JSON.parse(raw) as Stored
          sessionRef.current = s
          tokenRef.current = s.token
          setSession(s)
        }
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
    user: SessionUser, shopId: number | null = null, why = '') => {
    setNotice(why)
    await writeKey(KEY_UNIT, null)
    setUnitState(null)
    await store({ apiUrl: normalizeBaseUrl(apiUrl), token, user, shopId })
  }, [store])

  const signOut = useCallback(async (why = '') => {
    await store(null)
    await writeKey(KEY_UNIT, null)
    setNotice(why)
    setUnitState(null)
  }, [store])

  const setUnit = useCallback(async (u: string | null) => {
    await writeKey(KEY_UNIT, u)
    setUnitState(u)
  }, [])

  const setShop = useCallback(async (id: number | null) => {
    const s = sessionRef.current
    if (!s || s.shopId === id) return
    // Cada taller tiene sus unidades: la elegida no sirve en el otro.
    await writeKey(KEY_UNIT, null)
    setUnitState(null)
    await store({ ...s, shopId: id })
  }, [store])

  const refreshToken = useCallback(async (token: string | null | undefined) => {
    const s = sessionRef.current
    if (!s || !token || token === s.token) return
    // Solo si estira la sesión más de un día: no reescribir en cada pantalla.
    if (tokenExpiry(token) - tokenExpiry(s.token) < 86_400) return
    sessionRef.current = { ...s, token }
    tokenRef.current = token
    await writeKey(KEY_SESSION, JSON.stringify(sessionRef.current))
  }, [])

  const isDriver = session?.user.role === 'driver'
  const shopId = session?.shopId ?? null
  const apiUrl = session?.apiUrl ?? DEFAULT_API_URL
  const userId = session?.user.id ?? null
  const api = useMemo(
    () => createApi(apiUrl, () => tokenRef.current, {
      driver: isDriver,
      shopId,
      // Token que el server ya no acepta: el chofer entró en otro
      // teléfono, al usuario le cambiaron la contraseña o venció.
      onUnauthorized: () => {
        void signOut(isDriver
          ? 'Your session ended — maybe you signed in on another phone. '
            + 'Join again with a code from your shop.'
          : 'Your session ended. Sign in again.')
      },
    }),
    // userId: un inicio de sesión nuevo rehace el cliente (pantallas nuevas).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiUrl, userId, isDriver, shopId, signOut])

  const clearNotice = useCallback(() => setNotice(''), [])

  const value = useMemo(() => ({
    ready, session, api, isDriver, unit, shopId, notice, clearNotice, signIn,
    signOut, setUnit, setShop, refreshToken,
  }), [ready, session, api, isDriver, unit, shopId, notice, clearNotice,
    signIn, signOut, setUnit, setShop, refreshToken])

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  )
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
