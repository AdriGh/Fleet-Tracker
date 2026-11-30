// Producto (spec §9.4): "One dashboard. The whole shop loop."
// UN solo tablist ARIA de 8 tabs (roving tabindex; ←→ Home End; la selección sigue al
// foco) en dos grupos visuales: núcleo (5 tabs sobre track surface-2: activo = placa
// blanca + label ink + tick inferior brand) y "Also in the box:" + 3 tabs chicos mono.
// Mobile: la fila entera es un .rs-scroll-x con snap (nunca scroll de página).
// Frame de navegador claro a ancho completo con alto reservado (sin CLS al cambiar de tab),
// caption por tab y link a Features. Labels de tab = navegación del sitio (se traducen);
// el contenido del frame es UI de producto (inglés, lang="en" en /es) + una nota en /es.
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { m } from 'motion/react'
import { ArrowRight } from '@phosphor-icons/react'
import Reveal from '../components/Reveal'
import { SectionHead } from '../components/SectionHead'
import { LangLink, useCopy, useLang } from '../components/i18n'
import { useReducedEffects } from '../components/effects'
import { DUR, EASE } from '../lib/motion'
import { link, section, shell } from '../ui'
// "One dashboard. / The whole shop loop.": una oración por línea en todos los anchos.
import { Sentences } from '../features/Sentences'
import {
  BrowserFrame,
  ColdChainMock,
  DvirMock,
  LiveMapMock,
  NoticesMock,
  PartsMock,
  PmMock,
  UnitProfileMock,
  WorkOrdersMock,
} from './mocks'

type TabId = 'wo' | 'parts' | 'pm' | 'units' | 'cold' | 'dvir' | 'map' | 'notices'

const TABS: Array<{ id: TabId; path: string; core: boolean; Mock: () => JSX.Element }> = [
  { id: 'wo', path: 'work-orders', core: true, Mock: WorkOrdersMock },
  { id: 'parts', path: 'parts', core: true, Mock: PartsMock },
  { id: 'pm', path: 'pm', core: true, Mock: PmMock },
  { id: 'units', path: 'units/402', core: true, Mock: UnitProfileMock },
  { id: 'cold', path: 'cold-chain', core: true, Mock: ColdChainMock },
  { id: 'dvir', path: 'dvir', core: false, Mock: DvirMock },
  { id: 'map', path: 'map', core: false, Mock: LiveMapMock },
  { id: 'notices', path: 'notices', core: false, Mock: NoticesMock },
]

const EN = {
  eyebrow: 'The product',
  title: 'One dashboard. The whole shop loop.',
  tablist: 'Product areas',
  also: 'Also in the box:',
  all: 'See all features',
  uiNote: '',
  tabs: {
    wo: {
      label: 'Work orders',
      caption: 'Multi-unit orders with parts, labor and a printable invoice that matches the shop’s.',
    },
    parts: {
      label: 'Parts & PO',
      caption: 'On-hand counts, reorder points and purchase orders in the same loop as the work.',
    },
    pm: {
      label: 'PM / DOT',
      caption: 'Preventive maintenance on real synced mileage, with alerts before a service is due.',
    },
    units: {
      label: 'Unit profile',
      caption: 'Defects by zone, PM, DVIRs and work orders for every unit, in one honest record.',
    },
    cold: {
      label: 'Cold chain',
      caption: 'Setpoint against return air for every reefer, from the OEM telematics it already has.',
    },
    dvir: {
      label: 'DVIR',
      caption: 'Inspections land from the ELD; one click turns a defect into a work order.',
    },
    map: {
      label: 'Live map',
      caption: 'Every unit on one map: location, duty status and fuel.',
    },
    notices: {
      label: 'Driver notices',
      caption: 'A heads-up to the driver when the shop needs the truck. Simulate is the default.',
    },
  },
}
const ES: typeof EN = {
  eyebrow: 'El producto',
  title: 'Un tablero. Todo el ciclo del taller.',
  tablist: 'Áreas del producto',
  also: 'También incluido:',
  all: 'Ver todas las funciones',
  uiNote: 'La interfaz de la app hoy está en inglés; la versión en español viene en camino.',
  tabs: {
    wo: {
      label: 'Órdenes de trabajo',
      caption: 'Órdenes multi-unidad con partes, mano de obra y una factura imprimible igual a la del taller.',
    },
    parts: {
      label: 'Partes y OC',
      caption: 'Existencias, puntos de reorden y órdenes de compra en el mismo ciclo que el trabajo.',
    },
    pm: {
      label: 'PM / DOT',
      caption: 'Mantenimiento preventivo con el millaje real sincronizado y alertas antes de que venza.',
    },
    units: {
      label: 'Perfil de unidad',
      caption: 'Defectos por zona, PM, DVIR y órdenes de cada unidad, en un solo registro honesto.',
    },
    cold: {
      label: 'Cadena de frío',
      caption: 'Setpoint contra aire de retorno de cada reefer, desde la telemática OEM que ya trae.',
    },
    dvir: {
      label: 'DVIR',
      caption: 'Las inspecciones llegan del ELD; un clic convierte un defecto en orden de trabajo.',
    },
    map: {
      label: 'Mapa en vivo',
      caption: 'Cada unidad en un mapa: ubicación, estatus de servicio y combustible.',
    },
    notices: {
      label: 'Avisos a choferes',
      caption: 'Un aviso al chofer cuando el taller necesita el camión. Simular es lo predeterminado.',
    },
  },
}

// Tick de selección (§5.5): 2 px brand bajo el label. Nunca relleno rojo.
const TICK = 'pointer-events-none absolute bottom-[3px] left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-brand'

export default function ProductTabs() {
  const t = useCopy({ en: EN, es: ES })
  const lang = useLang()
  const reduced = useReducedEffects()
  const uid = useId().replace(/:/g, '')
  const [active, setActive] = useState<TabId>('wo')
  const touched = useRef(false)
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({})
  const scroller = useRef<HTMLDivElement>(null)

  const tab = TABS.find((x) => x.id === active) ?? TABS[0]
  const tabId = (id: TabId) => `${uid}-tab-${id}`
  const panelId = `${uid}-panel`
  const alsoId = `${uid}-also`

  // Mobile: el tab elegido entra entero al scroller (solo horizontal; nunca mueve la página).
  const reveal = (id: TabId) => {
    const el = refs.current[id]
    const sc = scroller.current
    if (!el || !sc || sc.scrollWidth <= sc.clientWidth) return
    const box = el.getBoundingClientRect()
    const port = sc.getBoundingClientRect()
    const left = box.left - port.left - 16
    const right = box.right - port.right + 24
    const delta = left < 0 ? left : right > 0 ? right : 0
    if (delta) sc.scrollBy({ left: delta, behavior: reduced ? 'auto' : 'smooth' })
  }

  const select = (id: TabId, focus = false) => {
    touched.current = true
    setActive(id)
    if (focus) refs.current[id]?.focus({ preventScroll: true })
    reveal(id)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.findIndex((x) => x.id === active)
    const n = TABS.length
    let next = -1
    if (e.key === 'ArrowRight') next = (i + 1) % n
    else if (e.key === 'ArrowLeft') next = (i - 1 + n) % n
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = n - 1
    if (next < 0) return
    e.preventDefault()
    select(TABS[next].id, true)
  }

  const tabProps = (id: TabId) => ({
    id: tabId(id),
    role: 'tab' as const,
    type: 'button' as const,
    'aria-selected': id === active,
    'aria-controls': panelId,
    tabIndex: id === active ? 0 : -1,
    ref: (el: HTMLButtonElement | null) => {
      refs.current[id] = el
    },
    onClick: () => select(id),
    onKeyDown,
  })

  const Mock = tab.Mock

  return (
    <section id="product" aria-labelledby={`${uid}-title`} className={section}>
      <div className={shell}>
        <Reveal>
          <SectionHead id={`${uid}-title`} eyebrow={t.eyebrow} title={<Sentences text={t.title} />} />
        </Reveal>

        <Reveal delay={0.06} className="mt-10 md:mt-12">
          {/* Scroller interno en mobile (máscara en el padding: sin corte en desktop). */}
          <div ref={scroller} className="rs-scroll-x -mx-4 scroll-pl-4 px-4 py-1.5 sm:-mx-6 sm:scroll-pl-6 sm:px-6">
            <div
              role="tablist"
              aria-label={t.tablist}
              className="flex w-max items-center gap-x-5 md:w-auto md:flex-wrap md:gap-y-3 lg:gap-x-7"
            >
              <div className="inline-flex flex-none items-stretch gap-[2px] rounded-btn border border-line bg-surface-2 p-[3px]">
                {TABS.filter((x) => x.core).map((x) => {
                  const on = x.id === active
                  return (
                    <button
                      key={x.id}
                      {...tabProps(x.id)}
                      className={`relative inline-flex min-h-10 snap-start items-center whitespace-nowrap rounded-[8px] px-3.5 text-small font-semibold transition-[color,background-color,box-shadow] duration-150 ${
                        on ? 'bg-surface text-ink shadow-plate' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {t.tabs[x.id].label}
                      {on && <span aria-hidden="true" className={TICK} />}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-none items-center gap-2">
                <span id={alsoId} aria-hidden="true" className="mr-1 whitespace-nowrap font-mono text-eyebrow uppercase text-faint">
                  {t.also}
                </span>
                {TABS.filter((x) => !x.core).map((x) => {
                  const on = x.id === active
                  return (
                    <button
                      key={x.id}
                      {...tabProps(x.id)}
                      aria-describedby={alsoId}
                      className={`relative inline-flex min-h-10 snap-start items-center whitespace-nowrap rounded-full border px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] transition-[color,background-color,border-color,box-shadow] duration-150 ${
                        on
                          ? 'border-control bg-surface text-ink shadow-plate'
                          : 'border-line-strong text-muted hover:border-control hover:text-ink'
                      }`}
                    >
                      {t.tabs[x.id].label}
                      {on && <span aria-hidden="true" className={TICK} />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div
            role="tabpanel"
            id={panelId}
            aria-labelledby={tabId(active)}
            tabIndex={0}
            className="mt-5 rounded-stage md:mt-6"
          >
            <BrowserFrame path={tab.path}>
              {/* Alto reservado (frame ≥ 380 px, §9.4): en desktop = la mock más alta (ningún tab
                  mueve nada); en mobile = la de órdenes (el tab inicial), y solo el perfil de
                  unidad crece (~75 px, tras el clic). Debajo de 350 px de frame (teléfonos de
                  360–375 px) la de órdenes es más alta: la pill y el proveedor parten en dos
                  líneas (el proveedor nunca se trunca), así que la reserva sube a 450. Las mocks
                  más cortas no dejan banda vacía: sus filas (ROW en mocks.tsx) se reparten el
                  alto sobrante. */}
              <div className="grid min-h-[410px] @max-[350px]:min-h-[450px] @min-[600px]:min-h-[356px]">
                <m.div
                  key={active}
                  initial={reduced || !touched.current ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduced ? { duration: 0 } : { duration: DUR.mid, ease: EASE.outSoft }}
                >
                  <Mock />
                </m.div>
              </div>
            </BrowserFrame>
            <p className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-muted">{t.tabs[active].caption}</p>
          </div>

          {lang === 'es' && <p className="mt-2 text-small text-faint">{t.uiNote}</p>}

          <p className="mt-5">
            <LangLink to="/features" className={`${link} inline-flex min-h-11 items-center gap-1.5 text-[15px]`}>
              {t.all}
              <ArrowRight aria-hidden="true" size={15} weight="bold" />
            </LangLink>
          </p>
        </Reveal>
      </div>
    </section>
  )
}
