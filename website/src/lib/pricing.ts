// ÚNICA fuente de precio del sitio (antes en pages/Pricing.tsx). Nadie duplica
// estas constantes: PriceBand, Pricing, Compare y el copy leen de acá.
// Uso:
//   import { PER_ASSET, FLEET_MIN, fleetPrice, marketPrice, savings, MIN_ASSETS_FOR_PER_ASSET } from '../lib/pricing'
//   fleetPrice(10)  // 49   (mínimo)      marketPrice(10)  // 50    savings(10)  // 1
//   fleetPrice(16)  // 49                 fleetPrice(17)   // 51
//   fleetPrice(100) // 300                marketPrice(100) // 500   savings(100) // 200
//   n < MIN_ASSETS_FOR_PER_ASSET  => "Under 17 units the $49 minimum applies."
//   n >= ENTERPRISE_FROM          => "300+ units? Volume pricing…"
// Sin imports y TS "borrable": importable desde node:test con extensión .ts.

export const PER_ASSET = 3,
  FLEET_MIN = 49,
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

/** max(FLEET_MIN, assets * PER_ASSET) */
export function fleetPrice(assets: number): number {
  return Math.max(FLEET_MIN, units(assets) * PER_ASSET)
}

/** assets * MARKET_PER_ASSET */
export function marketPrice(assets: number): number {
  return units(assets) * MARKET_PER_ASSET
}

/** max(0, market - fleet) */
export function savings(assets: number): number {
  return Math.max(0, marketPrice(assets) - fleetPrice(assets))
}
