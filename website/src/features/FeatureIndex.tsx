// Índice de Features (spec §11.1.2).
// - Desktop ≥1024: columna de 220 px, sticky top-24, grupos "Core / Núcleo" y
//   "Supporting / Soporte"; activo = ink + barra izquierda 2 px brand + aria-current="true"
//   (la barra es la zona de selección del presupuesto de rojo, §4.4.6 / §5.5). Mismo peso
//   activo o no: el ancho del label nunca cambia (no re-parte el ES a mitad de scroll).
// - Mobile: barra de chips .rs-scroll-x, sticky top-16, bg-bg/90 + blur (scroll interno:
//   nunca scroll horizontal de página); el chip activo y el chip con foco se traen a la vista.
// - Scrollspy con IntersectionObserver (banda horizontal al ~35 % del viewport), re-evaluado
//   también en scroll (un salto instantáneo puede no cambiar ninguna entrada del IO).
// Los links son <Link to="#id"> reales: ScrollManager scrollea (respeta efectos reducidos y
// el scroll-margin) y el foco pasa al título de la sección (sin mover el scroll).
import { useCallback, useEffect, useRef, useState, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'
import { useReducedEffects } from '../components/effects'

export type IndexItem = { id: string; label: string }
export type IndexGroup = { title: string; items: IndexItem[] }

/** Sección activa: la primera (en orden del documento) que cruza la banda de lectura. */
export function useScrollSpy(ids: readonly string[]): { active: string | null; pin: (id: string) => void } {
  const [active, setActive] = useState<string | null>(null)
  const lockUntil = useRef(0)

  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null)
    if (!els.length || typeof IntersectionObserver === 'undefined') return
    const inBand = new Set<string>()
    const pick = () => {
      if (performance.now() < lockUntil.current) return
      const first = ids.find((id) => inBand.has(id))
      if (first) setActive(first)
      else if (els[0].getBoundingClientRect().top > window.innerHeight * 0.4) setActive(null)
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) inBand.add(e.target.id)
          else inBand.delete(e.target.id)
        }
        pick()
      },
      { rootMargin: '-35% 0px -60% 0px' },
    )
    els.forEach((el) => io.observe(el))
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (performance.now() < lockUntil.current) return
        // Un salto instantáneo (efectos reducidos, link del nav, del fondo a y = 0) puede no
        // cambiar ninguna entrada del IO: re-evaluar con la banda vigente; si ninguna sección
        // está en la banda y la primera queda debajo, no hay item vigente.
        pick()
        // Al fondo de la página la última sección quizás no llega a la banda: activarla igual.
        const doc = document.documentElement
        if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
          const last = els[els.length - 1]
          if (last.getBoundingClientRect().top < window.innerHeight) setActive(last.id)
        }
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      io.disconnect()
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [ids])

  // Click en el índice: marcar ya y no dejar que el scroll suave lo haga parpadear.
  const pin = useCallback((id: string) => {
    lockUntil.current = performance.now() + 1100
    setActive(id)
  }, [])

  return { active, pin }
}

/** Activar un item: marca, navega al hash (ScrollManager scrollea) y enfoca el título. */
function useGo(pin: (id: string) => void) {
  return useCallback(
    (id: string) => {
      pin(id)
      // El título de cada sección es `${id}-title` (tabIndex −1). preventScroll: el scroll
      // lo hace ScrollManager (suave salvo efectos reducidos).
      requestAnimationFrame(() => document.getElementById(`${id}-title`)?.focus({ preventScroll: true }))
    },
    [pin],
  )
}

export function FeatureIndex({
  label,
  groups,
  active,
  pin,
}: {
  label: string
  groups: IndexGroup[]
  active: string | null
  pin: (id: string) => void
}) {
  const go = useGo(pin)
  return (
    <nav aria-label={label} data-sticky-bar="" className="sticky top-24 pb-10">
      {groups.map((g, gi) => (
        <div key={g.title} className={gi ? 'mt-8' : ''}>
          <p id={`fx-index-${gi}`} className="font-mono text-eyebrow uppercase text-faint">
            {g.title}
          </p>
          <ul aria-labelledby={`fx-index-${gi}`} className="mt-3 border-l border-line-strong">
            {g.items.map((it) => {
              const on = active === it.id
              return (
                <li key={it.id}>
                  <Link
                    to={`#${it.id}`}
                    aria-current={on ? 'true' : undefined}
                    onClick={() => go(it.id)}
                    className={`relative -ml-px block border-l-2 py-[7px] pl-4 pr-2 text-small leading-snug transition-colors duration-150 ${
                      on ? 'border-brand text-ink' : 'border-transparent text-muted hover:border-line-heavy hover:text-ink'
                    }`}
                  >
                    {it.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function FeatureChips({
  label,
  items,
  active,
  pin,
  className = '',
}: {
  label: string
  items: IndexItem[]
  active: string | null
  pin: (id: string) => void
  className?: string
}) {
  const go = useGo(pin)
  const reduced = useReducedEffects()
  const scroller = useRef<HTMLUListElement>(null)

  // Traer un chip ENTERO a la vista DENTRO del scroller (nunca scrollea la página), fuera de
  // las máscaras de los bordes (12 px izq. / 24 px der.). Se scrollea a la posición de snap del
  // propio chip (su borde izquierdo), así el snap por proximidad no lo devuelve a medias.
  const bring = useCallback(
    (li: HTMLElement | null) => {
      const sc = scroller.current
      if (!sc || !li) return
      const left = li.offsetLeft - 16
      const right = li.offsetLeft + li.offsetWidth + 24
      if (left < sc.scrollLeft || right > sc.scrollLeft + sc.clientWidth) {
        sc.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' })
      }
    },
    [reduced],
  )

  // El chip activo (scrollspy)…
  useEffect(() => {
    if (active) bring(scroller.current?.querySelector<HTMLElement>(`[data-chip="${active}"]`) ?? null)
  }, [active, bring])

  // …y el chip que recibe el foco con teclado (Tab / Shift+Tab): WCAG 2.4.7 / 2.4.11.
  const onFocus = (e: FocusEvent<HTMLUListElement>) => bring((e.target as HTMLElement).closest<HTMLElement>('[data-chip]'))

  return (
    // data-sticky-bar (QA AX-02): el foco en un chip no scrollea la página, y el contenido que
    // sigue (hermano siguiente en Features.tsx) reserva 140 px arriba al recibir foco (styles.css).
    <div data-sticky-bar="" className={`sticky top-16 z-30 border-b border-line-strong bg-bg/90 backdrop-blur-[14px] ${className}`}>
      <nav aria-label={label} className="mx-auto w-full max-w-[1200px]">
        <ul
          ref={scroller}
          onFocus={onFocus}
          className="rs-scroll-x relative flex gap-2 scroll-pl-4 px-4 py-2.5 sm:scroll-pl-6 sm:px-6"
        >
          {items.map((it) => {
            const on = active === it.id
            return (
              <li key={it.id} data-chip={it.id} className="flex-none snap-start">
                <Link
                  to={`#${it.id}`}
                  aria-current={on ? 'true' : undefined}
                  onClick={() => go(it.id)}
                  className={`inline-flex min-h-10 items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
                    on ? 'border-ink bg-surface text-ink shadow-plate' : 'border-line-strong bg-surface/70 text-muted hover:text-ink'
                  }`}
                >
                  {it.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
