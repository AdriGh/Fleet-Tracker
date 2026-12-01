// Colores de la app móvil: los mismos tokens del tema oscuro de la web
// (frontend/src/index.css, :root[data-theme='dark']) para que taller y
// choferes vean la misma marca y el mismo verde / ámbar / rojo de estado.
// v0 es solo oscura (app.json fija userInterfaceStyle: dark).

export const colors = {
  bg: '#0a0a0b',
  surface: '#161618',
  surface2: '#100f11',
  surface3: '#1e1e21',
  text: '#f4f4f5',
  muted: '#a1a1aa',
  border: '#27272b',
  borderStrong: '#38383e',
  accent: '#ff4438',
  accentSoft: 'rgba(255, 68, 56, 0.15)',
  good: '#34d399',
  fair: '#fbbf24',
  bad: '#f87171',
  info: '#38bdf8',
  chassis: '#3a4453',
  has: '#b23a30',
  hasStroke: '#fb7185',
  danger: '#fb7185',
} as const

export const radius = { sm: 10, md: 14, lg: 18 } as const

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const
