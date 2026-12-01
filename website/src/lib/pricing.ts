// ÚNICA fuente de precio del sitio (antes en pages/Pricing.tsx). Nadie duplica
// estas constantes: PriceBand, Pricing, Compare y el copy leen de acá.
// Tres planes (dueño, 2026-12-01): Basic (el taller, sin cadena de frío ni IA), Fleet (el que
// se vende: el Home, el hero y la calculadora del Home hablan solo de Fleet) y Premium (todo,
// con migración, onboarding y soporte prioritario; reemplaza a la tarjeta Enterprise).
// Uso:
//   import { PER_ASSET, FLEET_MIN, fleetPrice, marketPrice, savings, MIN_ASSETS_FOR_PER_ASSET } from '../lib/pricing'
//   fleetPrice(10)  // 49   (mínimo)      marketPrice(10)  // 50    savings(10)  // 1
//   fleetPrice(16)  // 49                 fleetPrice(17)   // 51
//   fleetPrice(100) // 300                marketPrice(100) // 500   savings(100) // 200
//   planPrice('basic', 100) // 200        planPrice('premium', 100) // 500
//   minAssetsFor('basic') // 15           minAssetsFor('premium')   // 20
//   n < MIN_ASSETS_FOR_PER_ASSET  => "Under 17 units the $49 minimum applies."
//   n >= ENTERPRISE_FROM          => "300+ units? Volume pricing…"
// Sin imports y TS "borrable": importable desde node:test con extensión .ts.

export type PlanId = 'basic' | 'fleet' | 'premium'

/** Precio por unidad al mes y mínimo mensual de cada plan, en USD. */
export const PLANS = {
  basic: { perAsset: 2, min: 29 },
  fleet: { perAsset: 3, min: 49 },
  premium: { perAsset: 5, min: 99 },
} as const satisfies Record<PlanId, { perAsset: number; min: number }>

/** Orden en pantalla: de menos a más (Fleet al medio, destacado). */
export const PLAN_ORDER = ['basic', 'fleet', 'premium'] as const satisfies readonly PlanId[]

export const PER_ASSET = PLANS.fleet.perAsset,
  FLEET_MIN = PLANS.fleet.min,
  ENTERPRISE_FROM = 300,
  MARKET_PER_ASSET = 5,
  TRIAL_DAYS = 30

/** Herramientas por unidad comparables: $4–$6 por activo al mes (punto medio $5). */
export const MARKET_RANGE = [4, 6] as const
export const MARKET_AS_OF = { en: 'Jul 2026', es: 'jul 2026' } as const

/** ceil(FLEET_MIN / PER_ASSET) = ceil(49 / 3): desde acá rige el precio por unidad. */
export const MIN_ASSETS_FOR_PER_ASSET = 17

function units(assets: number): number {
  return Number.isFinite(assets) ? Math.max(0, assets) : 0
}

/** max(mínimo del plan, assets * precio por unidad del plan) */
export function planPrice(plan: PlanId, assets: number): number {
  const p = PLANS[plan]
  return Math.max(p.min, units(assets) * p.perAsset)
}

/** Unidades desde las que rige el precio por unidad: ceil(mínimo / precio por unidad). */
export function minAssetsFor(plan: PlanId): number {
  const p = PLANS[plan]
  return Math.ceil(p.min / p.perAsset)
}

/** max(FLEET_MIN, assets * PER_ASSET) */
export function fleetPrice(assets: number): number {
  return planPrice('fleet', assets)
}

/** assets * MARKET_PER_ASSET */
export function marketPrice(assets: number): number {
  return units(assets) * MARKET_PER_ASSET
}

/** max(0, market - precio del plan) */
export function planSavings(plan: PlanId, assets: number): number {
  return Math.max(0, marketPrice(assets) - planPrice(plan, assets))
}

/** max(0, market - fleet) */
export function savings(assets: number): number {
  return planSavings('fleet', assets)
}
