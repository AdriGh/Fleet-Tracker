// Limitador de la grilla de sparklines (§3.3): como máximo 4 pedidos de
// `history` en vuelo para toda la pantalla. Cada tarjeta pide un lugar cuando
// lo necesita (se vio en pantalla y no tiene datos frescos); su query se
// habilita cuando se lo dan y lo devuelve cuando deja de necesitarlo (la query
// terminó, con datos o con error) o al desmontarse. Estado a nivel de módulo,
// leído con useSyncExternalStore: nada de setState dentro de un effect.
import { useEffect, useState, useSyncExternalStore } from 'react'

export const MAX_IN_FLIGHT = 4

const granted = new Set<number>()
const waiting: number[] = []
const listeners = new Set<() => void>()
let seq = 0

function emit() {
  for (const l of listeners) l()
}

function pump() {
  while (granted.size < MAX_IN_FLIGHT && waiting.length > 0) {
    granted.add(waiting.shift()!)
  }
}

function request(id: number) {
  if (granted.has(id) || waiting.includes(id)) return
  waiting.push(id)
  pump()
  emit()
}

function release(id: number) {
  const had = granted.delete(id)
  const i = waiting.indexOf(id)
  if (i >= 0) waiting.splice(i, 1)
  if (!had && i < 0) return
  pump()
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * `need`: la tarjeta necesita pedir su historia ahora. Devuelve true cuando
 * tiene un lugar (= `enabled` de su query). Mientras `need` siga en true el
 * lugar queda tomado; al pasar a false (o al desmontar) se devuelve.
 */
export function useFetchSlot(need: boolean): boolean {
  const [id] = useState(() => ++seq)
  const has = useSyncExternalStore(subscribe, () => granted.has(id), () => false)
  useEffect(() => {
    if (!need) return
    request(id)
    return () => release(id)
  }, [id, need])
  return need && has
}
