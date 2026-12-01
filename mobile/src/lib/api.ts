// Cliente de la API de Rigsmith para la app móvil.
//
// Habla con el MISMO backend que la web (FastAPI). La web usa una cookie
// HttpOnly; el teléfono usa `Authorization: Bearer <token>`, que el backend
// ya acepta (auth.user_from_request: cookie primero, Bearer como fallback).
// El token lo guarda session.tsx en el llavero del teléfono.
//
// v2.23: dos tipos de cuenta. El personal del taller usa la API de siempre
// (flota, PM, walkarounds); el CHOFER invitado por su taller solo puede usar
// /api/me/* (sus unidades y sus walkarounds) — el backend le corta el resto.
import { Platform } from 'react-native'

import type { TireRating, TireState, UnitLayout } from './geometry'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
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
}

export interface WalkaroundRun {
  id: number
  unit: string
  driver: string
  status: string
  defects_created: number
  layout: UnitLayout
  steps: WalkStep[]
  odometer_logged?: boolean
}

export interface TireResult {
  pos: string
  rating: TireRating
  tread: number | null
  note: string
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
  title: string           // "2021 Freightliner Cascadia" (vacío si no se sabe)
}

export interface DriverProfile {
  user: { id: number; name: string; roster_name: string; phone: string }
  shop: string
  status: 'active' | 'pending_approval'
  company: string
  units: DriverUnit[]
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

export interface DriverUnitView extends DriverUnit {
  layout: UnitLayout
  tires: Record<string, TireState>
  pm: DueStatus | null
  dot: DueStatus | null
  pm_interval_miles: number | null
  open_defects: number
  defects: { id: number; detail: string; date: string; source: string }[]
  work_orders: {
    id: number
    title: string
    status: string
    is_pm: boolean
    service_date: string | null
    waiting_parts: boolean
  }[]
}

export interface JoinRequest {
  phone: string
  code?: string           // código del taller (pide `name`)
  t?: string              // token del link del SMS
  name?: string
}

export interface DriverSession {
  token: string
  user: SessionUser
  status: 'active' | 'pending_approval'
  shop: string
}

// ----- Cliente ------------------------------------------------------------

async function readError(res: Response): Promise<string> {
  try {
    const data = await res.json()
    if (typeof data?.detail === 'string') return data.detail
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d: { msg?: string }) => d.msg).join('; ')
    }
  } catch {
    /* respuesta no-JSON */
  }
  return `Error ${res.status}`
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

export interface ApiOptions {
  /** Cuenta de chofer: el walkaround va por /api/me/*. */
  driver?: boolean
  /** Sesión guardada que el server ya no acepta (p. ej. el taller
   * desconectó al chofer): session.tsx cierra la sesión. */
  onUnauthorized?: () => void
}

export function createApi(baseUrl: string, token?: string | null,
  opts: ApiOptions = {}) {
  const base = normalizeBaseUrl(baseUrl)
  const walk = opts.driver ? '/api/me' : '/api'

  async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    }
    if (token) headers.Authorization = `Bearer ${token}`
    let res: Response
    try {
      res = await fetch(`${base}${path}`, { ...init, headers })
    } catch {
      throw new ApiError(
        `Can't reach the server at ${base}. Check the address and your connection.`, 0)
    }
    if (!res.ok) {
      if (res.status === 401 && token) opts.onUnauthorized?.()
      throw new ApiError(await readError(res), res.status)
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
    // su empresa y el tipo de unidad (y verifica que sea suya).
    startWalkaround: (unit: string, driver: string, company: string,
      hints: UnitHints = {}) =>
      opts.driver
        ? req<WalkaroundRun>('/api/me/walkarounds', json({ unit }))
        : req<WalkaroundRun>('/api/walkarounds',
          json({ unit, driver, company, ...hints })),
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
    // Choferes (docs/APP-MOVIL.md §3, A + B): pedir el código SMS (con el
    // link de la invitación, con el código del taller o solo el número) y
    // canjearlo por la sesión.
    requestCode: (body: JoinRequest) =>
      req<{ sent: boolean; phone: string; shop: string | null }>(
        '/api/driver/join', json(body)),
    verifyPhone: (phone: string, otp: string) =>
      req<DriverSession>('/api/driver/verify', json({ phone, code: otp })),
    me: () => req<DriverProfile>('/api/me'),
    myUnit: (unit: string) =>
      req<DriverUnitView>(`/api/me/units/${encodeURIComponent(unit)}`),
  }
}

export type Api = ReturnType<typeof createApi>
