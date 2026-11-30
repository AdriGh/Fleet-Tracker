// Diagrama de unidad (spec §11.3): vista lateral del tractor portada de
// frontend/src/components/TruckDiagram.tsx (truckSide) con los tokens claros de la app
// (--truck-*, CSS vars LOCALES del contenedor: ver truckTokens.ts).
// Cada zona es <g role="button" tabIndex={0}> con aria-label completo. Hover o foco
// muestran una tarjeta y contornean la zona en ink 1.5 px. La tarjeta (WCAG 1.4.13):
// - Dismissible: Esc la cierra sin mover el puntero ni el foco.
// - Hoverable: con el puntero, la tarjeta se ancla a la PARTE que está bajo el puntero
//   (rueda delantera, eje trasero…) y su borde cercano entra 2 unidades en esa parte, sin
//   hueco: se pasa de la parte a la tarjeta sin cruzar otra zona. Las zonas anidadas (maza
//   dentro de la llanta) se cubren además con "rumbo": mientras el puntero se ACERCA a la
//   tarjeta abierta, cruzar otra zona no la reemplaza (cambia al detenerse o al alejarse).
// - Persistent: sigue visible mientras el puntero está sobre la zona o la tarjeta, o
//   mientras la zona tiene el foco; no desaparece sola.
// Con el foco de teclado la tarjeta va a un ancla fija por zona (con 12 px de aire).
// Táctil: el hover es solo de mouse. Con dedo o lápiz la tarjeta abre al terminar el tap,
// junto a la parte tocada, y se cierra tocando fuera del diagrama (o con Esc / al salir el foco).
// Idioma: la raíz lleva el idioma del SITIO (aria-labels, lista espejo y ayuda se traducen,
// §8.1); la tarjeta y la leyenda son UI de producto (inglés con lang="en" en /es mientras
// FLAGS.productUiEs sea false). Así lo traducido nunca queda dentro del lang="en" del frame.
// Labels de zona = ZONE_LABEL del frontend. Lista espejo sr-only.
// Uso:
//   <UnitDiagram label="Unit 402 · defect zones" hint="Select a zone for details."
//     defects={{ brakes: { count: 1, detail: 'Air leak at chamber · DVIR 06:42 · WO-1201 open',
//                          spoken: 'air leak at chamber, DVIR 6:42 a.m., WO-1201 open' } }} />
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { m } from 'motion/react'
import { useCopy, useLang } from '../components/i18n'
import { useReducedEffects } from '../components/effects'
import { DUR, EASE } from '../lib/motion'
import { TRUCK_VARS } from './truckTokens'
import { useProductLang, useProductUi } from './productUi'

export type ZoneId = 'engine' | 'glass' | 'lightsFront' | 'lightsRear' | 'cab' | 'tires' | 'brakes' | 'suspension'

/** detail = UI de producto (inglés hoy); spoken = misma info en el idioma del sitio, para aria. */
export type ZoneDefect = { count: number; detail: string; spoken: string }

// Orden del DOM = orden de pintado = orden de Tab.
const ORDER: ZoneId[] = ['tires', 'suspension', 'brakes', 'engine', 'cab', 'glass', 'lightsFront', 'lightsRear']

// ZONE_LABEL de frontend/src/truckZones.ts (UI de producto) + su versión ES para el flag.
const LABEL_EN: Record<ZoneId, string> = {
  engine: 'Engine',
  glass: 'Windshield / mirrors',
  lightsFront: 'Front lights',
  lightsRear: 'Rear lights',
  cab: 'Cab / doors',
  tires: 'Tires / wheels',
  brakes: 'Brakes',
  suspension: 'Suspension',
}
const LABEL_ES: Record<ZoneId, string> = {
  engine: 'Motor',
  glass: 'Parabrisas / espejos',
  lightsFront: 'Luces delanteras',
  lightsRear: 'Luces traseras',
  cab: 'Cabina / puertas',
  tires: 'Llantas / rines',
  brakes: 'Frenos',
  suspension: 'Suspensión',
}

// Copy del sitio (aria-labels y lista espejo): se traduce siempre.
const SITE_EN = {
  names: LABEL_EN,
  zone: (name: string, d?: ZoneDefect) =>
    d ? `${name}: ${d.count} open defect${d.count > 1 ? 's' : ''}, ${d.spoken}` : `${name}: no open defects`,
}
const SITE_ES: typeof SITE_EN = {
  names: LABEL_ES,
  zone: (name: string, d?: ZoneDefect) =>
    d
      ? `${name}: ${d.count} ${d.count > 1 ? 'defectos abiertos' : 'defecto abierto'}, ${d.spoken}`
      : `${name}: sin defectos abiertos`,
}

// UI de producto (tarjeta y leyenda).
const UI_EN = {
  labels: LABEL_EN,
  open: (n: number) => `${n} open defect${n > 1 ? 's' : ''}`,
  none: 'No open defects',
  legendOk: 'No open defect',
  legendHas: 'Open defect',
}
const UI_ES: typeof UI_EN = {
  labels: LABEL_ES,
  open: (n: number) => `${n} ${n > 1 ? 'defectos abiertos' : 'defecto abierto'}`,
  none: 'Sin defectos abiertos',
  legendOk: 'Sin defecto abierto',
  legendHas: 'Defecto abierto',
}

type Side = 'above' | 'below'
/** [x, y, lado]: coords del dibujo original (380×200). y = borde cercano de la tarjeta. */
type Anchor = readonly [number, number, Side]

// Hover: un ancla POR PARTE (índice = data-p de la forma). El borde de la tarjeta entra
// 2 unidades en la parte visible (sin hueco), contando lo que la tapa: el capó tapa el
// arco superior de la rueda delantera (hasta y 134) y las mazas tapan el centro de los ejes.
const PART_ANCHOR: Record<ZoneId, readonly Anchor[]> = {
  tires: [
    [74, 136, 'above'],
    [256, 128, 'above'],
    [300, 128, 'above'],
  ],
  suspension: [
    [74, 149, 'above'],
    [278, 139, 'above'],
  ],
  brakes: [
    [74, 142, 'above'],
    [256, 142, 'above'],
    [300, 142, 'above'],
  ],
  engine: [[72, 104, 'above']],
  cab: [[176, 64, 'below']],
  glass: [[140, 76, 'below']],
  lightsFront: [
    [34, 115, 'above'],
    [29, 152, 'above'],
  ],
  lightsRear: [[207, 121, 'above']],
}
// Foco de teclado: un ancla por zona, junto a la zona entera, con aire (FOCUS_GAP).
const FOCUS_ANCHOR: Record<ZoneId, Anchor> = {
  tires: [256, 128, 'above'],
  suspension: [278, 147, 'above'],
  brakes: [278, 150, 'above'],
  engine: [72, 104, 'above'],
  cab: [176, 62, 'below'],
  glass: [140, 72, 'below'],
  lightsFront: [30, 128, 'above'],
  lightsRear: [207, 126, 'above'],
}
const FOCUS_GAP = 12

// viewBox recortado al camión (la app usa 0 0 380 200; acá sin aire muerto arriba).
const VB_X = 8
const VB_Y = 34
const VB_W = 328
const VB_H = 164
const CARD_W = 212
/** Margen para cruzar un hueco sin rumbo a la tarjeta (zona → nada → otra zona). */
const HIDE_MS = 140
/** Con rumbo a la tarjeta: cuánto se sostiene desde el último paso que la acercó. */
const DEFER_MS = 320

// Detalles de plano (no son zonas): sin eventos, para que el puntero llegue a la zona.
const DETAIL = { fill: 'none', stroke: 'var(--color-line-heavy)', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const SOLID = { ...DETAIL, fill: 'var(--color-surface)' } as const
// El outline global (rectángulo de la caja) se reemplaza por el contorno ink de la zona.
// Inline: el :focus-visible global no está en una capa y ninguna utilidad lo pisa.
const ZONE_STYLE = { outline: 'none' } as const
// Área de toque invisible para zonas chicas (≥ 24 px a ancho de mock).
const HIT = { fill: 'transparent', stroke: 'none' } as const

type Shown = { id: ZoneId; part: number | 'focus' }
type Pt = { x: number; y: number }

const same = (a: Shown | null, b: Shown | null) => a === b || (!!a && !!b && a.id === b.id && a.part === b.part)

function SideWheel({ cx }: { cx: number }) {
  return (
    <g aria-hidden="true" className="pointer-events-none">
      <circle cx={cx} cy="150" r="11.5" fill="var(--color-surface)" stroke="var(--color-line-heavy)" strokeWidth="1.5" />
      {[0, 60, 120].map((a) => {
        const r = (a * Math.PI) / 180
        return (
          <line
            key={a}
            {...DETAIL}
            x1={cx + Math.cos(r) * 4}
            y1={150 + Math.sin(r) * 4}
            x2={cx + Math.cos(r) * 11}
            y2={150 + Math.sin(r) * 11}
          />
        )
      })}
    </g>
  )
}

export function UnitDiagram({
  defects,
  label,
  hint,
  className = '',
}: {
  defects: Partial<Record<ZoneId, ZoneDefect>>
  /** Nombre accesible del dibujo (copy del sitio, se traduce). */
  label: string
  /** Ayuda corta (copy del sitio: hereda el idioma del sitio de la raíz). */
  hint?: ReactNode
  className?: string
}) {
  const siteLang = useLang()
  const site = useCopy({ en: SITE_EN, es: SITE_ES })
  const ui = useProductUi({ en: UI_EN, es: UI_ES })
  const productLang = useProductLang()
  const reduced = useReducedEffects()

  const [shown, setShown] = useState<Shown | null>(null)
  // Zona con foco de TECLADO (:focus-visible): contorno ink de 2 px (§5.5: el SVG dibuja su
  // propio indicador; el outline global sería un rectángulo alrededor de la caja).
  const [ring, setRing] = useState<ZoneId | null>(null)
  const current = useRef<Shown | null>(null) // espejo de `shown` para handlers y timers
  const hovered = useRef<{ id: ZoneId; part: number } | null>(null)
  const focused = useRef<ZoneId | null>(null)
  const dismissed = useRef<ZoneId | null>(null) // cerrada con Esc hasta un gesto nuevo
  const overCard = useRef(false)
  const lastPt = useRef<Pt | null>(null)
  // Tipo del último pointerdown en una zona: el hover es solo de mouse (dedo y lápiz abren
  // con el tap, ver onClick).
  const lastPointer = useRef<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const display = useCallback((next: Shown | null) => {
    if (same(current.current, next)) return
    current.current = next
    setShown(next)
  }, [])

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])

  /** Resuelve qué mostrar: lo que está bajo el puntero; si no, la zona con foco; si no, nada. */
  const commit = useCallback(() => {
    clearTimer()
    if (overCard.current) return
    const h = hovered.current
    if (h) {
      display(dismissed.current === h.id ? null : { id: h.id, part: h.part })
      return
    }
    const f = focused.current
    if (f && dismissed.current !== f) {
      const cur = current.current
      // La tarjeta ya abierta para esa zona se queda donde está (tap o clic: no salta).
      display(cur && cur.id === f ? cur : { id: f, part: 'focus' })
      return
    }
    display(null)
  }, [clearTimer, display])

  const later = useCallback(
    (ms: number) => {
      clearTimer()
      timer.current = setTimeout(commit, ms)
    },
    [clearTimer, commit],
  )

  /** ¿El puntero se acercó a la tarjeta abierta desde el último movimiento? */
  const heading = useCallback((x: number, y: number) => {
    const el = card.current
    const p = lastPt.current
    if (!el || !p) return false
    const r = el.getBoundingClientRect()
    const dist = (px: number, py: number) =>
      Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom))
    return dist(x, y) < dist(p.x, p.y) - 0.5
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  // Si la tarjeta se desmonta o cambia con el puntero encima (Esc, otra parte), no llega
  // ningún pointerleave: limpiar la marca para que el próximo "salir" la cierre.
  useEffect(() => {
    overCard.current = false
  }, [shown])

  // Esc cierra la tarjeta aunque el foco no esté en el diagrama (solo hover).
  useEffect(() => {
    if (!shown) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      dismissed.current = current.current?.id ?? null
      clearTimer()
      display(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shown, clearTimer, display])

  // Tocar o hacer clic fuera de las zonas y de la tarjeta la cierra como Esc (en iOS el foco
  // no se va solo al tocar algo que no es enfocable).
  useEffect(() => {
    if (!shown) return
    const onDown = (e: globalThis.PointerEvent) => {
      const t = e.target
      const inside = root.current && t instanceof Element && root.current.contains(t)
      if (inside && t.closest('g[role="button"], [data-zone-card]')) return
      dismissed.current = current.current?.id ?? null
      hovered.current = null
      clearTimer()
      display(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [shown, clearTimer, display])

  const partOf = (id: ZoneId, target: EventTarget) => {
    const raw = target instanceof Element ? Number(target.getAttribute('data-p')) : 0
    return Number.isInteger(raw) && raw >= 0 && raw < PART_ANCHOR[id].length ? raw : 0
  }

  // Props de una zona: relleno/borde heredados por sus formas (atributos de presentación SVG).
  const zone = (id: ZoneId, children: ReactNode) => {
    const d = defects[id]
    const on = shown?.id === id || ring === id
    return (
      <g
        key={id}
        role="button"
        tabIndex={0}
        aria-label={site.zone(site.names[id], d)}
        fill={d ? 'var(--truck-has)' : 'var(--truck-ok)'}
        stroke={on ? 'var(--color-ink)' : d ? 'var(--truck-has-stroke)' : 'var(--truck-ok-stroke)'}
        strokeWidth={ring === id ? 2 : on ? 1.5 : 1.25}
        className="cursor-pointer [&>*]:[vector-effect:non-scaling-stroke]"
        style={ZONE_STYLE}
        // pointerover burbujea desde cada forma: también avisa al pasar de una parte a otra.
        // Solo mouse: con dedo o lápiz la tarjeta aparecería debajo del dedo a mitad del tap,
        // se llevaría el clic y la zona nunca tomaría el foco.
        onPointerOver={(e: PointerEvent<SVGGElement>) => {
          if (e.pointerType !== 'mouse') return
          const part = partOf(id, e.target)
          hovered.current = { id, part }
          if (dismissed.current && dismissed.current !== id) dismissed.current = null
          const cur = current.current
          if (cur && !same(cur, { id, part }) && heading(e.clientX, e.clientY)) {
            later(DEFER_MS) // va hacia la tarjeta abierta: no cambiarla bajo el puntero
            return
          }
          clearTimer()
          if (dismissed.current !== id) display({ id, part })
        }}
        onPointerDown={(e: PointerEvent<SVGGElement>) => {
          lastPointer.current = e.pointerType
        }}
        onPointerLeave={(e: PointerEvent<SVGGElement>) => {
          if (e.pointerType !== 'mouse') return
          if (hovered.current?.id === id) hovered.current = null
          if (dismissed.current === id) dismissed.current = null // la próxima entrada la abre
          if (overCard.current) return
          later(heading(e.clientX, e.clientY) ? DEFER_MS : HIDE_MS)
        }}
        onFocus={(e) => {
          focused.current = id
          // Volver a la ventana (relatedTarget null, misma zona) no reabre la tarjeta que se
          // cerró con Esc; cualquier foco nuevo, clic o Enter sí.
          const back = e.relatedTarget === null && dismissed.current === id
          if (!back) dismissed.current = null
          setRing(e.currentTarget.matches(':focus-visible') ? id : null)
          if (back || current.current?.id === id) return // clic o tap sobre la zona ya abierta
          clearTimer()
          display({ id, part: 'focus' })
        }}
        onBlur={() => {
          if (focused.current === id) focused.current = null
          setRing(null)
          later(HIDE_MS)
        }}
        onClick={(e) => {
          dismissed.current = null
          clearTimer()
          const cur = current.current
          // Con mouse la tarjeta ya está junto a la parte bajo el puntero: no salta. Con dedo
          // o lápiz no hubo hover: abre junto a la parte tocada, ya terminado el tap.
          const keep = cur && cur.id === id && lastPointer.current === 'mouse'
          display(keep ? cur : { id, part: partOf(id, e.target) })
        }}
        onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          dismissed.current = null
          clearTimer()
          display({ id, part: 'focus' })
        }}
      >
        {children}
      </g>
    )
  }

  // data-p = índice de la parte en PART_ANCHOR (las áreas HIT llevan el de su parte).
  const shapes: Record<ZoneId, ReactNode> = {
    tires: (
      <>
        <circle data-p="0" cx="74" cy="150" r="24" />
        <circle data-p="1" cx="256" cy="150" r="24" />
        <circle data-p="2" cx="300" cy="150" r="24" />
      </>
    ),
    // Puerto: se pinta sobre las llantas (en la app queda oculta detrás) para que se vea.
    suspension: (
      <>
        <rect data-p="1" x="246" y="147" width="60" height="7" rx="3" />
        <rect data-p="0" x="58" y="147" width="32" height="6" rx="3" />
        <rect data-p="1" {...HIT} x="264" y="137" width="28" height="26" />
      </>
    ),
    brakes: (
      <>
        {[74, 256, 300].map((cx, i) => (
          <circle key={cx} data-p={i} cx={cx} cy="150" r="6" />
        ))}
        {[74, 256, 300].map((cx, i) => (
          <circle key={`h${cx}`} data-p={i} {...HIT} cx={cx} cy="150" r="12.5" />
        ))}
      </>
    ),
    engine: <path data-p="0" d="M24 134 L24 120 C24 113 27 109 35 107 L106 96 L122 92 L122 134 Z" />,
    cab: (
      <path
        data-p="0"
        d="M122 150 L122 70 C122 63 126 58 134 57 L150 55 L150 47 C150 44 153 43 158 43 L196 42 C205 42 210 46 210 56 L210 150 Z"
      />
    ),
    glass: (
      <>
        <path data-p="0" d="M126 90 L126 72 C126 67 129 64 134 63 L152 62 L152 90 Z" />
        <path data-p="0" d="M122 90 L122 76 L126 72 L126 90 Z" />
        <rect data-p="0" x="112" y="70" width="5" height="22" rx="2" />
        <rect data-p="0" {...HIT} x="104" y="66" width="24" height="30" />
      </>
    ),
    lightsFront: (
      <>
        <path data-p="0" d="M26 121 L41 119 L42 131 L27 133 Z" />
        <path data-p="1" d="M14 150 L14 160 C14 165 17 168 22 168 L44 168 L44 150 Z" />
        <rect data-p="0" {...HIT} x="20" y="113" width="28" height="26" />
      </>
    ),
    lightsRear: (
      <>
        <rect data-p="0" x="204" y="126" width="6" height="15" rx="1.5" />
        <rect data-p="0" {...HIT} x="194" y="119" width="26" height="29" />
      </>
    ),
  }

  const a = shown?.id ?? null
  const d = a ? defects[a] : undefined
  const [ax, ay, place] = shown
    ? shown.part === 'focus'
      ? FOCUS_ANCHOR[shown.id]
      : (PART_ANCHOR[shown.id][shown.part] ?? FOCUS_ANCHOR[shown.id])
    : FOCUS_ANCHOR.tires
  const gap = shown?.part === 'focus' ? FOCUS_GAP : 0
  const xPct = ((ax - VB_X) / VB_W) * 100
  const yPct = ((ay - VB_Y) / VB_H) * 100

  return (
    <div ref={root} lang={siteLang} className={className} style={TRUCK_VARS}>
      <div
        className="relative"
        onPointerMove={(e) => {
          // Con rumbo a la tarjeta, sostener la decisión pendiente; si no, dejar que venza.
          if (timer.current && heading(e.clientX, e.clientY)) later(DEFER_MS)
          lastPt.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerLeave={() => {
          lastPt.current = null
        }}
      >
        <svg viewBox={`${VB_X} ${VB_Y} ${VB_W} ${VB_H}`} className="block h-auto w-full overflow-visible" role="group" aria-label={label}>
          <line x1="118" y1="150" x2="322" y2="150" stroke="var(--color-line-strong)" strokeWidth="5" strokeLinecap="round" aria-hidden="true" />
          {zone('tires', shapes.tires)}
          {zone('suspension', shapes.suspension)}
          <SideWheel cx={74} />
          <SideWheel cx={256} />
          <SideWheel cx={300} />
          {ORDER.slice(2).map((id) => zone(id, shapes[id]))}
          <g aria-hidden="true" className="pointer-events-none">
            <rect {...SOLID} x="130" y="124" width="54" height="30" rx="15" />
            <rect {...SOLID} x="212" y="66" width="5" height="84" rx="2" />
            <path {...DETAIL} d="M48 134 Q74 104 100 134" />
            <path {...DETAIL} d="M230 150 Q278 118 326 150" />
            <line {...DETAIL} x1="158" y1="62" x2="158" y2="148" />
            <line {...DETAIL} x1="142" y1="104" x2="150" y2="104" />
            <line {...DETAIL} x1="28" y1="112" x2="40" y2="111" />
            <line {...DETAIL} x1="28" y1="116" x2="40" y2="115" />
            <line {...DETAIL} x1="324" y1="150" x2="324" y2="170" />
            <rect {...SOLID} x="318" y="156" width="12" height="16" rx="1" />
          </g>
          {/* Badges con la cantidad de defectos (como la app). */}
          <g aria-hidden="true" className="pointer-events-none">
            {defects.brakes && (
              <g>
                <circle cx="300" cy="184" r="10" fill="var(--color-gauge-danger)" />
                <text
                  x="300"
                  y="187.6"
                  textAnchor="middle"
                  fill="var(--color-surface)"
                  className="font-sans text-[11px] font-bold"
                >
                  {defects.brakes.count}
                </text>
              </g>
            )}
          </g>
        </svg>

        {shown && a && (
          <m.div
            key={`${shown.id}-${shown.part}`}
            ref={card}
            aria-hidden="true"
            lang={productLang}
            data-zone-card={a}
            initial={reduced ? false : { opacity: 0, y: place === 'above' ? 4 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : { duration: DUR.strike, ease: EASE.strike }}
            onPointerEnter={() => {
              overCard.current = true
              clearTimer()
            }}
            onPointerLeave={() => {
              overCard.current = false
              later(HIDE_MS)
            }}
            // Puntero grueso (dedo): la tarjeta no se lleva los taps, así tocar una zona que
            // quedó debajo la abre en vez de solo cerrar la anterior. Con mouse sí es "hoverable".
            className="absolute z-10 rounded-[10px] border border-line-strong bg-surface px-3 py-2.5 text-left shadow-paper pointer-coarse:pointer-events-none"
            style={{
              width: CARD_W,
              left: `clamp(0px, calc(${xPct}% - ${CARD_W / 2}px), calc(100% - ${CARD_W}px))`,
              ...(place === 'above'
                ? { bottom: `calc(${100 - yPct}% + ${gap}px)` }
                : { top: `calc(${yPct}% + ${gap}px)` }),
            }}
          >
            <p className="font-mono text-label uppercase text-faint">{ui.labels[a]}</p>
            <p className={`mt-1 text-ui font-semibold ${d ? 'text-danger-ink' : 'text-ok-ink'}`}>
              {d ? ui.open(d.count) : ui.none}
            </p>
            {d && <p className="mt-0.5 text-[12px] leading-snug text-muted">{d.detail}</p>}
          </m.div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <ul lang={productLang} className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted" aria-hidden="true">
          <li className="flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-[3px] border-[1.5px]"
              style={{ background: 'var(--truck-ok)', borderColor: 'var(--truck-ok-stroke)' }}
            />
            {ui.legendOk}
          </li>
          <li className="flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-[3px] border-[1.5px]"
              style={{ background: 'var(--truck-has)', borderColor: 'var(--truck-has-stroke)' }}
            />
            {ui.legendHas}
          </li>
        </ul>
        {hint != null && <p className="text-[11.5px] text-faint">{hint}</p>}
      </div>

      {/* Lista espejo (lectores de pantalla en modo lectura), en el idioma del sitio. */}
      <ul className="sr-only">
        {ORDER.map((id) => (
          <li key={id}>{site.zone(site.names[id], defects[id])}</li>
        ))}
      </ul>
    </div>
  )
}

export default UnitDiagram
