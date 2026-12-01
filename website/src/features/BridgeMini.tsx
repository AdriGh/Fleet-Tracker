// BridgeMini (spec §11.1, área `reefer-wo`): el Puente del hero en versión ESTÁTICA y
// compacta. Fila de alarma CI2244 → regla "sev 3 ≥ 2" (un ciclo de alertas, ≤ 60 s) →
// WO-2041 con Pill reefer en una ForgeCard fría (sin calor: nada se mueve acá).
// El demo interactivo vive en el Home (#reefer-bridge); el área linkea allá.
// UI de producto (fila de alarma y WO) en inglés con lang="en" en /es (FLAGS.productUiEs);
// los rótulos de las 3 etapas y la regla son copy del sitio (los del hero, §10.7).
// Rojo: la alarma y la WO quedan pegadas en una sola figura (una zona: el puente).
import { ForgeCard } from '../components/forge'
import { useCopy } from '../components/i18n'
import { Pill } from '../home/instrument'
import { fmtDelta, fmtTemp } from '../lib/format'
import { eyebrow, plate } from '../ui'
import { useProductLang, useProductUi } from './productUi'

const SETPOINT = 34.0
const RETURN = 48.6

const SITE_EN = {
  cold: 'Cold chain',
  bridge: 'Bridge',
  shop: 'Shop',
  rule: 'Reefer fault → work order',
  cycle: '≤ 60 s · one alert cycle',
}
const SITE_ES: typeof SITE_EN = {
  cold: 'Cadena de frío',
  bridge: 'El puente',
  shop: 'Taller',
  rule: 'Falla de reefer → orden de trabajo',
  cycle: '≤ 60 s · un ciclo de alertas',
}

// UI de producto (strings ES listos para FLAGS.productUiEs, §10.7).
const UI_EN = {
  unit: 'CI2244 · reefer trailer',
  fault: 'Temp deviation · sev 3',
  over: 'over setpoint',
  set: 'set',
  alarm: 'ALARM',
  reefer: 'FROM REEFER FAULT',
  rows: [
    ['Unit', 'CI2244 · reefer trailer'],
    ['Fault', 'Temp deviation · sev 3'],
    ['Snapshot', 'set 34.0°F · return 48.6°F · mode Continuous'],
    ['Operator action', 'Check reefer unit immediately'],
    ['Opened', '2:14:52 a.m. · by Rigsmith'],
  ],
  foot: 'Opened by Rigsmith · typed by nobody',
}
const UI_ES: typeof UI_EN = {
  unit: 'CI2244 · caja refrigerada',
  fault: 'Desvío de temperatura · sev 3',
  over: 'sobre el setpoint',
  set: 'set',
  alarm: 'ALARMA',
  reefer: 'POR FALLA DE REEFER',
  rows: [
    ['Unidad', 'CI2244 · caja refrigerada'],
    ['Falla', 'Desvío de temperatura · sev 3'],
    ['Lecturas', 'set 34.0°F · retorno 48.6°F · modo Continuo'],
    ['Acción del operador', 'Revisar la unidad de inmediato'],
    ['Abierta', '2:14:52 a.m. · por Rigsmith'],
  ],
  foot: 'La abrió Rigsmith · nadie tecleó nada',
}

const STAGE = `${eyebrow} flex items-center gap-2`

export function BridgeMini() {
  const site = useCopy({ en: SITE_EN, es: SITE_ES })
  const ui = useProductUi({ en: UI_EN, es: UI_ES })
  const productLang = useProductLang()

  return (
    <div className={`${plate} p-4 shadow-stage sm:p-6`}>
      {/* 1 · Cadena de frío: la alarma */}
      <p className={STAGE}>
        <span aria-hidden="true" className="font-mono text-faint">01</span>
        {site.cold}
      </p>
      <div lang={productLang} className="mt-2.5 rounded-[12px] border border-line-strong bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <p className="font-mono text-[12.5px] font-medium text-ink">{ui.unit}</p>
          <div className="flex flex-none items-center gap-2">
            <span className="font-display text-[22px] font-semibold leading-none text-brand-deep tnum">{fmtTemp(RETURN)}</span>
            <Pill kind="alarm">{ui.alarm}</Pill>
          </div>
        </div>
        <p className="mt-1.5 font-mono text-[11px] text-muted tnum">
          {ui.set} {fmtTemp(SETPOINT)} · {fmtDelta(RETURN - SETPOINT)} {ui.over}
        </p>
        <p className="mt-1.5 text-ui text-ink-2">{ui.fault}</p>
      </div>

      {/* 2 · El puente: la regla (cable de acero con flecha hacia la WO) */}
      <div className="relative ml-[22px] border-l border-control pb-5 pl-5 pt-4">
        <p className={STAGE}>
          <span aria-hidden="true" className="font-mono text-faint">02</span>
          {site.bridge}
        </p>
        <p className="mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] border border-ink bg-surface px-3 py-1.5 text-ui font-semibold text-ink">
          <span>{site.rule}</span>
          <span className="font-mono text-[11px] font-medium text-ink-2 tnum">sev 3 ≥ 2</span>
        </p>
        <p className="mt-2 font-mono text-[11px] text-faint tnum">{site.cycle}</p>
        <span
          aria-hidden="true"
          className="absolute -bottom-px -left-[5px] h-0 w-0 border-x-[4.5px] border-t-[6px] border-x-transparent border-t-control"
        />
      </div>

      {/* 3 · Taller: la WO que se abrió sola (fría: sin calor en la versión estática) */}
      <p className={`${STAGE} mt-1.5`}>
        <span aria-hidden="true" className="font-mono text-faint">03</span>
        {site.shop}
      </p>
      <ForgeCard as="article" lang={productLang} className="mt-2.5 p-4" aria-label="WO-2041">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-[18px] font-semibold leading-none text-ink">WO-2041</span>
          <Pill kind="reefer">{ui.reefer}</Pill>
        </div>
        {/* Misma tipografía que su gemela del hero (ShopBoard): labels de dato mono en
            mayúsculas sobre la línea base del valor, y el pie en minúsculas (§10.7). */}
        <dl className="mt-3 grid grid-cols-[minmax(96px,auto)_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-ui">
          {ui.rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-label uppercase text-faint">{k}</dt>
              <dd className="min-w-0 text-ink tnum">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 border-t border-line pt-2.5 font-mono text-label text-faint">{ui.foot}</p>
      </ForgeCard>
    </div>
  )
}

export default BridgeMini
