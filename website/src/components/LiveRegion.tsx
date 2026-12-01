// Anuncios para lectores de pantalla (spec §7.3, §10.9): UNA región polite sr-only por
// demo. Junta los mensajes de una ventana de 800 ms en un solo anuncio (nunca por frame),
// descarta duplicados exactos dentro de la ventana y no re-renderiza al componente
// (escribe el texto por ref).
// Uso:
//   const { announce, region } = useAnnouncer()
//   announce(t.woOpened('WO-2041'))       // en eventos discretos, no en rAF
//   return <section>…{region}</section>   // renderizar `region` una sola vez
import { useCallback, useEffect, useMemo, useRef } from 'react'

const WINDOW_MS = 800

export function useAnnouncer(): { announce(msg: string): void; region: JSX.Element } {
  const node = useRef<HTMLDivElement>(null)
  const queue = useRef<string[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const swap = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(() => {
    timer.current = null
    const text = queue.current.join(' ')
    queue.current = []
    const el = node.current
    if (!el || !text) return
    // Vaciar y reescribir: un mensaje igual al anterior se vuelve a anunciar.
    el.textContent = ''
    if (swap.current) clearTimeout(swap.current)
    swap.current = setTimeout(() => {
      swap.current = null
      if (node.current) node.current.textContent = text
    }, 50)
  }, [])

  const announce = useCallback(
    (msg: string) => {
      const m = msg.trim()
      if (!m) return
      if (!queue.current.includes(m)) queue.current.push(m)
      if (!timer.current) timer.current = setTimeout(flush, WINDOW_MS)
    },
    [flush],
  )

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      if (swap.current) clearTimeout(swap.current)
      timer.current = swap.current = null
      queue.current = []
    },
    [],
  )

  const region = useMemo(
    () => <div ref={node} role="status" aria-live="polite" aria-atomic="true" className="sr-only" />,
    [],
  )
  return useMemo(() => ({ announce, region }), [announce, region])
}
