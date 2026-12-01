// Geometría del diagrama por unidad (v2.21): vista superior, frente arriba.
//
// Módulo PURO (sin React ni DOM): recibe el layout de ejes que manda el
// backend (core/unit_layouts.py) y devuelve formas — carrocería, chasis,
// ejes, llantas con su posición — que UnitDiagram pinta como SVG. La app
// móvil (mobile/) importa ESTE archivo y dibuja lo mismo con
// react-native-svg: por eso solo depende de unitTypes y truckZones, que
// tampoco tocan el DOM.
//
// Cada pieza de carrocería lleva la zona de defecto de truckZones (engine,
// cab, glass, lights…, body, doors, landingGear): los conteos de defectos
// abiertos por zona pintan la pieza, igual que el diagrama anterior.
import type { ZoneId } from './truckZones'
import type { TireState, UnitAxle, UnitLayout } from './unitTypes'

/** Calificación por posición (lo que pinta el diagrama). */
export type TireMap = Record<
  string, Pick<TireState, 'rating' | 'tread'> | undefined>

const RATING_LABEL = { good: 'Good', fair: 'Fair', bad: 'Bad' } as const

/** "2LI: Fair, 6/32"" — título y aria-label de una llanta. */
export function tireLabel(
  pos: string, t?: Pick<TireState, 'rating' | 'tread'>,
): string {
  if (!t) return `${pos}: not inspected`
  const tread = t.tread != null ? `, ${t.tread}/32"` : ''
  return `${pos}: ${RATING_LABEL[t.rating]}${tread}`
}

export interface Rect { x: number; y: number; w: number; h: number; r?: number }

export interface Part extends Rect {
  zone: ZoneId | null     // null = decorativa (no se pinta por defectos)
  cls: string             // clase CSS: ud-panel, ud-frame, ud-light…
  shape?: 'rect' | 'circle'
}

export interface TireShape extends Rect {
  pos: string
  axle: number
  steer: boolean
}

export interface AxleLine { y: number; x1: number; x2: number }

export interface Geometry {
  width: number
  height: number
  parts: Part[]           // en orden de pintado (lo de abajo primero)
  overlay: Part[]         // encima de las llantas (frenos, luces traseras…)
  axles: AxleLine[]
  tires: TireShape[]
  badges: Partial<Record<ZoneId, [number, number]>>
  caption?: { x: number; y: number; text: string }
}

export const W = 220
const CX = W / 2
const TIRE_W = 16
const TIRE_H = 30
const WIDE_W = 22
const DUAL_GAP = 2
const STEER_OFF = 68                 // centro de la llanta de dirección
const DUAL_IN = 52                   // centro de la dual interior
const DUAL_OUT = DUAL_IN + TIRE_W + DUAL_GAP
const WIDE_OFF = 60

const mirror = (p: Part): Part => ({ ...p, x: W - p.x - p.w })

function pair(p: Part): Part[] {
  return [p, mirror(p)]
}

// Llantas de un eje, centradas en `y`, en el orden de `positions`
// (izquierda → derecha, vista superior).
function axleTires(a: UnitAxle, y: number): TireShape[] {
  const top = y - TIRE_H / 2
  const mk = (pos: string, cx: number, w = TIRE_W): TireShape => ({
    pos, axle: a.n, steer: a.kind === 'steer',
    x: cx - w / 2, y: top, w, h: TIRE_H, r: 4,
  })
  if (a.kind === 'steer') {
    return [mk(a.positions[0], CX - STEER_OFF), mk(a.positions[1], CX + STEER_OFF)]
  }
  if (a.dual) {
    const [lo, li, ri, ro] = a.positions
    return [
      mk(lo, CX - DUAL_OUT), mk(li, CX - DUAL_IN),
      mk(ri, CX + DUAL_IN), mk(ro, CX + DUAL_OUT),
    ]
  }
  return [mk(a.positions[0], CX - WIDE_OFF, WIDE_W),
    mk(a.positions[1], CX + WIDE_OFF, WIDE_W)]
}

// Frenos (cámaras) y suspensión de cada eje: piezas chicas sobre el eje,
// fuera de las llantas para que nunca las tapen.
function running(axleYs: number[], steer: boolean[]): { under: Part[]; over: Part[] } {
  const under: Part[] = []
  const over: Part[] = []
  axleYs.forEach((y, i) => {
    over.push(...pair({ zone: 'brakes', cls: 'ud-brake', x: CX - 34, y: y - 4, w: 8, h: 8, r: 2 }))
    if (!steer[i]) {
      under.push(...pair({ zone: 'suspension', cls: 'ud-spring', x: CX - 26, y: y - 13, w: 5, h: 26, r: 2 }))
    }
  })
  return { under, over }
}

function tractorLike(layout: UnitLayout, box: boolean): Geometry {
  const steerY = box ? 46 : 50
  const driveCount = layout.axles.length - 1
  const driveYs = box
    ? [292]
    : driveCount >= 2 ? [236, 280] : [258]
  const axleYs = [steerY, ...driveYs]
  const height = box ? 344 : 330
  const rearY = height - 16
  const parts: Part[] = [
    // Largueros del chasis (debajo de todo).
    ...pair({ zone: null, cls: 'ud-frame', x: CX - 19, y: 22, w: 7, h: rearY - 22 + 4, r: 2 }),
  ]
  const { under, over } = running(axleYs, layout.axles.map((a) => a.kind === 'steer'))
  parts.push(...under)
  if (!box) {
    // Quinta rueda sobre los motrices.
    const fy = driveYs.length > 1 ? (driveYs[0] + driveYs[1]) / 2 : driveYs[0] - 14
    parts.push({ zone: null, cls: 'ud-fifth', shape: 'circle', x: CX - 21, y: fy - 21, w: 42, h: 42 })
  }
  const hoodEnd = box ? 63 : 75
  const cabEnd = box ? 123 : 155
  parts.push(
    { zone: null, cls: 'ud-trim', x: CX - 50, y: 6, w: 100, h: 7, r: 3 },
    { zone: 'engine', cls: 'ud-panel', x: CX - 44, y: 13, w: 88, h: hoodEnd - 13, r: 10 },
    ...pair({ zone: 'lightsFront', cls: 'ud-light', x: CX - 42, y: 14, w: 13, h: 6, r: 2 }),
    { zone: 'cab', cls: 'ud-panel', x: CX - 54, y: hoodEnd, w: 108, h: cabEnd - hoodEnd, r: 8 },
    { zone: 'glass', cls: 'ud-glass', x: CX - 46, y: hoodEnd + 4, w: 92, h: 12, r: 3 },
    ...pair({ zone: 'glass', cls: 'ud-glass', x: CX - 63, y: hoodEnd + 7, w: 9, h: 6, r: 2 }),
  )
  if (box) {
    parts.push({ zone: 'body', cls: 'ud-panel ud-box', x: CX - 76, y: cabEnd + 5, w: 152, h: rearY - cabEnd - 3, r: 4 })
  }
  over.push(...pair({ zone: 'lightsRear', cls: 'ud-light ud-tail', x: CX - (box ? 74 : 26), y: rearY, w: 12, h: 5, r: 2 }))
  const tires = layout.axles.flatMap((a, i) => axleTires(a, axleYs[i]))
  return {
    width: W, height, parts, overlay: over,
    axles: axleYs.map((y, i) => ({
      y, x1: CX - (layout.axles[i].kind === 'steer' ? STEER_OFF : DUAL_OUT),
      x2: CX + (layout.axles[i].kind === 'steer' ? STEER_OFF : DUAL_OUT),
    })),
    tires,
    badges: {
      engine: [CX, 40], cab: [CX, (hoodEnd + cabEnd) / 2 + 8],
      glass: [CX + 46, hoodEnd + 10], lightsFront: [CX - 36, 17],
      lightsRear: [CX + (box ? 68 : 20), rearY + 2],
      tires: [CX + DUAL_OUT + 18, driveYs[0]],
      brakes: [CX - 30, axleYs[axleYs.length - 1]],
      suspension: [CX + 23, driveYs[0]],
      body: [CX, (cabEnd + rearY) / 2],
    },
  }
}

function trailerLike(layout: UnitLayout): Geometry {
  const height = 412
  const axleYs = layout.axles.length >= 2 ? [322, 366] : [344]
  const body = layout.body
  const parts: Part[] = []
  const caption = body === 'reefer'
    ? { x: CX, y: 15, text: 'REEFER' } : undefined
  if (body === 'chassis') {
    parts.push(
      ...pair({ zone: 'body', cls: 'ud-frame', x: CX - 32, y: 18, w: 9, h: 380, r: 2 }),
      { zone: 'body', cls: 'ud-frame', x: CX - 78, y: 18, w: 156, h: 6, r: 2 },
      { zone: 'body', cls: 'ud-frame', x: CX - 78, y: 140, w: 156, h: 5, r: 2 },
      { zone: 'body', cls: 'ud-frame', x: CX - 78, y: 392, w: 156, h: 6, r: 2 },
      ...pair({ zone: 'body', cls: 'ud-lock', x: CX - 80, y: 16, w: 9, h: 10, r: 2 }),
      ...pair({ zone: 'body', cls: 'ud-lock', x: CX - 80, y: 390, w: 9, h: 10, r: 2 }),
    )
  } else {
    parts.push(...pair({ zone: null, cls: 'ud-frame', x: CX - 19, y: 300, w: 7, h: 90, r: 2 }))
  }
  const { under, over } = running(axleYs, axleYs.map(() => false))
  parts.push(...under)
  if (body === 'reefer') {
    parts.push({ zone: null, cls: 'ud-reefer', x: CX - 42, y: 3, w: 84, h: 20, r: 5 })
  }
  if (body === 'van' || body === 'reefer') {
    parts.push({ zone: 'body', cls: 'ud-panel ud-box', x: CX - 80, y: 20, w: 160, h: 378, r: 6 })
  } else if (body === 'flatbed') {
    parts.push({ zone: 'body', cls: 'ud-panel ud-deck', x: CX - 80, y: 20, w: 160, h: 378, r: 3 })
  }
  // Acople (kingpin) y patas de apoyo: zona 'landingGear' (Coupling
  // Devices / Landing Gear en el DVIR).
  parts.push(
    { zone: 'landingGear', cls: 'ud-pin', shape: 'circle', x: CX - 6, y: 40, w: 12, h: 12 },
    ...pair({ zone: 'landingGear', cls: 'ud-leg', x: CX - 48, y: 112, w: 12, h: 12, r: 2 }),
  )
  if (body === 'van' || body === 'reefer') {
    over.push({ zone: 'doors', cls: 'ud-door', x: CX - 78, y: 393, w: 156, h: 7, r: 2 })
  }
  over.push(...pair({ zone: 'lights', cls: 'ud-light ud-tail', x: CX - 77, y: 401, w: 12, h: 5, r: 2 }))
  const tires = layout.axles.flatMap((a, i) => axleTires(a, axleYs[i]))
  return {
    width: W, height, parts, overlay: over,
    axles: axleYs.map((y) => ({ y, x1: CX - DUAL_OUT, x2: CX + DUAL_OUT })),
    tires,
    caption,
    badges: {
      body: [CX, 210], doors: [CX, 386], lights: [CX - 60, 392],
      tires: [CX + DUAL_OUT + 18, axleYs[0]],
      brakes: [CX - 30, axleYs[axleYs.length - 1]],
      suspension: [CX + 23, axleYs[0]],
      landingGear: [CX + 42, 118],
    },
  }
}

export function geometryFor(layout: UnitLayout): Geometry {
  if (layout.kind === 'trailer') return trailerLike(layout)
  return tractorLike(layout, layout.body === 'box_truck')
}

/** Banda mínima legal (FMCSA 393.75): <4/32" en dirección, <2/32" el resto. */
export function minTread(pos: string): number {
  return pos === 'LF' || pos === 'RF' ? 4 : 2
}

/** "Axle 2 · left outer" / "Left front · steer" para el título del paso. */
export function positionName(pos: string): string {
  if (pos === 'LF') return 'Left front · steer'
  if (pos === 'RF') return 'Right front · steer'
  const m = /^(\d)([LR])([OI]?)$/.exec(pos)
  if (!m) return pos
  const side = m[2] === 'L' ? 'left' : 'right'
  const io = m[3] === 'O' ? ' outer' : m[3] === 'I' ? ' inner' : ''
  return `Axle ${m[1]} · ${side}${io}`
}
