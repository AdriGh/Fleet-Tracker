import {
  lazy, Suspense, type CSSProperties, type ReactElement, useCallback, useEffect,
  useLayoutEffect, useMemo, useRef, useState,
} from 'react'
import { Toaster } from 'sonner'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  authStatus, getHealth, listAlertEvents, listPartsRequests, logout,
  type AuthUser, type OrgBranding, type PlanFeature,
} from './api'
import { PermsContext, type Perms } from './perms'
import { PLAN_FALLBACK, PlanContext, REQUIRED_PLAN, type Plan } from './plan'
import { NavContext, navAlias, type LeaveGuard, type NavApi, type NavIntent } from './cockpit/nav'
import { accentOnFor } from './cockpit/color'
import PlanGate from './components/PlanGate'
import { notifyWarn } from './toast'
import { ConfirmDialog, Icon } from './components/cockpit'
import Sidebar from './components/shell/Sidebar'
import Palette, { type PaletteMode, type PalettePage } from './components/shell/Palette'
import TipLayer from './components/shell/TipLayer'
import { useShellShortcuts } from './components/shell/useShellShortcuts'
import { PaperContext, type PaperApi } from './components/shell/PaperContext'
import OnboardingWizard from './views/OnboardingWizard'
import Logo from './components/Logo'
import Dashboard from './views/Dashboard'
import DvirPage from './views/DvirPage'
import DefectsPage from './views/DefectsPage'
import FleetPage from './views/FleetPage'
import MaintBoardPage from './views/MaintBoardPage'
import UnitProfilePage from './views/UnitProfilePage'
import DriverDrawer from './components/DriverDrawer'
import ReeferPage from './views/ReeferPage'
import { DvirDrawer } from './views/dvir/DvirDrawer'
import WorkOrdersPage from './views/WorkOrdersPage'
import PartsPage from './views/PartsPage'
import PurchasingPage from './views/PurchasingPage'
import ReportsPage from './views/ReportsPage'
import SettingsPage from './views/SettingsPage'
import LoginPage from './views/LoginPage'

// El mapa carga maplibre-gl (~250 kB gz): solo se descarga al abrirlo.
const MapPage = lazy(() => import('./views/MapPage'))

type Theme = 'light' | 'dark'

// `feature`: la sección depende del plan (v2.20). Sin la función, el ítem
// sigue en el menú con el chip del plan que la trae y abre el aviso.
type NavItem = { id: string; label: string; soon?: boolean; feature?: PlanFeature }
type NavSection = { title: string; items: NavItem[] }

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'map', label: 'Live Map', feature: 'live_map' },
      { id: 'reports', label: 'Reports & Analytics' },
    ],
  },
  {
    title: 'Operations',
    // Fase 3 de la fusión DVIR + walkaround: Walkaround (New DVIR) y Driver
    // Workflows (la pestaña Form) viven dentro de DVIR; sus ids siguen
    // funcionando como alias (navAlias en cockpit/nav.ts).
    items: [
      { id: 'dvir', label: 'DVIR' },
      { id: 'defectos', label: 'Defects' },
      { id: 'coldchain', label: 'Cold Chain', feature: 'cold_chain' },
    ],
  },
  {
    title: 'Maintenance & Shop',
    items: [
      { id: 'flota', label: 'Fleet' },
      { id: 'pm', label: 'PM Tracker' },
      { id: 'dot', label: 'DOT Inspections' },
      { id: 'workorders', label: 'Work Orders' },
      { id: 'parts', label: 'Parts' },
      { id: 'purchasing', label: 'Purchasing' },
    ],
  },
]

// Sección de administración (al fondo del sidebar). El Roster vive DENTRO
// de Settings (Driver roster & privacy) — fuera del layout frontal.
const ADMIN_ITEMS: NavItem[] = [
  { id: 'settings', label: 'Settings' },
]

const ICONS: Record<string, ReactElement> = {
  dashboard: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" />
    </svg>
  ),
  map: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
    </svg>
  ),
  reports: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  workorders: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  ),
  parts: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </svg>
  ),
  purchasing: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
      <path d="M2.5 3H4.8l2 11.4a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.2L20.5 7H5.2" />
    </svg>
  ),
  dvir: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4h6a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2V5a1 1 0 0 1 1-1z" />
      <path d="m9 13 2 2 4-4" />
    </svg>
  ),
  defectos: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.3 3.5 1.8 18a1.5 1.5 0 0 0 1.3 2.2h17.8A1.5 1.5 0 0 0 22.2 18L13.7 3.5a1.5 1.5 0 0 0-2.6 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  ),
  flota: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 6h11v9H2zM13 9h4l3 3v3h-7z" />
      <circle cx="6.5" cy="17.5" r="1.8" />
      <circle cx="17.5" cy="17.5" r="1.8" />
    </svg>
  ),
  pm: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8 7.2 20l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.3-.5-.5-2.3z" />
    </svg>
  ),
  dot: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4h6M9 4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2M9 4v2h6V4" />
      <path d="m9.5 13 1.8 1.8 3.2-3.6" />
    </svg>
  ),
  coldchain: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13.5V5a2 2 0 0 1 4 0v8.5a4.5 4.5 0 1 1-4 0z" />
      <path d="M12 9v7" />
      <circle cx="12" cy="17.5" r="1.6" />
    </svg>
  ),
  walkaround: (
    // Camión con lupa-check: el driver caminando la unidad, zona por zona.
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 6.5h10v8h-10zM12.5 9.5h4l3 3v2h-7z" />
      <path d="M5.5 17.5h.01M16.5 17.5h.01" />
      <path d="m6 10 1.6 1.6L10.5 8.6" />
    </svg>
  ),
  workflows: (
    // Clipboard con lista + check: los pasos del pre-trip que arma el manager.
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4h6a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2V5a1 1 0 0 1 1-1z" />
      <path d="M9 11h6M9 15h2.5" />
      <path d="m14 15.3 1.3 1.3 2.4-2.6" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
}

function initialTheme(): Theme {
  const saved = localStorage.getItem('dvir-theme')
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

export default function App() {
  const qc = useQueryClient()
  const [version, setVersion] = useState<string | null>(null)
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [section, setSection] = useState('dashboard')
  // H3: perfil completo de unidad (se superpone a la sección actual).
  const [profileUnit, setProfileUnit] = useState<string | null>(null)
  // Conductor abierto en el drawer (se llega por el buscador de la sidebar).
  const [driverName, setDriverName] = useState<string | null>(null)
  // Drawer móvil (<760px): el sidebar se esconde tras una barra superior con
  // hamburguesa; navegar o tocar el scrim lo cierra.
  const [drawerOpen, setDrawerOpen] = useState(false)
  // Viewport-aware: <=760px es el modo drawer. En ese modo el nav se muestra
  // SIEMPRE completo (el riel de iconos con flyout depende de hover, inútil
  // en touch).
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 760,
  )
  // Buscador del shell (paleta): centrado con el sidebar abierto o en móvil;
  // panel junto a la lupa con el sidebar colapsado (riel).
  const [palette, setPalette] = useState<{ open: boolean; mode: PaletteMode }>(
    { open: false, mode: 'center' },
  )
  // Intent opcional para la pantalla destino (filtro, unidad); la pantalla lo
  // lee al montarse y lo consume (cockpit/nav.ts).
  const [navIntent, setNavIntent] = useState<NavIntent | null>(null)
  // Navegar a una sección SIEMPRE cierra el perfil de unidad abierto
  // (si no, el perfil se superpone y el clic en el sidebar "no hace nada")
  // y cierra el drawer móvil.
  // 'walkaround' y 'workflows' (guías, onboarding, la `section` del backend)
  // llevan a DVIR: New DVIR y la pestaña Form (navAlias).
  // Guard de salida (cockpit/nav.ts): New DVIR a mitad o el editor de Form
  // con cambios. Con guard, navegar o abrir un perfil pregunta primero.
  const leaveGuard = useRef<LeaveGuard | null>(null)
  const [leaving, setLeaving] = useState<{ guard: LeaveGuard; run: () => void } | null>(null)
  const setLeaveGuard = useCallback((g: LeaveGuard | null) => { leaveGuard.current = g }, [])
  const confirmLeave = useCallback((run: () => void) => {
    const g = leaveGuard.current
    if (g) { setLeaving({ guard: g, run }); return }
    run()
    // Sin aviso, lo mismo que tras confirmarlo: si lo que se tocó ya no está
    // (el botón New DVIR de la cabecera, una guía, View defects), el foco va
    // al contenido en vez de quedar en body. Si sigue (el menú, una pestaña)
    // o la pantalla nueva enfoca algo, no cambia nada.
    window.requestAnimationFrame(() => {
      const a = document.activeElement
      if (!a || a === document.body) document.getElementById('main')?.focus({ preventScroll: true })
    })
  }, [])
  useEffect(() => {
    // Cerrar o recargar la pestaña con un guard: el aviso del navegador.
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!leaveGuard.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])
  // goTo navega sin preguntar; navigate pregunta antes si hay guard.
  const goTo = useCallback((id: string, intent?: NavIntent) => {
    const to = navAlias(id, intent)
    setProfileUnit(null); setSection(to.section); setDrawerOpen(false)
    setPalette((p) => (p.open ? { ...p, open: false } : p))
    setNavIntent(to.intent ?? null)
  }, [])
  const navigate = useCallback((id: string, intent?: NavIntent) => confirmLeave(() => goTo(id, intent)),
    [confirmLeave, goTo])
  const openUnit = useCallback((unit: string) => confirmLeave(() => setProfileUnit(unit)), [confirmLeave])
  // Otra pantalla (sección o perfil de unidad) empieza arriba: si no, abría
  // con el scroll de la anterior y su título quedaba fuera de la vista. Las
  // que llevan a una fila (Cold Chain) la buscan después, en un efecto.
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [section, profileUnit])
  // Detalle de un DVIR (cajón ancho): se abre sobre cualquier pantalla
  // (la lista DVIR, el perfil de unidad, Defects, el final de New DVIR).
  const [dvirId, setDvirId] = useState<number | null>(null)
  const nav = useMemo<NavApi>(() => ({
    navigate, openUnit, openDvir: setDvirId, intent: navIntent,
    consumeIntent: () => setNavIntent(null), setLeaveGuard, confirmLeave,
  }), [navigate, openUnit, navIntent, setLeaveGuard, confirmLeave])
  // Sesión real (fase G7): el token vive en localStorage ('ft-token');
  // /api/auth/status decide entre wizard, login o app.
  const [sessionUser, setSessionUser] = useState<AuthUser | null>(null)
  // Sign out en curso: hasta que termina el logout, la pantalla de carga
  // tapa el shell. Así no queda nada de la sesión que se cierra para tocar
  // (otro Sign out, un cajón) ni un aviso de salida que pase a la siguiente.
  const [signingOut, setSigningOut] = useState(false)
  const statusQuery = useQuery({
    queryKey: ['auth-status'],
    queryFn: authStatus,
    staleTime: 5 * 60_000,
    retry: 1,
  })
  const branding: OrgBranding | undefined = statusQuery.data?.branding

  useEffect(() => {
    if (statusQuery.data?.authenticated && statusQuery.data.user) {
      setSessionUser(statusQuery.data.user)
    }
  }, [statusQuery.data])

  // Un 401 de cualquier llamada -> volver al login. Lo que quedó abierto (un
  // aviso de salida, un cajón, el buscador, el menú del teléfono) se cierra:
  // si no, volvía con la sesión siguiente, el botón del aviso de Sign out la
  // cerraba y, con el menú, la entrada quedaba sin scroll.
  useEffect(() => {
    const onUnauthorized = () => {
      setLeaving(null)
      setDvirId(null)
      setDriverName(null)
      setDrawerOpen(false)
      setPalette((p) => (p.open ? { ...p, open: false } : p))
      setSessionUser(null)
      qc.removeQueries()
      statusQuery.refetch()
    }
    window.addEventListener('ft-unauthorized', onUnauthorized)
    return () =>
      window.removeEventListener('ft-unauthorized', onUnauthorized)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Branding aplicado en vivo: título + acento (color-mix deriva tonos).
  useEffect(() => {
    if (!branding) return
    document.title = branding.app_name || 'Rigsmith'
    const root = document.documentElement
    const props = ['--accent', '--brand', '--accent-2', '--accent-strong',
                   '--accent-soft']
    if (branding.accent) {
      const a = branding.accent
      root.style.setProperty('--accent', a)
      root.style.setProperty('--brand', a)
      root.style.setProperty('--accent-2',
        `color-mix(in srgb, ${a} 78%, white)`)
      root.style.setProperty('--accent-strong',
        `color-mix(in srgb, ${a} 78%, black)`)
      root.style.setProperty('--accent-soft',
        `color-mix(in srgb, ${a} 12%, transparent)`)
      const on = accentOnFor(a)
      if (on) root.dataset.accentOn = on; else delete root.dataset.accentOn
    } else {
      props.forEach((p) => root.style.removeProperty(p))
      delete root.dataset.accentOn
    }
  }, [branding])

  const authed = sessionUser !== null
  // H4: scopes del rol (del backend) para ocultar/deshabilitar acciones.
  const scopes = statusQuery.data?.scopes ?? []
  const perms: Perms = useMemo(() => ({
    role: sessionUser?.role ?? '',
    scopes,
    can: (s: string) => sessionUser?.role === 'admin' || scopes.includes(s),
  }), [sessionUser?.role, scopes])
  // v2.20: plan de la org (Basic/Fleet/Premium) para ocultar o avisar. Sin
  // plan en la respuesta no se oculta nada (el backend corta igual).
  const planInfo = statusQuery.data?.plan ?? null
  const plan: Plan = useMemo(() => (planInfo ? {
    id: planInfo.id,
    label: planInfo.label,
    has: (f: PlanFeature) => planInfo.features.includes(f),
  } : PLAN_FALLBACK), [planInfo])
  const locked = (item: NavItem) => !!item.feature && !plan.has(item.feature)
  const [navCollapsed, setNavCollapsed] = useState(
    () => localStorage.getItem('ft-sidebar-collapsed') === '1',
  )
  // Riel solo en escritorio: en móvil el sidebar va abierto dentro del drawer.
  // <html data-sidebar> lo escribe también public/theme-boot.js antes del
  // primer paint, así el sidebar no salta al cargar.
  const collapsed = navCollapsed && !isMobile
  useEffect(() => {
    document.documentElement.dataset.sidebar = collapsed ? 'collapsed' : 'expanded'
  }, [collapsed])
  // Expandir el sidebar (o pasar a móvil) cierra la paleta del riel. Se ajusta
  // durante el render, sin efecto: el riel ya no existe en ese render.
  if (!collapsed && palette.open && palette.mode === 'rail') {
    setPalette({ ...palette, open: false })
  }

  // Paleta: la lupa del sidebar es el ancla del modo riel y adonde vuelve el
  // foco si no había otro elemento enfocado al abrir.
  const searchRef = useRef<HTMLButtonElement | null>(null)
  const palReturn = useRef<HTMLElement | null>(null)
  const openPalette = useCallback(() => {
    const input = document.querySelector<HTMLInputElement>('#fx-pal .fx-pal-input')
    if (input) { input.focus(); return }          // ya abierta: enfoca el campo
    const active = document.activeElement
    palReturn.current = active instanceof HTMLElement && active !== document.body
      ? active : null
    setPalette({ open: true, mode: collapsed ? 'rail' : 'center' })
  }, [collapsed])
  const closePalette = useCallback((restore: boolean) => {
    setPalette((p) => (p.open ? { ...p, open: false } : p))
    if (restore) {
      const back = palReturn.current?.isConnected ? palReturn.current : searchRef.current
      back?.focus()
    }
    palReturn.current = null
  }, [])
  // Al elegir algo, el foco va al contenido (o a la lupa, si se abre el
  // drawer del conductor: al cerrarlo, Radix devuelve el foco ahí).
  const focusMain = useCallback(() => {
    window.requestAnimationFrame(() => {
      document.getElementById('main')?.focus({ preventScroll: true })
    })
  }, [])
  const palPickDriver = useCallback((name: string) => {
    if (isMobile) focusMain(); else searchRef.current?.focus()
    setDriverName(name)
    setDrawerOpen(false)
  }, [isMobile, focusMain])
  const palOpenUnit = useCallback((unit: string) => confirmLeave(() => {
    setProfileUnit(unit)
    setDrawerOpen(false)
    focusMain()
  }), [focusMain, confirmLeave])
  // Con guard, el foco va al contenido solo si se sale: si no, quedaba
  // detrás del diálogo "Leave without submitting?". El anuncio de la OT
  // (onOpened), lo mismo: con Stay no se abrió.
  const palOpenWo = useCallback((id: number, onOpened?: () => void) => confirmLeave(() => {
    goTo('workorders', { kind: 'wo-open', id })
    focusMain()
    onOpened?.()
  }), [goTo, focusMain, confirmLeave])
  const palNavigate = useCallback((id: string) => confirmLeave(() => {
    goTo(id)
    focusMain()
  }), [goTo, focusMain, confirmLeave])
  // Páginas de la paleta: las mismas del nav (sin las "soon"); las bloqueadas
  // por plan dicen qué plan las trae y abren PlanGate, como el nav.
  // DVIR suma dos entradas propias: New DVIR y su pestaña Form (con los
  // nombres viejos como palabras de búsqueda).
  const palettePages = useMemo<PalettePage[]>(() => (
    [...NAV_SECTIONS.flatMap((g) => g.items), ...ADMIN_ITEMS]
      .filter((i) => !i.soon)
      .flatMap((i) => {
        const page: PalettePage = {
          id: i.id,
          label: i.label,
          plan: i.feature && !plan.has(i.feature) ? REQUIRED_PLAN[i.feature] : undefined,
        }
        if (i.id !== 'dvir') return [page]
        const extra: PalettePage[] = [
          { id: 'dvir-compliance', label: 'Compliance', side: 'DVIR', keywords: 'dvir no dvir unsafe safe rate' },
          { id: 'dvir-daily', label: 'Daily reports', side: 'DVIR', keywords: 'dvir recent dvirs eld import excel' },
          { id: 'workflows', label: 'Form', side: 'DVIR', keywords: 'dvir form driver workflows pre-trip' },
        ]
        // New DVIR solo para quien puede hacer uno (dvir.inspect), como el botón.
        if (perms.can('dvir.inspect')) {
          extra.unshift({ id: 'walkaround', label: 'New DVIR', side: 'DVIR', keywords: 'walkaround pre-trip inspection' })
        }
        return [{ ...page, keywords: 'inspections dvirs' }, ...extra]
      })
  ), [plan, perms])

  useShellShortcuts({
    onPalette: openPalette,
    onToggleSidebar: () => setNavCollapsed((c) => !c),
    canToggleSidebar: !isMobile && !palette.open,
    enabled: authed && !signingOut,
  })

  // Papel cuadriculado: una pantalla puede correr la grilla (PaperContext).
  const [gridY, setGridY] = useState<number | null>(null)
  const paper = useMemo<PaperApi>(() => ({ setGridY }), [])

  useEffect(() => {
    localStorage.setItem('ft-sidebar-collapsed', navCollapsed ? '1' : '0')
  }, [navCollapsed])

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth <= 760
      setIsMobile(mobile)
      if (!mobile) setDrawerOpen(false) // al agrandar, cerrar el drawer
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Drawer móvil: Escape lo cierra; se bloquea el scroll del body mientras
  // está abierto para que el gesto quede contenido en el panel.
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.body.classList.add('drawer-lock')
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('drawer-lock')
    }
  }, [drawerOpen])
  // Foco del drawer: al abrir entra a la marca; al cerrar, si quedó adentro,
  // vuelve a la hamburguesa (el drawer cerrado es invisible e inerte).
  const burgerRef = useRef<HTMLButtonElement | null>(null)
  const drawerWasOpen = useRef(false)
  useEffect(() => {
    if (drawerOpen) {
      drawerWasOpen.current = true
      document.querySelector<HTMLElement>('#fx-sidebar .fx-brand')?.focus()
    } else if (drawerWasOpen.current) {
      drawerWasOpen.current = false
      const a = document.activeElement
      if (a instanceof HTMLElement && a.closest('#fx-sidebar')) burgerRef.current?.focus()
    }
  }, [drawerOpen])

  // Alertas de flota (G3): poll ligero y toast SOLO para eventos nuevos
  // (el primer fetch fija la línea base sin avisar).
  const alertsQuery = useQuery({
    queryKey: ['alert-events-unacked'],
    queryFn: () => listAlertEvents(10, true),
    refetchInterval: 60_000,
    enabled: authed,
  })
  // Badge de Purchasing: nº de requests de partes pendientes de ordenar.
  const requestsQuery = useQuery({
    queryKey: ['parts-requests', 'pending'],
    queryFn: () => listPartsRequests('pending'),
    enabled: authed,
    staleTime: 60_000,
  })
  const navBadges: Record<string, number> = {
    purchasing: requestsQuery.data?.stats?.pending ?? 0,
  }
  const lastAlertId = useRef<number | null>(null)
  useEffect(() => {
    const events = alertsQuery.data
    if (!events) return
    const maxId = events.reduce((m, e) => Math.max(m, e.id), 0)
    if (lastAlertId.current === null) {
      lastAlertId.current = maxId
      return
    }
    const fresh = events.filter((e) => e.id > (lastAlertId.current ?? 0))
    fresh.slice(0, 3).forEach((e) => {
      notifyWarn(`${e.rule_label}: ${e.unit}`, e.message)
    })
    if (fresh.length > 3) {
      notifyWarn(`${fresh.length - 3} more fleet alerts`,
        'See the Dashboard for the full list')
    }
    if (maxId > (lastAlertId.current ?? 0)) lastAlertId.current = maxId
  }, [alertsQuery.data])

  useEffect(() => {
    getHealth()
      .then((h) => setVersion(h.version))
      .catch(() => setVersion(null))
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('dvir-theme', theme)
  }, [theme])

  // Splash mínimo mientras se resuelve el estado de auth o sale el logout.
  if (statusQuery.isPending || signingOut) {
    return (
      <div className="auth-splash" aria-busy="true">
        <Logo />
      </div>
    )
  }

  // Primer arranque: aún no existe el admin.
  if (statusQuery.data?.setup_needed) {
    return (
      <OnboardingWizard
        onDone={() => {
          qc.invalidateQueries({ queryKey: ['auth-status'] })
          statusQuery.refetch()
        }}
      />
    )
  }

  if (!authed) {
    return (
      <LoginPage
        appName={branding?.app_name || 'Rigsmith'}
        tagline={branding?.tagline || 'Your fleet, forged right.'}
        onLogin={(user) => { setSessionUser(user); statusQuery.refetch() }}
      />
    )
  }

  return (
    <PermsContext.Provider value={perms}>
    <PlanContext.Provider value={plan}>
    <NavContext.Provider value={nav}>
    <div className={`app ${drawerOpen ? 'drawer-open' : ''}`}>
      <Toaster
        theme={theme}
        position="top-right"
        richColors
        closeButton
        toastOptions={{ style: { fontFamily: 'inherit' } }}
      />

      <a
        className="fx-skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Skip to content
      </a>

      {/* Barra superior móvil (≤ 760 px): hamburguesa + marca. En desktop
          queda oculta por CSS (shell.css). */}
      <header className="fx-topbar">
        <button
          ref={burgerRef}
          type="button"
          className="fx-topbar-burger"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          aria-controls="fx-sidebar"
        >
          <Icon name="menu" size={20} />
        </button>
        <span className="fx-topbar-brand">
          <Logo variant="bare" />
          <strong>{branding?.app_name || 'Rigsmith'}</strong>
        </span>
      </header>

      {/* Scrim: cierra el drawer al tocar fuera. */}
      <div
        className="fx-scrim"
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <Sidebar
        sections={NAV_SECTIONS}
        adminItems={ADMIN_ITEMS}
        icons={ICONS}
        section={section}
        collapsed={collapsed}
        isMobile={isMobile}
        theme={theme}
        onTheme={setTheme}
        onToggleCollapsed={() => setNavCollapsed((c) => !c)}
        onCloseDrawer={() => setDrawerOpen(false)}
        onNavigate={navigate}
        locked={locked}
        badges={navBadges}
        user={sessionUser}
        version={version}
        appName={branding?.app_name || 'Rigsmith'}
        tagline={branding?.tagline || 'Your fleet, forged right.'}
        onSignOut={() => confirmLeave(() => {
          // Con New DVIR a mitad o Form con cambios, pregunta primero.
          // /auth/status va después del logout: si sale antes, todavía lleva
          // la cookie, dice authenticated y la sesión vuelve. Mientras tanto,
          // la pantalla de carga en lugar del shell.
          setSigningOut(true)
          // En el teléfono, Sign out está dentro del menú: se cierra, o seguía
          // abierto (y el body sin scroll) en la entrada y en la sesión siguiente.
          setDrawerOpen(false)
          void logout().finally(() => {
            setSessionUser(null)
            qc.removeQueries()
            statusQuery.refetch()
            setSigningOut(false)
          })
        })}
        paletteOpen={palette.open}
        onOpenPalette={openPalette}
        searchRef={searchRef}
      />

      <PaperContext.Provider value={paper}>
      <div
        className="main-area"
        style={gridY == null ? undefined : ({ '--grid-y': `${gridY}px` } as CSSProperties)}
      >
        <main className="container" id="main" tabIndex={-1}>
          {/* Back y la tarjeta de Fleet pasan por confirmLeave: el botón que
              se tocó ya no está, así que el foco va al contenido. */}
          {profileUnit && (
            <UnitProfilePage unit={profileUnit}
              onClose={() => confirmLeave(() => setProfileUnit(null))} />
          )}
          {!profileUnit && <>
          {section === 'dashboard' && <Dashboard onNavigate={navigate} />}
          {section === 'map' && (plan.has('live_map') ? (
            <Suspense fallback={<div className="loadbar" aria-hidden="true" />}>
              <MapPage theme={theme} />
            </Suspense>
          ) : (
            <PlanGate feature="live_map" title="Live Map"
              sub="Real-time fleet positions from your ELD." />
          ))}
          {section === 'dvir' && <DvirPage />}
          {section === 'defectos' && <DefectsPage />}
          {section === 'flota' && <FleetPage onOpenUnit={openUnit} />}
          {section === 'pm' && <MaintBoardPage kind="pm" />}
          {section === 'dot' && <MaintBoardPage kind="dot" />}
          {section === 'coldchain' && (plan.has('cold_chain') ? <ReeferPage /> : (
            <PlanGate feature="cold_chain" title="Cold Chain"
              sub="Reefer temperatures, alarms and history." />
          ))}
          {section === 'workorders' && <WorkOrdersPage />}
          {section === 'parts' && <PartsPage />}
          {section === 'purchasing' && <PurchasingPage />}
          {section === 'reports' && <ReportsPage />}
          {section === 'settings' && (
            <SettingsPage
              theme={theme}
              onTheme={setTheme}
              isAdmin={sessionUser?.role === 'admin'}
            />
          )}
          </>}
        </main>
      </div>
      </PaperContext.Provider>

      {/* Drawer del conductor: se abre desde el buscador, sobre cualquier
          pantalla (por eso vive acá y no dentro de una vista). */}
      <DriverDrawer name={driverName} onClose={() => setDriverName(null)} />
      <DvirDrawer id={dvirId} onClose={() => setDvirId(null)} />
      <ConfirmDialog
        open={leaving != null}
        title={leaving?.guard.title ?? ''}
        body={leaving ? <p className="dvr-what">{leaving.guard.body}</p> : null}
        confirmLabel={leaving?.guard.confirmLabel ?? 'Leave'}
        cancelLabel={leaving?.guard.cancelLabel ?? 'Stay'}
        tone="danger"
        className="dvx-modal"
        onConfirm={() => {
          // El guard lo quita su dueño al desmontarse (New DVIR, Form): si
          // seguía en pantalla, seguía con el aviso.
          const run = leaving?.run
          setLeaving(null)
          run?.()
          // Si lo que abrió el aviso ya no está (el botón New DVIR de la
          // cabecera), el foco va al contenido, como con Stay.
          window.requestAnimationFrame(() => {
            const a = document.activeElement
            if (!a || a === document.body) document.getElementById('main')?.focus({ preventScroll: true })
          })
        }}
        onCancel={() => {
          setLeaving(null)
          // Desde el buscador, lo que tenía el foco ya no está: al contenido.
          window.requestAnimationFrame(() => {
            const a = document.activeElement
            if (!a || a === document.body) document.getElementById('main')?.focus({ preventScroll: true })
          })
        }}
      />

      {/* Shell: paleta (Ctrl K / ⌘K), tooltip único y región viva. */}
      <Palette
        open={palette.open}
        mode={palette.mode}
        onClose={closePalette}
        onPickDriver={palPickDriver}
        onOpenUnit={palOpenUnit}
        onOpenWo={palOpenWo}
        onNavigate={palNavigate}
        pages={palettePages}
        icons={ICONS}
        triggerRef={searchRef}
      />
      <TipLayer />
      <div id="fx-live" className="sr-only" aria-live="polite" />
    </div>
    </NavContext.Provider>
    </PlanContext.Provider>
    </PermsContext.Provider>
  )
}
