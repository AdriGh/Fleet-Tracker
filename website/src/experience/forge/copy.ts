// La Forja — copy EN/ES (spec §9.3, textual) + UI de producto + UI de documento.
// Sitio (títulos, botones, captions, chips, anuncios, aria-labels): se traduce (§8.1).
// UI de producto (labels de la WO, pill): inglés mientras FLAGS.productUiEs sea false;
//   el string ES ya está listo para cuando se active el flag.
// UI de documento (la factura): en el idioma en que la escribió el taller (Sample.docLang).
import type { Bilingual } from '../../components/i18n'

const EN = {
  eyebrow: 'AI INVOICE SCAN',
  title: 'Drop the shop’s invoice. The work order writes itself.',
  sub: 'PDF or a phone photo. Rigsmith reads the vendor, the unit, the parts and the labor, and fills every line in about three seconds. The original stays attached to the order.',
  // Barra del stage (§9.3: "THE FORGE · SAMPLE INVOICE")
  bar: 'THE FORGE · SAMPLE INVOICE',
  forge: 'Forge it',
  again: 'Forge again',
  hint: 'Or drag the invoice into the fire.',
  caption: 'invoice → work order · real-time playback',
  captionReduced: 'typical scan time',
  hallmark: 'FORGED · 3.1 S',
  vendorMatched: 'Vendor matched',
  unitDetected: (unit: string) => `Unit ${unit} detected`,
  linesRead: (n: number) => `${n} lines read`,
  note: 'Sample invoice from a fictional shop. In production a scan takes about 3 seconds.',
  // Selector de muestra (solo con FLAGS.esInvoiceSample)
  sampleLabel: 'Sample invoice',
  sampleEn: 'Shop invoice',
  sampleEs: 'Factura (ES)',
  // Label del firebox (fuera de la caja)
  ai: 'AI',
  figure: (vendor: string, num: string, lines: number, total: string) =>
    `Sample invoice: ${vendor} #${num}, ${lines} lines, total ${total}`,
  done: (wo: string, lines: number, total: string) =>
    `Work order ${wo} filled from the invoice in 3.1 seconds: ${lines} lines, total ${total}.`,
}

const ES: typeof EN = {
  eyebrow: 'ESCANEO DE FACTURAS CON IA',
  title: 'Suelta la factura del taller. La orden se llena sola.',
  sub: 'PDF o una foto del teléfono. Rigsmith lee el proveedor, la unidad, las partes y la mano de obra, y llena cada línea en unos tres segundos. El original queda adjunto a la orden.',
  bar: 'LA FORJA · FACTURA DE MUESTRA',
  forge: 'Forjarla',
  again: 'Otra vez',
  hint: 'O arrastra la factura al fuego.',
  caption: 'factura → orden · en tiempo real',
  captionReduced: 'tiempo típico de escaneo',
  hallmark: 'FORJADA · 3.1 S',
  vendorMatched: 'Proveedor reconocido',
  unitDetected: (unit: string) => `Unidad ${unit} detectada`,
  linesRead: (n: number) => `${n} líneas leídas`,
  note: 'Factura de muestra de un taller ficticio. En producción, un escaneo tarda unos 3 segundos.',
  sampleLabel: 'Factura de muestra',
  sampleEn: 'Factura en inglés',
  sampleEs: 'Factura (ES)',
  ai: 'IA',
  figure: (vendor: string, num: string, lines: number, total: string) =>
    `Factura de muestra: ${vendor} #${num}, ${lines} líneas, total ${total}`,
  done: (wo: string, lines: number, total: string) =>
    `La orden ${wo} se llenó desde la factura en 3.1 segundos: ${lines} líneas, total ${total}.`,
}

export const FORGE_COPY: Bilingual<typeof EN> = { en: EN, es: ES }
export type ForgeCopy = typeof EN

// UI de producto de la WO (como la app hoy). ES listo para FLAGS.productUiEs.
const UI_EN = {
  workOrder: 'Work order',
  vendor: 'Vendor',
  unit: 'Unit',
  parts: 'Parts',
  labor: 'Labor',
  hours: (h: string) => `${h} hr`,
  supplies: 'Shop supplies',
  total: 'Total',
  ready: 'READY',
}
const UI_ES: typeof UI_EN = {
  workOrder: 'Orden de trabajo',
  vendor: 'Proveedor',
  unit: 'Unidad',
  parts: 'Partes',
  labor: 'Mano de obra',
  hours: (h: string) => `${h} h`,
  supplies: 'Insumos',
  total: 'Total',
  ready: 'LISTA',
}
export const WO_UI: Bilingual<typeof UI_EN> = { en: UI_EN, es: UI_ES }

// UI del documento (la factura del taller), por idioma del documento.
const DOC_EN = {
  invoice: (num: string) => `Invoice #${num}`,
  unit: (u: string) => `Unit ${u}`,
  total: 'Total',
  more: (n: number) => `+${n} more`,
}
const DOC_ES: typeof DOC_EN = {
  invoice: (num: string) => `Factura #${num}`,
  unit: (u: string) => `Unidad ${u}`,
  total: 'Total',
  more: (n: number) => `+${n} más`,
}
export const DOC_UI: Bilingual<typeof DOC_EN> = { en: DOC_EN, es: DOC_ES }
