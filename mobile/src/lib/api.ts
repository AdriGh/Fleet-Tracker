// Cliente de la API de Rigsmith para la app móvil.
//
// Habla con el MISMO backend que la web (FastAPI). La web usa una cookie
// HttpOnly; el teléfono usa `Authorization: Bearer <token>`, que el backend
// ya acepta (auth.user_from_request: cookie primero, Bearer como fallback).
// El token lo guarda session.tsx en el llavero del teléfono.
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

export function createApi(baseUrl: string, token?: string | null) {
  const base = normalizeBaseUrl(baseUrl)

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
    if (!res.ok) throw new ApiError(await readError(res), res.status)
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
    startWalkaround: (unit: string, driver: string, company: string,
      hints: UnitHints = {}) =>
      req<WalkaroundRun>('/api/walkarounds',
        json({ unit, driver, company, ...hints })),
    uploadStepPhoto: (stepId: number, f: UploadFile) => {
      const fd = new FormData()
      if (Platform.OS === 'web' && f.file) {
        fd.append('files', f.file, f.name)
      } else {
        // React Native: el archivo viaja por URI ({ uri, name, type }).
        fd.append('files', { uri: f.uri, name: f.name, type: f.type } as unknown as Blob)
      }
      return req<unknown>(`/api/walksteps/${stepId}/photos`,
        { method: 'POST', body: fd })
    },
    submitWalkaround: (runId: number, results: StepResult[]) =>
      req<WalkaroundRun>(`/api/walkarounds/${runId}/submit`,
        json({ results })),
    // Invitaciones de choferes (docs/APP-MOVIL.md §3): el backend todavía
    // no existe. La pantalla Join los llama y explica si el server no los
    // tiene (404).
    joinShop: (code: string, phone: string, name: string) =>
      req<{ sent: boolean }>('/api/driver/join', json({ code, phone, name })),
    verifyPhone: (phone: string, otp: string) =>
      req<{ token: string; user: SessionUser }>(
        '/api/driver/verify', json({ phone, code: otp })),
  }
}

export type Api = ReturnType<typeof createApi>
