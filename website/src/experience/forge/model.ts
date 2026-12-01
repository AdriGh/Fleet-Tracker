// La Forja (spec §9.3): datos de las facturas de muestra y la WO que sale de cada una.
// Puro (sin React ni DOM): lo importan el timeline, la UI y node:test (imports con .ts).
// Montos en CENTAVOS enteros: la suma de partes rueda exacta (368.00 → 464.40 → 502.60 → 564.50).
// Proveedores ficticios oficiales (§3): Brazos Diesel Works (EN) y Taller Hermanos Ruiz (ES).

export type SampleId = 'en' | 'es'
export type LineKind = 'part' | 'labor' | 'supplies'

export interface InvoiceLine {
  desc: string
  cents: number
  kind: LineKind
  /** Solo en la línea de mano de obra: horas facturadas. */
  hours?: number
}

export interface Sample {
  id: SampleId
  /** Idioma del DOCUMENTO (la factura se muestra tal cual la escribió el taller). */
  docLang: 'en' | 'es'
  vendor: string
  number: string
  unit: string
  /** Work order que se forja desde esta factura. */
  wo: string
  lines: InvoiceLine[]
}

// Factura EN: datos del Hero viejo (INVOICE_LINES), proveedor ficticio de §3/§9.3.
export const SAMPLE_EN: Sample = {
  id: 'en',
  docLang: 'en',
  vendor: 'Brazos Diesel Works',
  number: '48213',
  unit: '402',
  wo: 'WO-1201',
  lines: [
    { desc: 'Brake chamber T30 (x2)', cents: 36800, kind: 'part' },
    { desc: 'Slack adjuster', cents: 9640, kind: 'part' },
    { desc: 'Shop labor 6.5 hr', cents: 61750, kind: 'labor', hours: 6.5 },
    { desc: 'DEF filter', cents: 3820, kind: 'part' },
    { desc: 'Coolant hose', cents: 6190, kind: 'part' },
    { desc: 'Shop supplies', cents: 10250, kind: 'supplies' },
  ],
}

// Factura ES: solo visible con FLAGS.esInvoiceSample (validar el escáner con ≥3 facturas reales, §19.6).
export const SAMPLE_ES: Sample = {
  id: 'es',
  docLang: 'es',
  vendor: 'Taller Hermanos Ruiz',
  number: '2291',
  unit: 'T-118',
  wo: 'WO-1202',
  lines: [
    { desc: 'Zapatas de freno', cents: 21400, kind: 'part' },
    { desc: 'Tambor de freno', cents: 18990, kind: 'part' },
    { desc: 'Luces de gálibo (x4)', cents: 4680, kind: 'part' },
    { desc: 'Mano de obra 3.0 h', cents: 28500, kind: 'labor', hours: 3 },
    { desc: 'Insumos', cents: 3850, kind: 'supplies' },
  ],
}

export const SAMPLES: Record<SampleId, Sample> = { en: SAMPLE_EN, es: SAMPLE_ES }

/** Factura compacta en mobile: encabezado + estas líneas + "+N more". */
export const COMPACT_LINES = 3

/** Suma acumulada de las líneas de partes, en el orden de la factura (lo que rueda el Odometer). */
export function partsRunning(s: Sample): number[] {
  let sum = 0
  const out: number[] = []
  for (const l of s.lines) if (l.kind === 'part') out.push((sum += l.cents))
  return out
}

export function sumOf(s: Sample, kind: LineKind): number {
  let sum = 0
  for (const l of s.lines) if (l.kind === kind) sum += l.cents
  return sum
}

export function totalOf(s: Sample): number {
  let sum = 0
  for (const l of s.lines) sum += l.cents
  return sum
}

export interface WoValues {
  wo: string
  vendor: string
  unit: string
  partsCount: number
  partsCents: number
  laborHours: number
  laborCents: number
  suppliesCents: number
  totalCents: number
}

/** La WO llena (estado final). */
export function woOf(s: Sample): WoValues {
  const parts = partsRunning(s)
  let hours = 0
  for (const l of s.lines) if (l.kind === 'labor') hours += l.hours ?? 0
  return {
    wo: s.wo,
    vendor: s.vendor,
    unit: s.unit,
    partsCount: parts.length,
    partsCents: parts.length ? parts[parts.length - 1] : 0,
    laborHours: hours,
    laborCents: sumOf(s, 'labor'),
    suppliesCents: sumOf(s, 'supplies'),
    totalCents: totalOf(s),
  }
}
