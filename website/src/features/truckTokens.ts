// Tokens claros del diagrama del camión de la app (frontend/src/index.css :root,
// "Diagrama del camión"). Spec §11.3 / §9.4: se declaran como CSS vars LOCALES en el
// estilo inline del contenedor de UnitDiagram (no existen en @theme del sitio).
// Son los únicos colores literales del paquete y viven acá, en .ts, a propósito: la regla
// §4.4.7 (sin hex en TSX) se cumple y el diagrama se ve igual que en la app.
import type { CSSProperties } from 'react'

export const TRUCK_VARS = {
  '--truck-ok': '#c4cedb',
  '--truck-ok-stroke': '#8fa0b3',
  '--truck-has': '#e6594c',
  '--truck-has-stroke': '#b1241a',
  '--truck-chassis': '#b8c2d0',
} as CSSProperties
