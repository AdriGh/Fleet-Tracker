// Cliente de la API de Rigsmith para la app móvil.
//
// Habla con el MISMO backend que la web (FastAPI). La web usa una cookie
// HttpOnly; el teléfono usa `Authorization: Bearer <token>`, que el backend
// ya acepta (auth.user_from_request: cookie primero, Bearer como fallback).
// El token lo guarda session.tsx en el llavero del teléfono.
//
// v2.23: dos tipos de cuenta. El personal del taller usa la API de siempre
// (flota, PM, walkarounds) y además invita choferes desde el teléfono. El
// CHOFER tiene su propia cuenta, puede estar en varios talleres y solo usa
// /api/me/* (el backend le corta el resto); cada request lleva el taller
// elegido en el header X-Rigsmith-Shop.
import { Platform } from 'react-native'

import type { TireRating, TireState, UnitLayout } from './geometry'

export class ApiError extends Error {
  status: number
  /** Motivo para reaccionar (account_exists, name_required, sms_off…). */
  code: string
  constructor(message: string, status: number, code = '') {
    super(message)
    this.status = status
    this.code = code
  }
}

// ----- Tipos (subconjunto de frontend/src/api.ts que usa la app) ---------

export interface SessionUser {
  id: number
  username: string
  name: string
  role: string
  org_id?: number
}

export interface AuthStatus {
  authenticated: boolean
  user: SessionUser | null
  scopes: string[]
  plan: { id: string; label: string; features: string[] } | null
}

export interface FleetUnit {
  id: string
  unit: string
  kind: string
  unit_type: string
  subtype?: string
  company: string
  make: string
  model: string
  year: number | string
  archived: boolean
  open_defects: number
}

export interface UnitTires {
  layout: UnitLayout
  tires: Record<string, TireState>
}

export interface PMUnit {
  unit: string
  model: string
  pm_type: string | null
  last_pm_date: string | null
  current_miles: number | null
  next_due_miles: number | null
  remaining: number | null
}

export interface PMResult {
  available: boolean
  interval: number
  upcoming_miles: number
  units: PMUnit[]
}

export type StepType = 'check' | 'photo' | 'read' | 'sign' | 'tires'

export interface WalkStep {
  id: number
  pos: number
  type: StepType
  label: string
  required: boolean
  verdict: string
  value: string
  note: string
  photos: number
  /** Fase 2a de la fusión DVIR: la categoría que ubica el defecto en el
   * diagrama. Un servidor anterior no la manda. */
  category?: string
}

/** Estado de una corrida. Desde la fase 2b, 'cancelled' (la canceló quien
 * la arrancó) y 'abandoned' (abierta más de 24 h): ninguna de las dos es un
 * DVIR ni se puede enviar. */
export type RunStatus = 'in_progress' | 'submitted' | 'cancelled' | 'abandoned'

export interface WalkaroundRun {
  id: number
  unit: string
  driver: string
  status: RunStatus | string
  defects_created: number
  layout: UnitLayout
  steps: WalkStep[]
  odometer_logged?: boolean
  /** Fase 2a: el DVIR que nació al enviarla (null mientras está abierta).
   * Un servidor anterior no lo manda. */
  dvir_id?: number | null
  /** Fase 2a: el envío ya estaba hecho (un reenvío tras un corte de red o
   * un doble toque). Trae lo mismo y el mismo dvir_id: no es un error. */
  already_submitted?: boolean
}

/** Un chofer del roster del taller, para inspeccionar por él (D8). */
export interface RosterDriver {
  name: string
  company: string
  truck: string
  trailer: string
}

export interface TireResult {
  pos: string
  rating: TireRating
  tread: number | null
  note: string
}

// ----- DVIR (fase 2a de la fusión; la app los muestra desde la fase 4) ---

/** Una foto de un paso o de un defecto. Una quitada con "Redact" vuelve
 * como lápida (`redacted`, sin archivo). La app solo las cuenta: el chofer
 * no tiene una ruta para bajarlas (/api/evidence es del personal). */
export interface DvirPhoto {
  id: number
  redacted?: boolean
  /** Parte del DVIR firmado (la pasó el envío). En un defecto, `false` es una
   * foto que el taller sumó después de firmar: no es del registro firmado. */
  locked?: boolean
}

/** Un DVIR: el walkaround firmado. `result` es lo que se firmó y no cambia;
 * `status` es el estado de hoy ('resolved' cuando el taller cerró todos sus
 * defectos). `signed_at` va en UTC con su zona; `fleet_day`, YYYY-MM-DD. */
export interface DvirSummary {
  id: number
  source: string
  walkaround_id: number | null
  unit: string
  unit_kind: string
  trailer: string
  company: string
  driver: string
  /** Quién lo cargó, si no fue el chofer (el personal del taller, D8). */
  entered_by: string
  inspection_type: string
  signed: boolean
  result: 'safe' | 'defects' | string
  status: 'safe' | 'unsafe' | 'resolved' | string
  defects_count: number
  open_defects: number
  signed_at: string | null
  fleet_day: string
  odometer: number | null
  withdrawn?: boolean
}

export interface DvirStep {
  id: number
  pos: number
  type: StepType
  label: string
  category: string
  required: boolean
  verdict: string
  /** Lectura: el valor. Llantas: el id del mapa (no se muestra). */
  value: string
  note: string
  photos: DvirPhoto[]
  /** Solo en el paso de llantas: las calificadas. */
  tires?: { pos: string; rating: TireRating | string; tread: number | null; note: string }[]
}

export interface DvirDefect {
  id: number
  detail: string
  category: string
  tire_pos: string
  status: 'open' | 'resolved' | string
  /** Al cerrarlo: 'repaired', 'not_needed' o 'duplicate'. */
  resolution: string
  resolved_at: string | null
  opened_at: string | null
  /** El paso que lo creó: sus fotos pasaron al defecto al enviar. */
  walkaround_step_id: number | null
  photos: DvirPhoto[]
}

/** El DVIR completo, de solo lectura: pasos (con sus fotos y la firma),
 * llantas y defectos. */
export interface DvirDetail extends DvirSummary {
  workflow_name: string
  layout: UnitLayout | null
  steps: DvirStep[]
  defects: DvirDefect[]
}

/** Un servidor anterior a la fase 2a no tiene las rutas de los DVIR: da 404
 * "Not Found" (FastAPI), 405, 422 (si otra ruta con parámetro la toma) o el
 * index.html de la web, que no es JSON. Un 404 con otro texto ("DVIR not
 * found.") es del servidor nuevo y sigue de largo, igual que sin red. */
export function missingRoute(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true
  return e.status === 405 || e.status === 422 || (e.status === 404 && e.message === 'Not Found')
}

export interface StepResult {
  step_id: number
  verdict?: string
  value?: string
  note?: string
  tires?: TireResult[]
}

export interface UnitHints {
  kind?: string
  unit_type?: string
  subtype?: string
}

/** Pistas del fleet para el layout de ejes por defecto de la unidad. */
export function hintsOf(u?: FleetUnit): UnitHints {
  return { kind: u?.kind, unit_type: u?.unit_type, subtype: u?.subtype }
}

/** Archivo para subir: en el teléfono va por URI; en web, el File real. */
export interface UploadFile {
  uri: string
  name: string
  type: string
  file?: Blob
}

// ----- Chofer (v2.23, /api/me/*) -----------------------------------------

export interface DriverUnit {
  unit: string
  kind: string
  unit_type: string
  subtype: string
  title: string           // año, marca y modelo: "2021 Tractor" (vacío si no se sabe)
}

/** Un taller de la cuenta del chofer. */
export interface DriverShop {
  id: number
  name: string
  status: 'active' | 'pending_approval'
  roster_name: string
  /** false = el plan del taller no trae la app (Basic). */
  available: boolean
}

export interface DriverAccount {
  id: number
  name: string
  phone: string           // enmascarado: •••-0142
  phone_verified: boolean
}

export interface DriverMe {
  account: DriverAccount
  shops: DriverShop[]
  /** El taller elegido (header X-Rigsmith-Shop) con sus unidades; null si
   * tiene varios y no eligió, o ninguno. */
  shop: (DriverShop & { company: string; units: DriverUnit[] }) | null
  /** Token renovado (sesión deslizante). */
  token: string | null
}

/** Fila del tablero de PM o DOT para una unidad. */
export interface DueStatus {
  status: string          // on_track | upcoming | overdue | never | no_meter | …
  last_date: string | null
  last_miles: number | null
  current_miles: number | null
  next_due_miles: number | null
  next_due_date: string | null
  to_due: number | null   // PM: millas · DOT: días
}

/** Un problema abierto de la unidad con todos sus reportes: las llantas se
 * juntan por posición y el resto por texto. `ids` son las filas (la más
 * nueva primero), `reports` cuántas son, `opened_at` el primer reporte y
 * `date` el último (fechas YYYY-MM-DD). */
export interface DefectGroup {
  id: number
  ids: number[]
  detail: string
  reports: number
  opened_at: string | null
  date: string
  source: string
}

export interface DriverUnitView extends DriverUnit {
  layout: UnitLayout
  tires: Record<string, TireState>
  pm: DueStatus | null
  dot: DueStatus | null
  pm_interval_miles: number | null
  /** Filas abiertas, sin agrupar: lo que leen los servidores de antes. */
  open_defects: number
  defects: { id: number; detail: string; date: string; source: string }[]
  /** Desde la fase 1 de la fusión DVIR: los problemas abiertos con los
   * re-reportes juntos, como en la web. Un servidor anterior no los manda:
   * entonces se usan `open_defects` y `defects`. */
  open_groups?: number
  defect_groups?: DefectGroup[]
  work_orders: {
    id: number
    title: string
    status: string
    is_pm: boolean
    service_date: string | null
    waiting_parts: boolean
  }[]
}

export interface DriverSession {
  token: string
  account: DriverAccount
  shops: DriverShop[]
  shop_id: number | null
  /** Sin SMS, entrar con la invitación de un taller en un teléfono nuevo
   * deja afuera los demás talleres (se vuelven a sumar con su código). */
  dropped?: string[]
}

/** Entrar con un código: la sesión, o (con SMS) que llegó un código de 6
 * dígitos para verificar el número. */
export type JoinResult = DriverSession | { otp: true; phone: string; shop: string }

export function isSession(r: JoinResult): r is DriverSession {
  return 'token' in r
}

/** El "usuario" de la sesión de un chofer (la app distingue por el rol). */
export function driverUser(account: DriverAccount): SessionUser {
  return { id: account.id, username: '', name: account.name || 'Driver',
    role: 'driver' }
}

// ----- Personal: invitar choferes desde el teléfono (v2.23) -------------

export interface DriverInviteRow {
  id: number
  kind: 'invite' | 'request'
  status: string
  roster_name: string
  name: string
  phone: string
  created_at: string
  expires_at: string | null
  expired: boolean
  phone_verified?: boolean
}

export interface DriverAppOverview {
  join: { code: string; enabled: boolean; link: string; message: string }
  invites: DriverInviteRow[]
  requests: DriverInviteRow[]
  drivers: { id: number; name: string; roster_name: string; phone: string;
    phone_verified: boolean; since: string }[]
  sms: { mode: 'live' | 'test' | 'off'; on: boolean }
  invite_days: number
  pii_masked: boolean
}

export interface InviteOut {
  code: string
  message: string
  link: string
  replaces: boolean
}

// ----- Cliente ------------------------------------------------------------

async function readError(res: Response): Promise<{ msg: string; code: string }> {
  try {
    const data = await res.json()
    const code = typeof data?.code === 'string' ? data.code : ''
    if (typeof data?.detail === 'string') return { msg: data.detail, code }
    if (Array.isArray(data?.detail)) {
      return {
        msg: data.detail.map((d: { msg?: string }) => d.msg).join('; '), code,
      }
    }
  } catch {
    /* respuesta no-JSON */
  }
  return { msg: `Error ${res.status}`, code: '' }
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

export interface ApiOptions {
  /** Cuenta de chofer: el walkaround va por /api/me/*. */
  driver?: boolean
  /** Taller elegido por el chofer (header X-Rigsmith-Shop). */
  shopId?: number | null
  /** Sesión guardada que el server ya no acepta (otro teléfono entró con
   * la cuenta, o venció): session.tsx cierra la sesión. */
  onUnauthorized?: () => void
}

/** `token` puede ser una función: la sesión renueva el token sin rehacer
 * el cliente (las pantallas no vuelven a pedir todo). */
export function createApi(baseUrl: string,
  token?: string | null | (() => string | null | undefined),
  opts: ApiOptions = {}) {
  const base = normalizeBaseUrl(baseUrl)
  const walk = opts.driver ? '/api/me' : '/api'
  const tokenNow = () => (typeof token === 'function' ? token() : token)

  async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    }
    const tok = tokenNow()
    if (tok) headers.Authorization = `Bearer ${tok}`
    if (opts.driver && opts.shopId) headers['X-Rigsmith-Shop'] = String(opts.shopId)
    let res: Response
    try {
      res = await fetch(`${base}${path}`, { ...init, headers })
    } catch {
      throw new ApiError(
        `Can't reach the server at ${base}. Check the address and your connection.`, 0)
    }
    if (!res.ok) {
      if (res.status === 401 && tok) opts.onUnauthorized?.()
      const err = await readError(res)
      throw new ApiError(err.msg, res.status, err.code)
    }
    return res.json() as Promise<T>
  }

  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  return {
    base,
    login: (username: string, password: string) =>
      req<{ token: string; user: SessionUser }>(
        '/api/auth/login', json({ username, password })),
    status: () => req<AuthStatus>('/api/auth/status'),
    fleet: async () =>
      (await req<{ units?: FleetUnit[] }>('/api/fleet')).units ?? [],
    unitTires: (unit: string, hints: UnitHints = {}) => {
      const qs = new URLSearchParams()
      for (const [k, v] of Object.entries(hints)) if (v) qs.set(k, v)
      return req<UnitTires>(
        `/api/units/${encodeURIComponent(unit)}/tires?${qs.toString()}`)
    },
    pm: () => req<PMResult>('/api/pm'),
    // El chofer solo manda la unidad: el server pone su nombre del roster,
    // su empresa y el tipo de unidad (y verifica que sea suya). El personal
    // manda el chofer elegido del roster (`rosterName`, tal como vino, sin
    // tocar los espacios): el server lo exige del roster y guarda quién lo
    // cargó ("Entered by"). Sin él, `driver` es texto libre, como antes.
    startWalkaround: (unit: string, driver: string, company: string,
      hints: UnitHints = {}, rosterName = '') =>
      opts.driver
        ? req<WalkaroundRun>('/api/me/walkarounds', json({ unit }))
        : req<WalkaroundRun>('/api/walkarounds',
          json({ unit, driver, company, ...hints,
            ...(rosterName ? { roster_name: rosterName } : {}) })),
    /** La corrida como la tiene el server: su estado y las fotos de cada
     * paso. Sirve para saber qué pasó con una llamada que quedó sin
     * respuesta. */
    getWalkaround: (runId: number) =>
      req<WalkaroundRun>(`${walk}/walkarounds/${runId}`),
    /** Fase 2b: cancela la corrida abierta; no queda como DVIR. Repetirlo da
     * lo mismo, y una corrida ya enviada da 409. */
    cancelWalkaround: (runId: number) =>
      req<WalkaroundRun>(`${walk}/walkarounds/${runId}/cancel`, json({})),
    /** D8: los choferes del roster del taller, para que el personal elija
     * por quién inspecciona. `drivers` es null con un servidor anterior,
     * que no tiene la ruta: 404 o 405, 422 si la toma /dvirs/{id}, o el
     * index.html de la web (no es JSON). Ahí el chofer se escribe a mano.
     * Sin red, el error sigue de largo. */
    dvirRoster: async (): Promise<{ drivers: RosterDriver[] | null }> => {
      try {
        const out = await req<{ drivers?: unknown }>('/api/dvirs/roster')
        return { drivers: Array.isArray(out?.drivers) ? out.drivers as RosterDriver[] : null }
      } catch (e) {
        if (e instanceof ApiError && ![404, 405, 422].includes(e.status)) throw e
        return { drivers: null }
      }
    },
    uploadStepPhoto: (stepId: number, f: UploadFile) => {
      const fd = new FormData()
      if (Platform.OS === 'web' && f.file) {
        fd.append('files', f.file, f.name)
      } else {
        // React Native: el archivo viaja por URI ({ uri, name, type }).
        fd.append('files', { uri: f.uri, name: f.name, type: f.type } as unknown as Blob)
      }
      return req<unknown>(`${walk}/walksteps/${stepId}/photos`,
        { method: 'POST', body: fd })
    },
    submitWalkaround: (runId: number, results: StepResult[]) =>
      req<WalkaroundRun>(`${walk}/walkarounds/${runId}/submit`,
        json({ results })),

    // ----- DVIR (fase 4 de la fusión) -----------------------------------
    // Con un servidor anterior (missingRoute) dan null: la app esconde My
    // DVIRs y Last DVIR. Sin red y los demás errores siguen de largo.
    /** Chofer: los DVIR que firmó en este taller en los últimos `days` días
     * de la flota, el más nuevo primero. Hasta 200: dos por día en 30 días
     * entran. */
    myDvirs: async (days = 30): Promise<DvirSummary[] | null> => {
      try {
        const out = await req<{ dvirs?: unknown }>(`/api/me/dvirs?days=${days}&limit=200`)
        return Array.isArray(out?.dvirs) ? out.dvirs as DvirSummary[] : null
      } catch (e) {
        if (missingRoute(e)) return null
        throw e
      }
    },
    /** Personal: los últimos DVIR de una unidad (cualquier usuario del
     * taller los puede leer), el más nuevo primero. */
    unitDvirs: async (unit: string, limit = 1): Promise<DvirSummary[] | null> => {
      try {
        // Como unitTires: set y toString (lo que el URLSearchParams de React
        // Native tiene seguro).
        const qs = new URLSearchParams()
        qs.set('unit', unit)
        qs.set('limit', String(limit))
        const out = await req<{ dvirs?: unknown }>(`/api/dvirs?${qs.toString()}`)
        return Array.isArray(out?.dvirs) ? out.dvirs as DvirSummary[] : null
      } catch (e) {
        if (missingRoute(e)) return null
        throw e
      }
    },
    /** Un DVIR de solo lectura. El chofer, solo uno suyo (/api/me/dvirs:
     * 404 "DVIR not found." si no lo es); el personal, cualquiera del
     * taller. */
    dvir: async (id: number): Promise<DvirDetail | null> => {
      try {
        const out = await req<DvirDetail>(`${walk}/dvirs/${id}`)
        return out && Array.isArray(out.steps) ? out : null
      } catch (e) {
        if (missingRoute(e)) return null
        throw e
      }
    },

    // ----- Chofer: entrar (docs/APP-MOVIL.md §3) ------------------------
    /** Si el server tiene SMS (verificar el número, entrar por texto). */
    driverConfig: () =>
      req<{ sms: boolean; invite_days: number }>('/api/driver/config'),
    /** Con el código del taller o de la invitación. Sin SMS da la sesión;
     * con SMS, manda el código de 6 dígitos (después, verifyPhone). */
    joinWithCode: (code: string, phone: string, name = '') =>
      req<JoinResult>('/api/driver/join', json({ code, phone, name })),
    /** Entrar solo con el número (necesita SMS). */
    requestSignIn: (phone: string) =>
      req<{ sent: boolean; phone: string }>('/api/driver/login', json({ phone })),
    verifyPhone: (phone: string, otp: string) =>
      req<DriverSession>('/api/driver/verify', json({ phone, code: otp })),

    // ----- Chofer: con sesión -------------------------------------------
    me: () => req<DriverMe>('/api/me'),
    myUnit: (unit: string) =>
      req<DriverUnitView>(`/api/me/units/${encodeURIComponent(unit)}`),
    addShop: (code: string, name = '') =>
      req<{ shop_id: number; shops: DriverShop[] }>(
        '/api/me/shops', json({ code, name })),
    leaveShop: (orgId: number) =>
      req<{ shops: DriverShop[] }>(`/api/me/shops/${orgId}/leave`, json({})),

    // ----- Personal: invitar choferes (Settings → Driver app en la web) -
    driverApp: () => req<DriverAppOverview>('/api/driver-app'),
    rosterNames: async () =>
      ((await req<{ drivers?: { name: string }[] }>('/api/tms/drivers'))
        .drivers ?? []).map((d) => d.name),
    inviteDriver: (rosterName: string) =>
      req<InviteOut>('/api/driver-app/invites',
        json({ roster_name: rosterName, phone: '' })),
    approveRequest: (id: number, rosterName: string) =>
      req<unknown>(`/api/driver-app/invites/${id}/approve`,
        json({ roster_name: rosterName })),
    declineInvite: (id: number) =>
      req<unknown>(`/api/driver-app/invites/${id}/decline`, json({})),
  }
}

export type Api = ReturnType<typeof createApi>
