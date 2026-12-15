import type { ReactNode } from 'react'

export type IconName =
  | 'dashboard' | 'map' | 'reports' | 'dvir' | 'walkaround' | 'defects' | 'coldchain'
  | 'workflows' | 'fleet' | 'pm' | 'dot' | 'workorders' | 'parts' | 'purchasing' | 'settings'
  | 'arrowUp' | 'arrowDown' | 'equal' | 'arrowRight' | 'clock' | 'snow' | 'scan' | 'pencil'
  | 'stOpen' | 'stAssigned' | 'stProgress' | 'stParts' | 'stDone' | 'search' | 'sun' | 'moon'
  | 'signout' | 'chevronsLeft' | 'plus' | 'refresh' | 'book' | 'x' | 'lock'
  | 'driver' | 'menu'

// Trazos de 24×24 de la maqueta (los de navegación son los mismos de ICONS en App.tsx).
const PATHS: Record<IconName, ReactNode> = {
  dashboard: <>
    <rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" />
    <rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" />
  </>,
  map: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />,
  reports: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  dvir: <>
    <path d="M9 4h6a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2V5a1 1 0 0 1 1-1z" />
    <path d="m9 13 2 2 4-4" />
  </>,
  walkaround: <>
    <path d="M2.5 6.5h10v8h-10zM12.5 9.5h4l3 3v2h-7z" /><path d="M5.5 17.5h.01M16.5 17.5h.01" />
    <path d="m6 10 1.6 1.6L10.5 8.6" />
  </>,
  defects: <>
    <path d="M10.3 3.5 1.8 18a1.5 1.5 0 0 0 1.3 2.2h17.8A1.5 1.5 0 0 0 22.2 18L13.7 3.5a1.5 1.5 0 0 0-2.6 0z" />
    <path d="M12 9v4M12 17h.01" />
  </>,
  coldchain: <>
    <path d="M10 13.5V5a2 2 0 0 1 4 0v8.5a4.5 4.5 0 1 1-4 0z" /><path d="M12 9v7" />
    <circle cx="12" cy="17.5" r="1.6" />
  </>,
  workflows: <>
    <path d="M9 4h6a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2V5a1 1 0 0 1 1-1z" />
    <path d="M9 11h6M9 15h2.5" /><path d="m14 15.3 1.3 1.3 2.4-2.6" />
  </>,
  fleet: <>
    <path d="M2 6h11v9H2zM13 9h4l3 3v3h-7z" /><circle cx="6.5" cy="17.5" r="1.8" />
    <circle cx="17.5" cy="17.5" r="1.8" />
  </>,
  pm: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8 7.2 20l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.3-.5-.5-2.3z" />,
  dot: <>
    <path d="M9 4h6M9 4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2M9 4v2h6V4" />
    <path d="m9.5 13 1.8 1.8 3.2-3.6" />
  </>,
  workorders: <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" />
  </>,
  parts: <><path d="M21 8 12 3 3 8v8l9 5 9-5V8z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
  purchasing: <>
    <circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" />
    <path d="M2.5 3H4.8l2 11.4a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.2L20.5 7H5.2" />
  </>,
  settings: <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </>,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  equal: <path d="M6 9.5h12M6 14.5h12" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  snow: <>
    <path d="M12 2.5v19M3.8 7.25l16.4 9.5M20.2 7.25 3.8 16.75" />
    <path d="m9.2 4.4 2.8 2.2 2.8-2.2M9.2 19.6l2.8-2.2 2.8 2.2M4.2 10.6l3.4-1.2-.6-3.5M19.8 13.4l-3.4 1.2.6 3.5M4.2 13.4l3.4 1.2-.6 3.5M19.8 10.6l-3.4-1.2.6-3.5" />
  </>,
  scan: <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" />,
  pencil: <><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z" /><path d="m14.5 7.5 3 3" /></>,
  stOpen: <circle cx="12" cy="12" r="7.5" />,
  stAssigned: <>
    <circle cx="12" cy="9" r="3.2" /><path d="M5.8 19.5c.7-3.3 3.2-5.2 6.2-5.2s5.5 1.9 6.2 5.2" />
  </>,
  stProgress: <>
    <circle cx="12" cy="12" r="7.5" />
    <path d="M12 4.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" stroke="none" />
  </>,
  stParts: <><circle cx="12" cy="12" r="7.5" /><path d="M10 9v6M14 9v6" /></>,
  stDone: <><circle cx="12" cy="12" r="7.5" /><path d="m8.6 12.3 2.4 2.4 4.4-4.8" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  sun: <>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2v3M12 19v3M5 12H2M22 12h-3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M19.4 4.6l-2.1 2.1M6.7 17.3l-2.1 2.1" />
  </>,
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  signout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></>,
  chevronsLeft: <path d="m11 17-5-5 5-5M18 17l-5-5 5-5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <>
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 20v-4h-4" />
  </>,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M19 19v2H6" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  lock: <>
    <rect x="4" y="10" width="16" height="10" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5" />
  </>,
  // Shell (A3): conductor en la paleta y hamburguesa de la topbar móvil.
  driver: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c.8-3.9 3.8-6 7.5-6s6.7 2.1 7.5 6" /></>,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
}

type IconProps = { name: IconName; size?: 16 | 18 | 20; className?: string }

/** Ícono de línea (trazo 1,8, currentColor). Siempre decorativo: el texto va al lado. */
export function Icon({ name, size = 20, className }: IconProps) {
  return (
    <svg
      className={'fx-ico' + (className ? ' ' + className : '')}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
