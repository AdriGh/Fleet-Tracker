// Mocks hi-fi de la app (spec §9.4), compartidas por ProductTabs (home) y Features.
// Tema claro: placas blancas, hairlines `line`, mono tabular, pills del DS; colores SOLO
// por tokens. Regla: UN solo dato caliente por mock y proveedores ficticios (§3).
// Todo lo que va dentro del frame es UI de producto: inglés mientras FLAGS.productUiEs sea
// false (el ES ya está escrito) y `lang="en"` en páginas ES (BrowserFrame lo pone).
// Reflow por container queries: el frame es @container y cada mock reacomoda columnas
// debajo de 520 px de ancho propio (sin perder datos: pasan a una segunda línea). La de
// órdenes tiene además un paso de 3 columnas entre 520 y 679 px (ver WO_COLS).
// Exports (mismos nombres que antes + 2 nuevos): Spark, Rail, MockHeader, BrowserFrame,
// WorkOrdersMock, DvirMock, PmMock, ColdChainMock, LiveMapMock, PartsMock, ReportsMock,
// NoticesMock, UnitProfileMock.
import { type ReactNode } from 'react'
import { Pill } from './instrument'
import { useReducedEffects } from '../components/effects'
import { useCopy } from '../components/i18n'
import { fmtTemp, fmtUSD } from '../lib/format'
import { useProductLang, useProductUi } from '../features/productUi'
import { UnitDiagram } from '../features/UnitDiagram'

/* ------------------------------------------------------------------ primitivas */

/** Sparkline 60×18. `className` permite estirarla (p. ej. `w-full max-w-[180px]`): el trazo
 *  no se deforma (non-scaling-stroke). */
export function Spark({ pts, stroke, className = 'w-[60px]' }: { pts: string; stroke: string; className?: string }) {
  return (
    <svg viewBox="0 0 60 18" preserveAspectRatio="none" className={`h-[18px] flex-none ${className}`} aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

const RAIL_TICKS = 14
/** Riel de ticks (riel de fila de PM). `color` = var(--color-*). */
export function Rail({ frac, color }: { frac: number; color: string }) {
  const lit = Math.round(Math.min(1, Math.max(0, frac)) * RAIL_TICKS)
  return (
    <span className="flex items-end gap-[3px]" aria-hidden="true">
      {Array.from({ length: RAIL_TICKS }, (_, i) => (
        <span
          key={i}
          className="w-[2px] rounded-[1px]"
          style={{ height: i < lit ? 9 : 6, background: i < lit ? color : 'var(--color-surface-3)' }}
        />
      ))}
    </span>
  )
}

/** La etiqueta derecha nunca se trunca (§0.5: no se pierde copy, p. ej. "refreshed every
 *  minute" a 390 px): si no entra, parte en dos líneas balanceadas, alineadas a la derecha. */
export function MockHeader({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3 @min-[520px]:px-5">
      <span className="flex-none font-display text-[14px] font-semibold text-ink">{left}</span>
      <span className="min-w-0 text-right font-mono text-[10.5px] leading-snug text-muted text-balance">{right}</span>
    </div>
  )
}

/** Chrome de navegador claro alrededor de una mock (URL de la app). Es @container. */
export function BrowserFrame({ path, children, className = '' }: { path: string; children: ReactNode; className?: string }) {
  const productLang = useProductLang()
  return (
    <div
      lang={productLang}
      className={`@container w-full min-w-0 overflow-hidden rounded-stage border border-line-strong bg-surface shadow-stage ${className}`}
    >
      <div aria-hidden="true" className="flex items-center gap-3 border-b border-line bg-surface-2 px-4 py-2.5">
        <span className="flex flex-none gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        </span>
        <span className="min-w-0 truncate rounded-md bg-surface px-2.5 py-1 font-mono text-label text-faint">
          app.rigsmith.com/{path}
        </span>
      </div>
      {children}
    </div>
  )
}

function MockFoot({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`mt-auto border-t border-line px-4 py-3 font-mono text-[10.5px] leading-relaxed text-muted @min-[520px]:px-5 ${className}`}
    >
      {children}
    </div>
  )
}

// Fila de tabla. `grow` + `content-center`: dentro del frame de alto reservado (tabs del
// Home) las filas se reparten el alto sobrante con su contenido centrado, así ninguna mock
// deja una banda vacía entre la última fila y el pie. Con alto natural (Features) no cambia nada.
const ROW = 'grow content-center border-t border-line px-4 @min-[520px]:px-5'
const COLHEAD = 'hidden px-4 pb-2 pt-3 font-mono text-label uppercase text-faint @min-[520px]:grid @min-[520px]:px-5'

/* ------------------------------------------------------------- Work orders */

const WO_EN = {
  title: 'Work orders',
  meta: '4 of 23 this month',
  cols: ['WO', 'Unit', 'Vendor', 'Total', 'Status'],
  vendors: ['Brazos Diesel Works', 'Northline Reefer Service', 'In-house shop', 'Mesa Truck & Trailer'],
  pill: { open: 'OPEN', progress: 'IN PROGRESS', ready: 'READY', reefer: 'FROM REEFER FAULT' },
  mtd: 'Month to date',
  scan: 'Scan invoice',
}
const WO_ES: typeof WO_EN = {
  title: 'Órdenes de trabajo',
  meta: '4 de 23 este mes',
  cols: ['WO', 'Unidad', 'Proveedor', 'Total', 'Estado'],
  vendors: ['Brazos Diesel Works', 'Northline Reefer Service', 'Taller propio', 'Mesa Truck & Trailer'],
  pill: { open: 'ABIERTA', progress: 'EN PROCESO', ready: 'LISTA', reefer: 'POR FALLA DE REEFER' },
  mtd: 'En lo que va del mes',
  scan: 'Escanear factura',
}
const WO_ROWS: Array<{ wo: string; unit: string; v: number; total: number; status: 'open' | 'progress' | 'ready'; reefer?: boolean }> = [
  { wo: 'WO-1201', unit: '402', v: 0, total: 1284.5, status: 'open' },
  { wo: 'WO-2041', unit: 'CI2244', v: 1, total: 612.4, status: 'progress', reefer: true },
  { wo: 'WO-1196', unit: '508 +2', v: 2, total: 1976.25, status: 'ready' },
  { wo: 'WO-1195', unit: '219', v: 3, total: 312.4, status: 'ready' },
]
// Tres densidades según el ancho del frame (container queries), sin perder datos:
// - < 520 px: 2 columnas (WO + "unidad · proveedor" | total + estado), sin cabecera.
// - 520–679 px: 3 columnas con cabecera (WO | unidad / proveedor | total / estado). Es el
//   ancho de la columna de mocks de Features en desktop: ahí la pill "FROM REEFER FAULT"
//   (≈140 px) no entra en la columna WO de la tabla de 5, así que va debajo del número.
// - ≥ 680 px: la tabla completa de 5 columnas.
// - ≥ 880 px (frame del Home en desktop): mismas 5 columnas, con el ancho repartido hacia el
//   proveedor (la columna WO guarda 220 px: número + pill "FROM REEFER FAULT").
// El proveedor nunca se trunca: si no entra, parte en dos líneas dentro de su fila.
// Cabecera y filas comparten las mismas columnas (WO_COLS) para que alineen.
const WO_COLS =
  '@min-[520px]:grid-cols-[minmax(140px,1fr)_minmax(0,1.25fr)_124px] @min-[680px]:grid-cols-[minmax(0,1.5fr)_60px_minmax(0,1.35fr)_84px_104px] @min-[880px]:grid-cols-[minmax(220px,0.8fr)_72px_minmax(0,1.6fr)_112px_120px]'
const WO_GRID = `grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 @min-[520px]:items-center ${WO_COLS}`
// Celdas: en 3 columnas cada una va a su lugar fijo; en 5 vuelven al flujo automático.
const WO_FLOW = '@min-[680px]:col-start-auto @min-[680px]:row-start-auto'

export function WorkOrdersMock() {
  const t = useProductUi({ en: WO_EN, es: WO_ES })
  const mtd = WO_ROWS.reduce((s, r) => s + r.total, 0)
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      <div className={`${COLHEAD} gap-x-3 ${WO_COLS}`}>
        <span>{t.cols[0]}</span>
        <span>
          {t.cols[1]}
          <span className="@min-[680px]:hidden"> · {t.cols[2]}</span>
        </span>
        <span className="hidden @min-[680px]:block">{t.cols[2]}</span>
        <span className="text-right">
          {t.cols[3]}
          <span className="@min-[680px]:hidden"> · {t.cols[4]}</span>
        </span>
        <span className="hidden text-right @min-[680px]:block">{t.cols[4]}</span>
      </div>
      {WO_ROWS.map((r) => (
        <div key={r.wo} className={`${ROW} ${WO_GRID} gap-y-1.5 py-3 text-[12.5px]`}>
          <span className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 @min-[520px]:row-span-2 @min-[520px]:self-start @min-[680px]:col-start-auto @min-[680px]:row-span-1 @min-[680px]:self-auto">
            <span className="font-mono font-medium text-ink">{r.wo}</span>
            {r.reefer && <Pill kind="reefer">{t.pill.reefer}</Pill>}
          </span>
          <span className={`hidden font-mono text-muted @min-[520px]:col-start-2 @min-[520px]:row-start-1 @min-[520px]:block ${WO_FLOW}`}>
            {r.unit}
          </span>
          <span className={`col-start-1 row-start-2 min-w-0 text-muted @min-[520px]:col-start-2 ${WO_FLOW}`}>
            <span className="font-mono @min-[520px]:hidden">{r.unit} · </span>
            {t.vendors[r.v]}
          </span>
          <span className={`col-start-2 row-start-1 text-right font-mono text-ink tnum @min-[520px]:col-start-3 ${WO_FLOW}`}>
            {fmtUSD(r.total, { cents: true })}
          </span>
          <span className={`col-start-2 row-start-2 text-right @min-[520px]:col-start-3 ${WO_FLOW}`}>
            <Pill kind={r.status}>{t.pill[r.status]}</Pill>
          </span>
        </div>
      ))}
      <MockFoot className="flex items-center justify-between gap-3">
        <span className="tnum">
          {t.mtd} · {fmtUSD(mtd, { cents: true })}
        </span>
        <span className="inline-flex flex-none items-center rounded-[9px] bg-ink px-3 py-1.5 font-sans text-[11.5px] font-semibold text-white">
          {t.scan}
        </span>
      </MockFoot>
    </div>
  )
}

/* -------------------------------------------------------------------- DVIR */

const DVIR_EN = {
  title: 'DVIR — today',
  meta: '128 reports · 3 open defects',
  defects: ['Brakes — air leak at chamber', 'Marker lamp out', 'No defects reported', 'Tire tread low — RF outer'],
  pill: { unsafe: 'UNSAFE', resolved: 'RESOLVED', safe: 'SAFE', open: 'OPEN' },
  foot: 'Defects land from your ELD as drivers submit. One click turns one into a work order.',
}
const DVIR_ES: typeof DVIR_EN = {
  title: 'DVIR — hoy',
  meta: '128 reportes · 3 defectos abiertos',
  defects: ['Frenos — fuga de aire en la cámara', 'Luz de gálibo fundida', 'Sin defectos reportados', 'Llanta con poco piso — RF exterior'],
  pill: { unsafe: 'INSEGURA', resolved: 'RESUELTO', safe: 'SEGURA', open: 'ABIERTO' },
  foot: 'Los defectos llegan de tu ELD cuando el chofer los envía. Un clic convierte uno en orden de trabajo.',
}
const DVIR_ROWS: Array<{ time: string; unit: string; kind: 'unsafe' | 'resolved' | 'safe' | 'open' }> = [
  { time: '06:42', unit: '402', kind: 'unsafe' },
  { time: '06:51', unit: 'T-118', kind: 'resolved' },
  { time: '07:03', unit: '219', kind: 'safe' },
  { time: '07:10', unit: '508', kind: 'open' },
]

export function DvirMock() {
  const t = useProductUi({ en: DVIR_EN, es: DVIR_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      {DVIR_ROWS.map((r, i) => (
        <div
          key={r.unit}
          className={`${ROW} grid grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-x-3 py-3 @min-[520px]:grid-cols-[44px_52px_minmax(0,1fr)_auto] @min-[520px]:gap-x-4 @min-[520px]:py-3.5`}
        >
          <span className="font-mono text-[11px] text-faint tnum">{r.time}</span>
          <span className="min-w-0 @min-[520px]:contents">
            <span className="block font-mono text-[12.5px] text-ink">{r.unit}</span>
            <span className="block text-[12.5px] leading-snug text-muted @min-[520px]:truncate">{t.defects[i]}</span>
          </span>
          <span className="text-right">
            <Pill kind={r.kind}>{t.pill[r.kind]}</Pill>
          </span>
        </div>
      ))}
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* ---------------------------------------------------------------------- PM */

const PM_EN = {
  title: 'PM tracker',
  meta: 'synced odometer · live',
  services: ['Oil & filter', 'Chassis lube', 'Annual DOT inspection', 'Coolant flush'],
  left: ['overdue by 320 mi', '1,240 mi left', 'due in 41 days', '11,900 mi left'],
  foot: 'Meters come from telematics. Nobody types an odometer again.',
}
const PM_ES: typeof PM_EN = {
  title: 'Seguimiento de PM',
  meta: 'odómetro sincronizado · en vivo',
  services: ['Aceite y filtro', 'Engrase de chasis', 'Inspección DOT anual', 'Cambio de refrigerante'],
  left: ['vencido por 320 mi', 'faltan 1,240 mi', 'vence en 41 días', 'faltan 11,900 mi'],
  foot: 'Los odómetros llegan de la telemática. Nadie vuelve a capturar un odómetro.',
}
// Único dato caliente: 402 vencido (danger). El resto, riel de acero.
const PM_ROWS: Array<{ unit: string; frac: number; hot?: boolean }> = [
  { unit: '402', frac: 1, hot: true },
  { unit: '508', frac: 0.8 },
  { unit: 'T-231', frac: 0.89 },
  { unit: '117', frac: 0.15 },
]

export function PmMock() {
  const t = useProductUi({ en: PM_EN, es: PM_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      {PM_ROWS.map((r, i) => (
        <div
          key={r.unit}
          className={`${ROW} grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 py-3 @min-[520px]:grid-cols-[52px_minmax(0,1fr)_auto_minmax(112px,auto)] @min-[520px]:gap-x-4 @min-[520px]:py-3.5`}
        >
          <span className="font-mono text-[12.5px] text-ink">{r.unit}</span>
          <span className="min-w-0 text-[12.5px] leading-snug text-muted @min-[520px]:truncate">{t.services[i]}</span>
          <span className="hidden @min-[520px]:block">
            <Rail frac={r.frac} color={r.hot ? 'var(--color-gauge-danger)' : 'var(--color-control)'} />
          </span>
          <span
            className={`text-right font-mono text-[11px] tnum ${r.hot ? 'font-semibold text-danger-ink' : 'text-muted'}`}
          >
            {t.left[i]}
          </span>
        </div>
      ))}
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* -------------------------------------------------------------- Cold chain */

const CC_EN = {
  title: 'Cold chain',
  meta: 'OEM telematics · refreshed every minute',
  cols: ['Unit', 'Setpoint', 'Return air', 'Trend', 'Status'],
  set: 'set',
  pill: { ok: 'OK', alarm: 'ALARM' },
  foot: 'A reefer fault opens its own work order.',
}
const CC_ES: typeof CC_EN = {
  title: 'Cadena de frío',
  meta: 'telemática OEM · se actualiza cada minuto',
  cols: ['Unidad', 'Setpoint', 'Aire de retorno', 'Tendencia', 'Estado'],
  set: 'set',
  pill: { ok: 'OK', alarm: 'ALARMA' },
  foot: 'Una falla de reefer abre su propia orden de trabajo.',
}
// Único dato caliente: CI2244 en alarma (48.6°F, +14.6° sobre 34.0°F).
const CC_ROWS: Array<{ unit: string; set: number; ret: number; kind: 'ok' | 'alarm'; pts: string }> = [
  { unit: 'RF4187', set: -10, ret: -9.4, kind: 'ok', pts: '2,11 9,10 16,11 23,9 30,10 37,11 44,10 51,10 58,11' },
  { unit: 'CI2244', set: 34, ret: 48.6, kind: 'alarm', pts: '2,14 9,14 16,13 23,13 30,11 37,8 44,6 51,4 58,3' },
  { unit: 'RF4192', set: 36, ret: 36.8, kind: 'ok', pts: '2,10 9,11 16,10 23,10 30,11 37,10 44,9 51,10 58,10' },
]
// ≥ 520 px: setpoint y aire de retorno alineados a la derecha (los decimales de −10.0°F y
// 34.0°F quedan en columna, como en la vista de cadena de frío de la app).
const CC_GRID =
  'grid-cols-[58px_minmax(0,1fr)_60px_auto] @min-[520px]:grid-cols-[72px_96px_104px_minmax(60px,1fr)_76px]'

export function ColdChainMock() {
  const t = useProductUi({ en: CC_EN, es: CC_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      <div className={`${COLHEAD} ${CC_GRID} gap-x-3`}>
        <span>{t.cols[0]}</span>
        <span className="@min-[520px]:text-right">{t.cols[1]}</span>
        <span className="@min-[520px]:text-right">{t.cols[2]}</span>
        <span>{t.cols[3]}</span>
        <span className="text-right">{t.cols[4]}</span>
      </div>
      {CC_ROWS.map((r) => {
        const alarm = r.kind === 'alarm'
        return (
          <div key={r.unit} className={`${ROW} grid ${CC_GRID} items-center gap-x-3 py-3 text-[12.5px] @min-[520px]:py-3.5`}>
            <span className="font-mono text-ink">{r.unit}</span>
            <span className="hidden font-mono text-muted tnum @min-[520px]:block @min-[520px]:text-right">{fmtTemp(r.set)}</span>
            <span className="min-w-0 @min-[520px]:text-right">
              <span className={`block font-mono tnum ${alarm ? 'font-semibold text-brand-deep' : 'text-ink-2'}`}>
                {fmtTemp(r.ret)}
              </span>
              <span className="block font-mono text-[10.5px] text-faint tnum @min-[520px]:hidden">
                {t.set} {fmtTemp(r.set)}
              </span>
            </span>
            <Spark
              pts={r.pts}
              stroke={alarm ? 'var(--color-gauge-danger)' : 'var(--color-gauge-ok)'}
              className="w-[60px] @min-[520px]:w-full @min-[520px]:max-w-[200px]"
            />
            <span className="text-right">
              <Pill kind={r.kind}>{t.pill[r.kind]}</Pill>
            </span>
          </div>
        )
      })}
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* ---------------------------------------------------------------- Live map */

const MAP_EN = {
  title: 'Live map',
  meta: '128 moving · 42 idle · 7 in shop',
  foot: 'Location, duty status, fuel and open defects on one native map.',
}
const MAP_ES: typeof MAP_EN = {
  title: 'Mapa en vivo',
  meta: '128 en ruta · 42 detenidas · 7 en taller',
  foot: 'Ubicación, estatus de servicio, combustible y defectos abiertos en un solo mapa.',
}
// Ventana de mapa a escala 1:1 (viewBox 1200×232, slice centrado): a más ancho, más mapa;
// el texto nunca escala. La unidad 402 (defecto abierto: el único dato caliente) va cerca
// del centro, en el cruce de dos rutas, con su etiqueta dentro de la ventana de 358 px.
// Si el frame reserva más alto que el dibujo, la ventana crece: el dibujo queda centrado
// (overflow visible: las rutas siguen arriba y abajo) sobre la grilla de puntos en CSS.
const MAP_MOVING: Array<[number, number]> = [
  [186, 168], [318, 132], [452, 98], [470, 184], [668, 152], [770, 74], [866, 120], [1010, 64], [1096, 152],
]
const MAP_IDLE: Array<[number, number]> = [[118, 84], [628, 40], [742, 196], [954, 186]]
// Grilla de 24 px con puntos de r 1.2 (el mismo patrón que tenía el dibujo).
const MAP_DOTS = {
  backgroundImage: 'radial-gradient(circle at 1.2px 1.2px, var(--color-line) 1.2px, transparent 1.3px)',
  backgroundSize: '24px 24px',
  backgroundPosition: 'center',
} as const

export function LiveMapMock() {
  const t = useProductUi({ en: MAP_EN, es: MAP_ES })
  const reduced = useReducedEffects()
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      <div className="relative min-h-[232px] grow overflow-hidden bg-surface" style={MAP_DOTS}>
        <svg
          viewBox="0 0 1200 232"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-x-0 top-1/2 block h-[232px] w-full -translate-y-1/2 overflow-visible"
          aria-hidden="true"
        >
          <g fill="none" stroke="var(--color-line-heavy)" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round">
            <path d="M -10 196 C 170 150, 330 186, 506 118 S 860 52, 1210 34" />
            <path d="M -10 58 C 210 92, 380 70, 560 128 S 900 214, 1210 190" />
            <path d="M 532 -240 L 540 -10 C 548 50, 572 96, 560 128 S 520 196, 534 242 L 546 470" />
          </g>
          {MAP_MOVING.map(([x, y]) => (
            <circle key={`m${x}`} cx={x} cy={y} r="4.5" fill="var(--color-gauge-ok)" />
          ))}
          {MAP_IDLE.map(([x, y]) => (
            <circle key={`i${x}`} cx={x} cy={y} r="4.5" fill="var(--color-control)" />
          ))}
          {/* 402: defecto abierto. Pulso SMIL finito (3 ciclos) y solo con efectos completos. */}
          <circle cx="560" cy="128" r="5.5" fill="var(--color-brand-bright)" />
          {!reduced && (
            <circle cx="560" cy="128" r="5.5" fill="none" stroke="var(--color-brand-bright)" strokeWidth="1.5" opacity="0">
              <animate attributeName="r" values="5.5;18" dur="1.8s" repeatCount="3" />
              <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="3" />
            </circle>
          )}
          <g transform="translate(576 86)">
            <rect width="158" height="26" rx="8" fill="var(--color-surface)" stroke="var(--color-line-strong)" />
            <text x="12" y="17" fill="var(--color-ink)" className="font-mono text-[10.5px]">
              402 · 61 mph · I-35 N
            </text>
          </g>
        </svg>
      </div>
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* ------------------------------------------------------------------- Parts */

const PARTS_EN = {
  title: 'Parts inventory',
  meta: '84 parts · $12,480 on hand',
  cols: ['Part', 'Bin', 'On hand', 'Reorder', 'Status'],
  parts: ['Brake chamber T30', 'DEF filter', 'Coolant hose 2.5"', 'Slack adjuster'],
  bin: 'Bin',
  reorder: 'reorder',
  pill: { ok: 'OK', low: 'LOW' },
  foot: 'Low stock feeds QuickBuy. One click from shortage to purchase order.',
}
const PARTS_ES: typeof PARTS_EN = {
  title: 'Inventario de partes',
  meta: '84 partes · $12,480 en existencia',
  cols: ['Parte', 'Ubicación', 'En existencia', 'Reorden', 'Estado'],
  parts: ['Cámara de freno T30', 'Filtro de DEF', 'Manguera de refrigerante 2.5"', 'Matraca de ajuste'],
  bin: 'Ubic.',
  reorder: 'reorden',
  pill: { ok: 'OK', low: 'BAJO' },
  foot: 'El stock bajo alimenta QuickBuy. De faltante a orden de compra en un clic.',
}
// Un solo faltante (el dato caliente de esta mock, en tono "warn").
const PARTS_ROWS: Array<{ bin: string; onHand: number; reorder: number }> = [
  { bin: 'A-12', onHand: 6, reorder: 4 },
  { bin: 'B-03', onHand: 2, reorder: 6 },
  { bin: 'A-07', onHand: 14, reorder: 5 },
  { bin: 'C-22', onHand: 5, reorder: 3 },
]
const PARTS_GRID = 'grid-cols-[minmax(0,1fr)_52px_auto] @min-[520px]:grid-cols-[minmax(0,1.6fr)_64px_72px_72px_64px]'

export function PartsMock() {
  const t = useProductUi({ en: PARTS_EN, es: PARTS_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      <div className={`${COLHEAD} ${PARTS_GRID} gap-x-3`}>
        <span>{t.cols[0]}</span>
        <span>{t.cols[1]}</span>
        <span className="text-right">{t.cols[2]}</span>
        <span className="text-right">{t.cols[3]}</span>
        <span className="text-right">{t.cols[4]}</span>
      </div>
      {PARTS_ROWS.map((r, i) => {
        const low = r.onHand <= r.reorder
        return (
          <div key={r.bin} className={`${ROW} grid ${PARTS_GRID} items-center gap-x-3 py-3 text-[12.5px] @min-[520px]:py-3.5`}>
            <span className="min-w-0">
              <span className="block truncate text-ink-2">{t.parts[i]}</span>
              <span className="block font-mono text-[10.5px] text-faint @min-[520px]:hidden">
                {t.bin} {r.bin} · {t.reorder} {r.reorder}
              </span>
            </span>
            <span className="hidden font-mono text-[11px] text-faint @min-[520px]:block">{r.bin}</span>
            <span className={`text-right font-mono tnum ${low ? 'font-semibold text-warn-ink' : 'text-ink'}`}>{r.onHand}</span>
            <span className="hidden text-right font-mono text-muted tnum @min-[520px]:block">{r.reorder}</span>
            <span className="text-right">
              {low ? <Pill kind="low">{t.pill.low}</Pill> : <Pill kind="ok">{t.pill.ok}</Pill>}
            </span>
          </div>
        )
      })}
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* ----------------------------------------------------------------- Reports */

const REP_EN = {
  title: 'Spend — year to date',
  meta: '$18,940 · 61 work orders',
  cats: ['Brakes', 'Tires', 'Engine', 'Oil & fluids'],
  foot: 'Every closed WO rolls up by category, unit, and month. CSV export included.',
}
const REP_ES: typeof REP_EN = {
  title: 'Gasto — en el año',
  meta: '$18,940 · 61 órdenes',
  cats: ['Frenos', 'Llantas', 'Motor', 'Aceite y fluidos'],
  foot: 'Cada WO cerrada se suma por categoría, unidad y mes. Incluye exportación CSV.',
}
const REP_ROWS: Array<{ rel: number; amt: number }> = [
  { rel: 100, amt: 4120 },
  { rel: 84, amt: 3480.5 },
  { rel: 54, amt: 2210.75 },
  { rel: 28, amt: 1140.2 },
]

export function ReportsMock() {
  const t = useProductUi({ en: REP_EN, es: REP_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      <div className="space-y-4 px-4 py-4 @min-[520px]:px-5">
        {REP_ROWS.map((r, i) => (
          <div key={r.amt} className="grid grid-cols-[88px_minmax(0,1fr)_84px] items-center gap-x-3 @min-[520px]:grid-cols-[110px_minmax(0,1fr)_92px]">
            <span className="text-[12.5px] text-muted">{t.cats[i]}</span>
            <span className="h-[6px] overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <span className="block h-full rounded-full bg-ink-2" style={{ width: `${r.rel}%` }} />
            </span>
            <span className="text-right font-mono text-[12px] text-ink tnum">{fmtUSD(r.amt, { cents: true })}</span>
          </div>
        ))}
      </div>
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* ---------------------------------------------------------- Driver notices */

const NOTICES_EN = {
  title: 'Driver notices',
  meta: 'Simulate mode',
  live: 'Live send',
  off: 'off by default',
  to: (unit: string) => `To driver of ${unit}`,
  items: [
    'Bring the unit to Bay 3 after your run.',
    'PM-A is due. Drop the unit at the shop tonight.',
    'Marker lamp fixed. You’re clear to roll.',
  ],
  sim: 'SIMULATED',
  foot: 'Simulate is the default. Real sends are labeled and start off.',
}
const NOTICES_ES: typeof NOTICES_EN = {
  title: 'Avisos a choferes',
  meta: 'Modo simulación',
  live: 'Envío real',
  off: 'apagado por defecto',
  to: (unit: string) => `Al chofer de la ${unit}`,
  items: [
    'Trae la unidad a la bahía 3 al terminar tu ruta.',
    'Vence el PM-A. Deja la unidad en el taller esta noche.',
    'Luz de gálibo reparada. Ya puedes salir.',
  ],
  sim: 'SIMULADO',
  foot: 'Simular es lo predeterminado. Los envíos reales van etiquetados y nacen apagados.',
}
const NOTICES_ROWS: Array<{ unit: string; time: string }> = [
  { unit: '402', time: '2:20 p.m.' },
  { unit: '508', time: '11:05 a.m.' },
  { unit: 'T-118', time: '7:12 a.m.' },
]

export function NoticesMock() {
  const t = useProductUi({ en: NOTICES_EN, es: NOTICES_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      {/* Toggle visible y APAGADO (único dato caliente: la etiqueta roja "off by default"). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-surface-2 px-4 py-2.5 @min-[520px]:px-5">
        <span className="text-[12.5px] font-medium text-ink">{t.live}</span>
        <span aria-hidden="true" className="relative inline-flex h-[18px] w-[32px] flex-none rounded-full border border-control bg-surface-3">
          <span className="absolute left-[2px] top-1/2 h-[12px] w-[12px] -translate-y-1/2 rounded-full bg-surface shadow-plate ring-1 ring-control" />
        </span>
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-brand-deep">{t.off}</span>
      </div>
      {NOTICES_ROWS.map((r, i) => (
        <div key={r.unit} className={`${ROW} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3`}>
          <span className="min-w-0">
            <span className="block font-mono text-[10.5px] text-faint tnum">
              {t.to(r.unit)} · {r.time}
            </span>
            <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{t.items[i]}</span>
          </span>
          <Pill kind="draft">{t.sim}</Pill>
        </div>
      ))}
      <MockFoot>{t.foot}</MockFoot>
    </div>
  )
}

/* ------------------------------------------------------------ Unit profile */

// Datos del spec (§9.4): Open defects (1) · Next PM: PM-A in 1,600 mi · Last DVIR:
// pre-trip 06:42 · Open work orders (1). Los subtítulos salen de esos mismos datos.
const UNIT_EN = {
  title: 'Unit 402',
  meta: '2021 sleeper tractor · 305,800 mi',
  facts: [
    { k: 'Open defects', v: '1', sub: 'Brakes · air leak at chamber' },
    { k: 'Next PM', v: 'PM-A', sub: 'in 1,600 mi' },
    { k: 'Last DVIR', v: 'Pre-trip', sub: '06:42' },
    { k: 'Open work orders', v: '1', sub: 'WO-1201 · Brazos Diesel Works' },
  ],
  brakes: 'Air leak at chamber · DVIR 06:42 · WO-1201 open',
}
const UNIT_ES: typeof UNIT_EN = {
  title: 'Unidad 402',
  meta: 'Tractor sleeper 2021 · 305,800 mi',
  facts: [
    { k: 'Defectos abiertos', v: '1', sub: 'Frenos · fuga de aire en la cámara' },
    { k: 'Próximo PM', v: 'PM-A', sub: 'en 1,600 mi' },
    { k: 'Último DVIR', v: 'Pre-viaje', sub: '06:42' },
    { k: 'Órdenes abiertas', v: '1', sub: 'WO-1201 · Brazos Diesel Works' },
  ],
  brakes: 'Fuga de aire en la cámara · DVIR 06:42 · WO-1201 abierta',
}
// Copy del sitio (aria y ayuda): se traduce siempre.
const UNIT_SITE_EN = {
  label: 'Unit 402, side view: defect zones',
  brakes: 'air leak at chamber, DVIR 6:42 a.m., WO-1201 open',
  hint: 'Select a zone for details.',
}
const UNIT_SITE_ES: typeof UNIT_SITE_EN = {
  label: 'Unidad 402, vista lateral: zonas de defectos',
  brakes: 'fuga de aire en la cámara, DVIR 6:42 a.m., WO-1201 abierta',
  hint: 'Elige una zona para ver el detalle.',
}

export function UnitProfileMock() {
  const t = useProductUi({ en: UNIT_EN, es: UNIT_ES })
  const site = useCopy({ en: UNIT_SITE_EN, es: UNIT_SITE_ES })
  return (
    <div className="flex h-full flex-col">
      <MockHeader left={t.title} right={t.meta} />
      <div className="grid gap-x-6 gap-y-4 px-4 py-4 @min-[600px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] @min-[600px]:items-center @min-[520px]:px-5 @min-[520px]:py-5">
        {/* El diagrama pone en su raíz el idioma del SITIO (aria, lista espejo, ayuda) aunque
            esté dentro del lang="en" del frame; la tarjeta y la leyenda siguen siendo UI. */}
        <UnitDiagram
          label={site.label}
          hint={site.hint}
          defects={{ brakes: { count: 1, detail: t.brakes, spoken: site.brakes } }}
          className="mx-auto w-full min-w-0 max-w-[460px]"
        />
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line">
          {t.facts.map((f) => (
            <div key={f.k} className="min-w-0 bg-surface px-3 py-2.5 @min-[520px]:px-4 @min-[520px]:py-3">
              <dt className="font-mono text-label uppercase text-faint">{f.k}</dt>
              <dd className="mt-1 font-display text-[15px] font-semibold leading-tight text-ink tnum">{f.v}</dd>
              <dd className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">{f.sub}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
