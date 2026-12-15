// Sidebar del rediseño fusión (§3.2-3.4 del spec): marca sin recuadro,
// buscador (abre la paleta), nav por grupos y pie con usuario + 2×2
// (claro · oscuro / salir · colapsar).
//
// Colapsado (riel de 80 px): solo la R, la lupa como cuadro con borde, ítems
// de ícono con tooltip (TipLayer) y el pie apilado. En el drawer móvil va
// siempre abierto y la cuarta celda del 2×2 es "Close menu".
//
// App sigue siendo el dueño del estado y de NAV_SECTIONS / ADMIN_ITEMS /
// ICONS: llegan por props, sin moverse de App.tsx.
import { useEffect, useRef, useState, type ReactElement, type Ref } from 'react'
import type { AuthUser, PlanFeature } from '../../api'
import { REQUIRED_PLAN } from '../../plan'
import { Icon } from '../cockpit'
import Logo from '../Logo'
import { PlanBadge } from '../PlanGate'
import { PALETTE_KBD, PALETTE_KEYS } from './useShellShortcuts'

export type ShellNavItem = { id: string; label: string; soon?: boolean; feature?: PlanFeature }
export type ShellNavSection = { title: string; items: ShellNavItem[] }
type Theme = 'light' | 'dark'

export type SidebarProps = {
  sections: ShellNavSection[]
  adminItems: ShellNavItem[]
  icons: Record<string, ReactElement>
  /** Sección activa (aria-current="page"). */
  section: string
  /** Riel de 80 px. Siempre false en móvil. */
  collapsed: boolean
  isMobile: boolean
  theme: Theme
  onTheme: (t: Theme) => void
  onToggleCollapsed: () => void
  onCloseDrawer: () => void
  onNavigate: (id: string) => void
  locked: (item: ShellNavItem) => boolean
  badges: Record<string, number>
  user: AuthUser | null
  version: string | null
  appName: string
  tagline: string
  onSignOut: () => void
  paletteOpen: boolean
  onOpenPalette: () => void
  searchRef?: Ref<HTMLButtonElement>
}

export const SIDEBAR_ID = 'fx-sidebar'

function initialsOf(user: AuthUser): string {
  const src = (user.name || user.username || '').trim()
  return src.split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase() || 'U'
}

/** Desvanecido inferior del nav cuando desborda (is-scroll) y no llegó al final (at-end). */
function useOverflowFade() {
  const ref = useRef<HTMLElement | null>(null)
  const [state, setState] = useState({ scroll: false, end: true })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const scroll = el.scrollHeight > el.clientHeight + 1
      const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
      setState((s) => (s.scroll === scroll && s.end === end ? s : { scroll, end }))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      ro?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])
  const cls = `${state.scroll ? ' is-scroll' : ''}${state.end ? ' at-end' : ''}`
  // Tupla: el ref y la clase se leen por separado (react-hooks/refs).
  return [ref, cls] as const
}

export default function Sidebar(props: SidebarProps) {
  const {
    sections, adminItems, icons, section, collapsed, isMobile, theme, onTheme,
    onToggleCollapsed, onCloseDrawer, onNavigate, locked, badges, user, version,
    appName, tagline, onSignOut, paletteOpen, onOpenPalette, searchRef,
  } = props
  const [fadeRef, fadeCls] = useOverflowFade()

  const groups: ShellNavSection[] = [...sections, { title: 'Admin', items: adminItems }]

  function renderItem(item: ShellNavItem) {
    const active = section === item.id
    const isLocked = !!item.feature && locked(item)
    const badge = badges[item.id] || 0
    const tip = item.feature && isLocked
      ? `${item.label} · ${REQUIRED_PLAN[item.feature]} plan`
      : item.label
    return (
      <li key={item.id}>
        <button
          type="button"
          className="fx-nav-item"
          aria-current={active ? 'page' : undefined}
          disabled={item.soon}
          onClick={() => { if (!item.soon) onNavigate(item.id) }}
          data-tip={tip}
          data-tip-badge={badge ? String(badge) : undefined}
        >
          <span className="fx-nav-ico" aria-hidden="true">{icons[item.id]}</span>
          <span className="fx-nav-text">{item.label}</span>
          {badge ? (
            <span className="fx-nav-badge">
              <span aria-hidden="true">{badge}</span>
              <span className="sr-only">, {badge} pending</span>
            </span>
          ) : null}
          {item.soon && <span className="fx-nav-soon">Soon</span>}
          {item.feature && isLocked && (
            <PlanBadge feature={item.feature} className="fx-plan-badge" />
          )}
        </button>
      </li>
    )
  }

  const health = version ? 'Connected' : 'Offline'
  const role = (user?.role || '').toUpperCase()

  return (
    <aside className="fx-sb" id={SIDEBAR_ID} aria-label="Sidebar">
      <div className="fx-sb-in">
        <div className="fx-sb-brand">
          <button
            type="button"
            className="fx-brand"
            onClick={() => onNavigate('dashboard')}
            aria-label={`${appName}, go to Dashboard`}
            data-tip={appName}
          >
            <Logo variant="bare" />
            <span className="fx-brand-text" aria-hidden="true">
              <strong>{appName}</strong>
              <span>{tagline}</span>
            </span>
          </button>
        </div>

        <button
          ref={searchRef}
          type="button"
          className="fx-sb-search"
          aria-haspopup="dialog"
          aria-controls="fx-pal"
          aria-expanded={paletteOpen}
          aria-keyshortcuts={PALETTE_KEYS}
          aria-label="Find a driver"
          data-tip="Find a driver"
          data-tip-kbd={PALETTE_KBD}
          onClick={onOpenPalette}
        >
          <Icon name="search" size={18} />
          <span className="fx-sb-search-text">Find a driver…</span>
          <kbd className="fx-kbd" aria-hidden="true">{PALETTE_KBD}</kbd>
        </button>

        <nav ref={fadeRef} className={`fx-sb-nav${fadeCls}`} aria-label="Main">
          <div className="fx-nav-groups">
            {groups.map((g, gi) => {
              const items = collapsed ? g.items.filter((i) => !i.soon) : g.items
              if (!items.length) return null
              const lid = `fx-nav-g-${gi}`
              return (
                <div className="fx-nav-group" key={g.title}>
                  <h2 className="fx-nav-label" id={lid}>{g.title}</h2>
                  <ul className="fx-nav-list" aria-labelledby={lid}>
                    {items.map(renderItem)}
                  </ul>
                </div>
              )
            })}
          </div>
        </nav>

        <div className="fx-sb-foot">
          {user && (
            <div className="fx-user" data-tip={`${user.name || user.username} · ${health}${version ? ` · v${version}` : ''}`}>
              <span className="fx-avatar" aria-hidden="true">
                {initialsOf(user)}
                <span className={`fx-avatar-status${version ? '' : ' is-off'}`} />
              </span>
              <span className="fx-user-text">
                <strong className="fx-user-name" title={`@${user.username}`}>{user.name || user.username}</strong>
                <span className="fx-user-meta">
                  <span>{role}</span>
                  {version && <><span aria-hidden="true">·</span><span>v{version}</span></>}
                </span>
                <span className="fx-health" role="status">
                  <span className={`fx-health-dot${version ? '' : ' is-off'}`} aria-hidden="true" />
                  <span>{health}</span>
                </span>
              </span>
            </div>
          )}
          <div className="fx-tools" role="group" aria-label="Theme, account and sidebar">
            <div className="fx-theme-pair" role="group" aria-label="Theme">
              <button
                type="button"
                className="fx-tool fx-tool--tl"
                aria-pressed={theme === 'light'}
                aria-label="Light theme"
                data-tip="Light theme"
                onClick={() => onTheme('light')}
              >
                <Icon name="sun" size={18} />
              </button>
              <button
                type="button"
                className="fx-tool fx-tool--tr"
                aria-pressed={theme === 'dark'}
                aria-label="Dark theme"
                data-tip="Dark theme"
                onClick={() => onTheme('dark')}
              >
                <Icon name="moon" size={18} />
              </button>
            </div>
            <button
              type="button"
              className="fx-tool fx-tool--bl"
              aria-label="Sign out"
              data-tip="Sign out"
              onClick={onSignOut}
            >
              <Icon name="signout" size={18} />
            </button>
            {isMobile ? (
              <button
                type="button"
                className="fx-tool fx-tool--br"
                aria-label="Close menu"
                data-tip="Close menu"
                onClick={onCloseDrawer}
              >
                <Icon name="x" size={18} />
              </button>
            ) : (
              <button
                type="button"
                className="fx-tool fx-tool--br fx-tool-collapse"
                aria-controls={SIDEBAR_ID}
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                data-tip={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                data-tip-kbd="["
                onClick={onToggleCollapsed}
              >
                <Icon name="chevronsLeft" size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}
