// Plan de la org en el frontend (v2.20): Basic · Fleet · Premium. El backend
// lo manda en /api/auth/status; acá se expone vía contexto para ocultar
// pantallas o mostrar el aviso "disponible en Fleet". El ENFORCEMENT real
// vive en el backend (middleware + core/plans.py) — esto es solo UX.
import { createContext, useContext } from 'react'
import type { PlanFeature, PlanId } from './api'

export interface Plan {
  id: PlanId
  label: string
  has: (feature: PlanFeature) => boolean
}

// Nombre de cada función en los avisos (mismo texto que el backend).
export const FEATURE_LABEL: Record<PlanFeature, string> = {
  cold_chain: 'Cold chain',
  ai_scan: 'AI invoice scanning',
  live_map: 'Live Map',
  driver_notices: 'Driver notices',
  driver_app: 'Driver app',
}

// Plan más barato que trae cada función (hoy, Fleet para todas).
export const REQUIRED_PLAN: Record<PlanFeature, string> = {
  cold_chain: 'Fleet',
  ai_scan: 'Fleet',
  live_map: 'Fleet',
  driver_notices: 'Fleet',
  driver_app: 'Fleet',
}

// Fuera del provider (o si el backend no mandó plan) no se oculta nada: es
// el comportamiento de siempre, y el backend corta igual lo que no va.
export const PLAN_FALLBACK: Plan = {
  id: 'fleet',
  label: 'Fleet',
  has: () => true,
}

export const PlanContext = createContext<Plan>(PLAN_FALLBACK)

export const usePlan = () => useContext(PlanContext)
