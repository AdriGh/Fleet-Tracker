// Preferencias del visitante en localStorage, SIEMPRE en try/catch (modo privado,
// storage bloqueado, Electron, Node). Nada crítico depende de esto.
// Uso:
//   import { readPref, writePref } from '../lib/storage'
//   readPref('rs-effects')          // 'reduced' | 'full' | null
//   writePref('rs-lang', 'es')      // guarda
//   writePref('rs-lang-hint', null) // borra
// Claves en uso: 'rs-lang' | 'rs-lang-hint' | 'rs-effects' | 'rs-reload' (última recarga
// automática por un chunk viejo, en ms; main.tsx).
// sessionStorage (solo esta pestaña), mismas garantías: readSession / writeSession.
// Claves: 'rs-scroll' (posición de scroll por entrada del historial; ScrollManager) |
// 'rs-hero-video' ('paused' mientras el visitante tenga pausado el fondo del hero; HeroBackdrop).
// TS "borrable" (sin enums/namespaces): importable desde node:test con extensión .ts.

export type PrefKey = 'rs-lang' | 'rs-lang-hint' | 'rs-effects' | 'rs-reload'
export type SessionKey = 'rs-scroll' | 'rs-hero-video'

function store(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return typeof window !== 'undefined' && window[kind] ? window[kind] : null
  } catch {
    return null
  }
}

function read(kind: 'localStorage' | 'sessionStorage', key: string): string | null {
  try {
    return store(kind)?.getItem(key) ?? null
  } catch {
    return null
  }
}

function write(kind: 'localStorage' | 'sessionStorage', key: string, value: string | null): void {
  try {
    const s = store(kind)
    if (!s) return
    if (value === null) s.removeItem(key)
    else s.setItem(key, value)
  } catch {
    /* storage lleno, bloqueado o inexistente: se ignora */
  }
}

export function readPref(key: string): string | null {
  return read('localStorage', key)
}

/** null => removeItem */
export function writePref(key: string, value: string | null): void {
  write('localStorage', key, value)
}

export function readSession(key: string): string | null {
  return read('sessionStorage', key)
}

/** null => removeItem */
export function writeSession(key: string, value: string | null): void {
  write('sessionStorage', key, value)
}
