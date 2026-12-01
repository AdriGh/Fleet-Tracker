// Tipos del diagrama por unidad (v2.21): layout de ejes + llantas.
// Módulo SOLO de tipos, sin DOM: lo comparten la web (api.ts los re-exporta)
// y la app móvil (mobile/ importa unitGeometry.ts, que depende de esto). El
// catálogo real vive en el backend (core/unit_layouts.py).

export type TireRating = 'good' | 'fair' | 'bad'
export type UnitBody =
  'tractor' | 'box_truck' | 'van' | 'reefer' | 'flatbed' | 'chassis'

export interface UnitAxle {
  n: number
  kind: 'steer' | 'drive' | 'trailer'
  dual: boolean
  positions: string[]       // izquierda → derecha: LO, LI, RI, RO
}

export interface UnitLayout {
  id: string
  label: string
  kind: 'truck' | 'trailer'
  body: UnitBody
  axles: UnitAxle[]
  walk: string[]            // orden de recorrido del driver
  override?: boolean        // true = el taller lo fijó a mano
}

export interface TireState {
  rating: TireRating
  tread: number | null      // 32avos de pulgada
  note?: string
  at?: string               // ISO de la última inspección
  walkaround_id?: number
}
