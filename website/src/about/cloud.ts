// Nube de revisión (spec §13.3, injerto P4): el contorno festoneado con que un plano de
// taller marca "esto cambió". Arcos sobre el perímetro de un rectángulo, recorrido en
// sentido horario con sweep-flag 1 => cada festón abomba HACIA AFUERA.
// TS puro y "borrable" (sin imports): se prueba con node:test (cloud.test.ts).
// Uso:
//   const c = revisionCloud(331, 71, 365, 137, { across: 4, down: 8 })
//   <path d={c.d} />            c.cusps.top[2] -> {x, y}: punto exacto donde nace un leader

export type Pt = { x: number; y: number }

export type Cloud = {
  /** Path SVG cerrado (M … A … Z). */
  d: string
  /** Cúspides (uniones entre festones) sobre cada lado, de inicio a fin del lado. */
  cusps: { top: Pt[]; right: Pt[]; bottom: Pt[]; left: Pt[] }
  /** Cuánto sobresale cada festón del rectángulo (para márgenes y choques). */
  bulge: { x: number; y: number }
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * @param across festones en los lados superior e inferior (≥ 1)
 * @param down festones en los lados izquierdo y derecho (≥ 1)
 * @param k radio del arco / medio festón (1 = semicírculo; > 1 = festón más plano)
 */
export function revisionCloud(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  { across, down, k = 1 }: { across: number; down: number; k?: number },
): Cloud {
  const nx = Math.max(1, Math.round(across))
  const ny = Math.max(1, Math.round(down))
  const cx = (x1 - x0) / nx
  const cy = (y1 - y0) / ny
  const rx = (cx / 2) * Math.max(1, k)
  const ry = (cy / 2) * Math.max(1, k)
  const arc = (r: number, p: Pt) => ` A${r2(r)} ${r2(r)} 0 0 1 ${r2(p.x)} ${r2(p.y)}`

  const top: Pt[] = []
  const right: Pt[] = []
  const bottom: Pt[] = []
  const left: Pt[] = []
  for (let i = 0; i <= nx; i++) top.push({ x: x0 + i * cx, y: y0 })
  for (let i = 0; i <= ny; i++) right.push({ x: x1, y: y0 + i * cy })
  for (let i = 0; i <= nx; i++) bottom.push({ x: x1 - i * cx, y: y1 })
  for (let i = 0; i <= ny; i++) left.push({ x: x0, y: y1 - i * cy })

  let d = `M${r2(x0)} ${r2(y0)}`
  for (const p of top.slice(1)) d += arc(rx, p)
  for (const p of right.slice(1)) d += arc(ry, p)
  for (const p of bottom.slice(1)) d += arc(rx, p)
  for (const p of left.slice(1)) d += arc(ry, p)
  d += ' Z'

  // Flecha del arco (sagitta): r − √(r² − (c/2)²).
  const sag = (r: number, c: number) => r - Math.sqrt(Math.max(0, r * r - (c / 2) * (c / 2)))
  return { d, cusps: { top, right, bottom, left }, bulge: { x: sag(ry, cy), y: sag(rx, cx) } }
}
