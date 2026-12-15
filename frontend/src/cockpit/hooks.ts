// Hooks compartidos de la cabina (§2.9).
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
} from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

/** Date.now() que se refresca cada `intervalMs` mientras la pestaña está visible. */
export function useNow(intervalMs = 10_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let id: number | undefined
    const tick = () => setNow(Date.now())
    const start = () => { if (id === undefined) id = window.setInterval(tick, intervalMs) }
    const stop = () => {
      if (id !== undefined) { window.clearInterval(id); id = undefined }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') { tick(); start() } else stop()
    }
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])
  return now
}

export type SortState<K extends string> = { key: K; dir: 'asc' | 'desc' }

/** Misma clave: alterna la dirección; otra clave: usa defaultDir (default 'asc'). */
export function useSort<K extends string>(initial: SortState<K>): {
  sort: SortState<K>
  onSort: (key: K, defaultDir?: 'asc' | 'desc') => void
} {
  const [sort, setSort] = useState<SortState<K>>(initial)
  const onSort = useCallback((key: K, defaultDir: 'asc' | 'desc' = 'asc') => {
    setSort((s) => (s.key === key
      ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: defaultDir }))
  }, [])
  return { sort, onSort }
}

const ROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End'])

/**
 * onKeyDown del <tbody> o de la lista: ↑/↓/Home/End mueven el foco entre los
 * `.ck-rowbtn` renderizados del currentTarget (solo si el foco está en uno).
 */
export function useRowNav(): (e: ReactKeyboardEvent<HTMLElement>) => void {
  return useCallback((e: ReactKeyboardEvent<HTMLElement>) => {
    if (!ROW_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey) return
    const current = (e.target as HTMLElement).closest<HTMLElement>('.ck-rowbtn')
    if (!current || !e.currentTarget.contains(current)) return
    const btns = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.ck-rowbtn'))
      .filter((b) => !(b as HTMLButtonElement).disabled)
    const i = btns.indexOf(current)
    if (i < 0) return
    const next = e.key === 'ArrowUp' ? Math.max(0, i - 1)
      : e.key === 'ArrowDown' ? Math.min(btns.length - 1, i + 1)
        : e.key === 'Home' ? 0 : btns.length - 1
    e.preventDefault()
    btns[next].focus()
  }, [])
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'
}

/**
 * keydown en document. Ignora el evento con ctrl/meta/alt, si ya fue
 * atendido, durante una composición (IME) o si el foco está escribiendo
 * (input, textarea, select o contenteditable).
 */
export function useHotkey(key: string, handler: (e: KeyboardEvent) => void, enabled = true): void {
  const ref = useRef(handler)
  useEffect(() => { ref.current = handler })
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== key || e.defaultPrevented || e.isComposing) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (isTypingTarget(e.target)) return
      ref.current(e)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [key, enabled])
}

// --- useFreshIds -----------------------------------------------------------
// Store a nivel de módulo, por scope: la primera vez que el scope recibe ids
// los marca como vistos (ninguno es "fresh"); los que aparecen después quedan
// "fresh" durante ttlMs. Sobrevive la navegación entre pantallas.
type FreshScope = { seen: Set<number>; fresh: Map<number, number>; snapshot: Set<number> }
const freshScopes = new Map<string, FreshScope>()
const freshListeners = new Set<() => void>()
const EMPTY_IDS: Set<number> = new Set()

function emitFresh() {
  for (const l of freshListeners) l()
}
function subscribeFresh(cb: () => void) {
  freshListeners.add(cb)
  return () => { freshListeners.delete(cb) }
}
function expireFresh(s: FreshScope, now: number): boolean {
  let changed = false
  for (const [id, until] of s.fresh) {
    if (until <= now) { s.fresh.delete(id); changed = true }
  }
  return changed
}
function ingestFresh(scope: string, ids: number[], ttlMs: number, now: number) {
  const s = freshScopes.get(scope)
  if (!s) {
    freshScopes.set(scope, { seen: new Set(ids), fresh: new Map(), snapshot: EMPTY_IDS })
    return
  }
  let changed = expireFresh(s, now)
  for (const id of ids) {
    if (!s.seen.has(id)) { s.seen.add(id); s.fresh.set(id, now + ttlMs); changed = true }
  }
  if (changed) {
    s.snapshot = s.fresh.size ? new Set(s.fresh.keys()) : EMPTY_IDS
    emitFresh()
  }
}
function tickFresh(scope: string, now: number) {
  const s = freshScopes.get(scope)
  if (s && expireFresh(s, now)) {
    s.snapshot = s.fresh.size ? new Set(s.fresh.keys()) : EMPTY_IDS
    emitFresh()
  }
}

export function useFreshIds(scope: string, ids: number[] | undefined, ttlMs = 600_000): Set<number> {
  const fresh = useSyncExternalStore(
    subscribeFresh,
    () => freshScopes.get(scope)?.snapshot ?? EMPTY_IDS,
    () => EMPTY_IDS,
  )
  const sig = ids ? ids.join(',') : null
  useLayoutEffect(() => {
    if (sig === null) return
    ingestFresh(scope, sig ? sig.split(',').map(Number) : [], ttlMs, Date.now())
  }, [scope, sig, ttlMs])
  // Vence el "fresh" a tiempo aunque no lleguen datos nuevos.
  useEffect(() => {
    const s = freshScopes.get(scope)
    if (!s || s.fresh.size === 0) return
    const next = Math.min(...s.fresh.values())
    const id = window.setTimeout(() => tickFresh(scope, Date.now()), Math.max(0, next - Date.now()) + 50)
    return () => window.clearTimeout(id)
  }, [scope, fresh])
  return fresh
}

/** matchMedia + listener `change`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((cb: () => void) => {
    const mql = window.matchMedia(query)
    mql.addEventListener('change', cb)
    return () => mql.removeEventListener('change', cb)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

// --- usePlateReveal (aditivo) ----------------------------------------------
// Reveal de §1.6: los ticks de la placa se encienden escalonados SOLO en la
// primera carga de la sesión (sessionStorage['ck-plate-lit']). La primera
// placa lista abre una ventana de 1,2 s: los medidores que terminan de cargar
// dentro de esa ventana también se encienden; después, nunca más.
const REVEAL_KEY = 'ck-plate-lit'
const REVEAL_WINDOW_MS = 1200
const REVEAL_CLEAR_MS = 2400   // 300 ms + 21 × 40 ms + 600 ms, con margen
let revealUntil = 0            // 0 = sin decidir; −1 = ya encendida en la sesión

function plateRevealOpen(): boolean {
  const now = Date.now()
  if (revealUntil === 0) {
    let lit = true
    try {
      lit = sessionStorage.getItem(REVEAL_KEY) === '1'
      if (!lit) sessionStorage.setItem(REVEAL_KEY, '1')
    } catch { /* sin storage: no se anima */ }
    revealUntil = lit ? -1 : now + REVEAL_WINDOW_MS
  }
  return revealUntil > 0 && now < revealUntil
}

/** true mientras corresponde la clase de Reveal (desde que `ready` pasa a true). */
export function usePlateReveal(ready: boolean): boolean {
  const [seen, setSeen] = useState(ready)
  const [reveal, setReveal] = useState(() => ready && plateRevealOpen())
  if (ready && !seen) {
    setSeen(true)
    setReveal(plateRevealOpen())
  }
  useEffect(() => {
    if (!reveal) return
    const id = window.setTimeout(() => setReveal(false), REVEAL_CLEAR_MS)
    return () => window.clearTimeout(id)
  }, [reveal])
  return reveal
}
