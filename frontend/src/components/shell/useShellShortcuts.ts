// Atajos del shell (§3.7 del spec).
//
//   Ctrl K / ⌘K  abre la paleta, o enfoca su campo si ya está abierta.
//                Funciona aunque se esté escribiendo; no con otra modal abierta.
//   [            colapsa o expande el sidebar (nunca en móvil, ni escribiendo,
//                ni con la paleta o un diálogo abiertos).
//   Esc          cierra la paleta (lo maneja la paleta).
//   /            enfoca el SearchField de la pantalla (lo maneja SearchField).
import { useEffect, useRef } from 'react'
import { useHotkey } from '../../cockpit/hooks'

type UADataNavigator = Navigator & { userAgentData?: { platform?: string } }

function detectMac(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as UADataNavigator
  const platform = nav.userAgentData?.platform || navigator.platform || ''
  return /mac|iphone|ipad|ipod/i.test(platform)
}

/** Mac: ⌘K. El resto: Ctrl K. */
export const IS_MAC = detectMac()
/** Texto del kbd y del tooltip de la lupa. */
export const PALETTE_KBD = IS_MAC ? '⌘K' : 'Ctrl K'
/** Valor de aria-keyshortcuts del disparador. */
export const PALETTE_KEYS = IS_MAC ? 'Meta+K' : 'Control+K'

/** ¿Hay un diálogo abierto que no sea la paleta? (Modal, ConfirmDialog, drawers de vaul/Radix.) */
export function otherDialogOpen(): boolean {
  const open = document.querySelectorAll(
    '[aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]',
  )
  return Array.from(open).some((el) => !el.closest('#fx-pal'))
}

type Options = {
  /** Abre la paleta, o enfoca su campo si ya está abierta. */
  onPalette: () => void
  /** Colapsa o expande el sidebar. */
  onToggleSidebar: () => void
  /** false en móvil o con la paleta abierta. */
  canToggleSidebar: boolean
  /** false mientras no hay sesión (login, onboarding). */
  enabled: boolean
}

export function useShellShortcuts({ onPalette, onToggleSidebar, canToggleSidebar, enabled }: Options): void {
  const paletteRef = useRef(onPalette)
  useEffect(() => { paletteRef.current = onPalette })

  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat) return
      if (e.key !== 'k' && e.key !== 'K') return
      const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (!mod || e.altKey || e.shiftKey) return
      if (otherDialogOpen()) return
      e.preventDefault()
      paletteRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled])

  // `[`: useHotkey ya descarta modificadores y campos de texto.
  useHotkey('[', (e) => {
    if (otherDialogOpen()) return
    e.preventDefault()
    onToggleSidebar()
  }, enabled && canToggleSidebar)
}
