// El Puente: copy EN/ES del instrumento (spec §10.5–10.8). Textos exactos del spec; lo que el
// spec no da está marcado "(WP1)". La UI de producto (WO, pills) va en PRODUCT_* (inglés mientras
// FLAGS.productUiEs sea false; el ES ya está listo para cuando se active).
import type { Bilingual } from '../../components/i18n'
import { fmtTemp } from '../../lib/format'
import { OPERATOR_ACTION } from './model.ts'
import type { AlarmKind, Sev } from './model.ts'

const one = (n: number) => Math.abs(Math.round(n * 10) / 10).toFixed(1)
/** Cierra la oración sin duplicar el punto de "a.m." / "p.m.". */
const dot = (s: string) => (s.endsWith('.') ? s : `${s}.`)

const EN = {
  srTitle: 'Interactive demo: a reefer fault opens a work order',
  // Cabecera
  demo: 'Interactive demo',
  unitLine: 'CI2244 · Reefer trailer · Pre-cooling in Yard 2',
  demoTag: 'Demo data · time compressed',
  clockLabel: 'Simulated time', // (WP1) nombre accesible del reloj
  // COLD CHAIN
  coldEyebrow: 'Cold chain · return air vs setpoint',
  legendReturn: 'Return air',
  legendSupply: 'Supply',
  legendSetpoint: 'Setpoint 34.0°F',
  legendAlarm: 'Alarm +8°F',
  doorClosed: 'Door closed',
  doorOpen: 'Door open', // (WP1)
  fuel: (pct: string) => `Fuel ${pct}`,
  mode: 'Continuous',
  alarmLine: 'ALARM +8°F',
  axis: ['−6h', '−4h', '−2h', 'now'],
  axisCompact: ['−2h', '−1h', 'now'],
  chartTitle: 'Reefer CI2244 return air, last 6 hours, demo data', // (WP1)
  chartTitleCompact: 'Reefer CI2244 return air, last 2 hours, demo data', // (WP1)
  chartDesc: (ret: number, d: number, alarmSince: string | null, warming: boolean) =>
    `Return air ${fmtTemp(ret)}, ${one(d)}° ${d < 0 ? 'under' : 'over'} setpoint. ` +
    (alarmSince ? `Alarm active since ${dot(alarmSince)}` : warming ? 'Warming, alarm at 42.0°F.' : 'In range.'),
  delta: (d: number) => (d < 0 ? `${one(d)}° under setpoint` : `+${one(d)}° over setpoint`),
  rangeLabel: 'Return air',
  valueText: (ret: number, d: number) =>
    `Return air ${fmtTemp(ret)}, ${one(d)}° ${d < 0 ? 'under' : 'over'} setpoint, alarm at 42.0°F`,
  lower: 'Lower return air 5 degrees',
  raise: 'Raise return air 5 degrees',
  viewTable: 'View as table',
  viewChart: 'View as chart', // (WP1)
  tableCaption: 'Reefer CI2244 · last 6 hours · demo data',
  tableCols: ['Time', 'Return °F', 'Supply °F', 'Setpoint °F', 'State'],
  now: 'now',
  states: { 'in-range': 'In range', warming: 'Warming', alarm: 'Alarm' }, // (WP1)
  chip: (time: string) => `Temp deviation · sev 3 · ${time}`,
  breakIt: 'Break it:',
  scenarios: { compressor: 'Compressor fails', door: 'Door left open', fuel: 'Fuel runs low' },
  // BRIDGE
  bridgeEyebrow: 'Bridge',
  ruleTitle: 'Reefer fault → work order',
  ruleOn: 'On',
  ruleOff: 'Off',
  severity: 'Severity ≥',
  severityGroup: 'Minimum severity', // (WP1) nombre del radiogroup
  levels: { 1: 'Info', 2: 'Check', 3: 'Urgent' } as Record<Sev, string>,
  shipsOff: 'Ships off. You turn it on.',
  nextAlarm: 'Applies to the next alarm.',
  noDup: 'No duplicates · unit + fault',
  cycle: '≤ 60 s · one alert cycle',
  logLabel: 'Rule log', // (WP1)
  flashMatch: (sev: Sev, min: Sev) => `MATCH · ${sev} ≥ ${min}`,
  flashBelow: (sev: Sev, min: Sev) => `LOGGED · ${sev} < ${min}`,
  flashRuleOff: 'RULE OFF',
  flashDup: 'ALREADY ON THE BOARD',
  logAlarm: (kind: AlarmKind, sev: Sev) => `ALARM · ${FAULT_LOG.en[kind]} · sev ${sev}`,
  logMatch: (sev: Sev, min: Sev, wo: string) => `MATCH ${sev} ≥ ${min} → ${wo}`,
  logBelow: (sev: Sev, min: Sev) => `LOGGED · ${sev} < ${min} · no work order`,
  logRuleOff: 'RULE OFF · logged, no work order',
  logDup: (wo: string) => `ALREADY ON THE BOARD · ${wo}`,
  logCleared: 'ALARM CLEARED',
  logAssigned: 'ASSIGNED · L. Cordero · Bay 3',
  logStarted: 'IN PROGRESS',
  logCompleted: 'COMPLETED',
  // SHOP
  shopEyebrow: 'Shop · Terminal 2 board',
  steps: ['Open', 'Assigned', 'In progress', 'Completed'],
  stepsLabel: 'Work order status', // (WP1)
  empty: 'A work order will open here.',
  actSchedule: 'Schedule it',
  actStart: 'Start the job',
  actComplete: 'Complete',
  actDone: 'Completed', // (WP1) el botón se queda (el foco no se pierde)
  hint: 'Your turn — schedule it →',
  alsoOpen: 'Also open:',
  more: (n: number) => `+${n} more`,
  loopClosed: (mss: string) => `Loop closed in ${mss}. Fields typed by hand: 0.`,
  goesCold: 'The 6:00 a.m. load goes out cold.',
  again: 'Run it again',
  reset: 'Reset demo',
  simNote: 'Simulation — nothing is sent.',
  dismiss: 'Dismiss', // (WP1)
  translated: (en: string) => `(translated for this page: ${en})`,
  hallOpened: 'Opened itself · ≤ 60 s',
  hallClosed: 'Loop closed · 0 fields re-typed',
  // Toasts
  toastDup: (wo: string) => `Same unit, same fault: ${wo} is already on the board. No duplicate.`,
  toastCleared: (time: string, wo: string) => `Alarm cleared at ${dot(time)} ${wo} stays open until your shop closes it.`,
  toastBelow: (kind: AlarmKind, sev: Sev, min: Sev) =>
    `${FAULT_NAME.en[kind]} · sev ${sev} is below your minimum (${min}). Logged, no work order.`,
  toastRuleOff: 'Rule is off: the alarm is logged and no work order opens.',
  // Anuncios aria-live (eventos, nunca valores por frame)
  annAlarm: (kind: AlarmKind, sev: Sev) =>
    kind === 'temp_deviation'
      ? `Reefer CI2244: temperature deviation alarm, severity ${sev}.`
      : `Reefer CI2244: ${FAULT_LOG.en[kind]}, severity ${sev}.`,
  annOpened: (wo: string, high: boolean) => `Work order ${wo} opened automatically, priority ${high ? 'high' : 'normal'}.`,
  annCleared: (time: string) => `Alarm cleared at ${dot(time)}`,
  annAssigned: (wo: string, time: string) => `${wo} assigned to L. Cordero, Bay 3, scheduled for ${dot(time)}`,
  annStarted: (wo: string) => `${wo} in progress.`,
  annCompleted: (wo: string) => `${wo} completed.`,
}

export type BridgeCopy = typeof EN

const ES: BridgeCopy = {
  srTitle: 'Demo interactiva: una falla de reefer abre una orden de trabajo',
  demo: 'Demo interactiva',
  unitLine: 'CI2244 · Caja refrigerada · Pre-enfriando en el patio 2',
  demoTag: 'Datos de demo · tiempo comprimido',
  clockLabel: 'Hora simulada',
  coldEyebrow: 'Cadena de frío · aire de retorno vs setpoint',
  legendReturn: 'Aire de retorno',
  legendSupply: 'Suministro',
  legendSetpoint: 'Setpoint 34.0°F',
  legendAlarm: 'Alarma +8°F',
  doorClosed: 'Puerta cerrada',
  doorOpen: 'Puerta abierta',
  fuel: (pct: string) => `Diésel ${pct}`,
  mode: 'Continuo',
  alarmLine: 'ALARMA +8°F',
  axis: ['−6h', '−4h', '−2h', 'ahora'],
  axisCompact: ['−2h', '−1h', 'ahora'],
  chartTitle: 'Aire de retorno del reefer CI2244, últimas 6 horas, datos de demo',
  chartTitleCompact: 'Aire de retorno del reefer CI2244, últimas 2 horas, datos de demo',
  chartDesc: (ret: number, d: number, alarmSince: string | null, warming: boolean) =>
    `Aire de retorno ${fmtTemp(ret)}, ${one(d)}° ${d < 0 ? 'bajo el' : 'sobre el'} setpoint. ` +
    (alarmSince ? `Alarma activa desde las ${dot(alarmSince)}` : warming ? 'Calentándose, alarma en 42.0°F.' : 'En rango.'),
  delta: (d: number) => (d < 0 ? `${one(d)}° bajo el setpoint` : `+${one(d)}° sobre el setpoint`),
  rangeLabel: 'Aire de retorno',
  valueText: (ret: number, d: number) =>
    `Aire de retorno ${fmtTemp(ret)}, ${one(d)}° ${d < 0 ? 'bajo el' : 'sobre el'} setpoint, alarma en 42.0°F`,
  lower: 'Bajar el aire de retorno 5 grados',
  raise: 'Subir el aire de retorno 5 grados',
  viewTable: 'Ver como tabla',
  viewChart: 'Ver como gráfico',
  tableCaption: 'Reefer CI2244 · últimas 6 horas · datos de demo',
  tableCols: ['Hora', 'Retorno °F', 'Suministro °F', 'Setpoint °F', 'Estado'],
  now: 'ahora',
  states: { 'in-range': 'En rango', warming: 'Calentándose', alarm: 'Alarma' },
  chip: (time: string) => `Desvío de temp. · sev 3 · ${time}`,
  breakIt: 'Rómpelo:',
  scenarios: { compressor: 'Falla el compresor', door: 'Puerta abierta', fuel: 'Poco combustible' },
  bridgeEyebrow: 'El puente',
  ruleTitle: 'Falla de reefer → orden de trabajo',
  ruleOn: 'Activada',
  ruleOff: 'Apagada',
  severity: 'Severidad ≥',
  severityGroup: 'Severidad mínima',
  levels: { 1: 'Info', 2: 'Revisar', 3: 'Urgente' },
  shipsOff: 'Viene apagada. Tú la activas.',
  nextAlarm: 'Aplica a la próxima alarma.',
  noDup: 'Sin duplicados · unidad + falla',
  cycle: '≤ 60 s · un ciclo de alertas',
  logLabel: 'Registro de la regla',
  flashMatch: (sev: Sev, min: Sev) => `COINCIDE · ${sev} ≥ ${min}`,
  flashBelow: (sev: Sev, min: Sev) => `REGISTRADA · ${sev} < ${min}`,
  flashRuleOff: 'REGLA APAGADA',
  flashDup: 'YA EN EL TABLERO',
  logAlarm: (kind: AlarmKind, sev: Sev) => `ALARMA · ${FAULT_LOG.es[kind]} · sev ${sev}`,
  logMatch: (sev: Sev, min: Sev, wo: string) => `COINCIDE ${sev} ≥ ${min} → ${wo}`,
  logBelow: (sev: Sev, min: Sev) => `REGISTRADA · ${sev} < ${min} · sin orden`,
  logRuleOff: 'REGLA APAGADA · registrada, sin orden',
  logDup: (wo: string) => `YA EN EL TABLERO · ${wo}`,
  logCleared: 'ALARMA DESPEJADA',
  logAssigned: 'ASIGNADA · L. Cordero · Bahía 3',
  logStarted: 'EN PROCESO',
  logCompleted: 'COMPLETADA',
  shopEyebrow: 'Taller · Tablero terminal 2',
  steps: ['Abierta', 'Asignada', 'En proceso', 'Completada'],
  stepsLabel: 'Estado de la orden de trabajo',
  empty: 'Aquí se va a abrir una orden de trabajo.',
  actSchedule: 'Agendarla',
  actStart: 'Empezar el trabajo',
  actComplete: 'Completar',
  actDone: 'Completada',
  hint: 'Te toca: agéndala →',
  alsoOpen: 'También abiertas:',
  more: (n: number) => `+${n} más`,
  loopClosed: (mss: string) => `Ciclo cerrado en ${mss}. Campos escritos a mano: 0.`,
  goesCold: 'La carga de las 6:00 a.m. sale fría.',
  again: 'Repetirlo',
  reset: 'Reiniciar demo',
  simNote: 'Simulación: no se envía nada.',
  dismiss: 'Cerrar',
  translated: (en: string) => `(traducida para esta página: ${en})`,
  hallOpened: 'Se abrió sola · ≤ 60 s',
  hallClosed: 'Ciclo cerrado · 0 campos reescritos',
  toastDup: (wo: string) => `Misma unidad, misma falla: la ${wo} ya está en el tablero. No se duplica.`,
  toastCleared: (time: string, wo: string) =>
    `Alarma despejada a las ${dot(time)} La ${wo} sigue abierta hasta que tu taller la cierre.`,
  toastBelow: (kind: AlarmKind, sev: Sev, min: Sev) =>
    `${FAULT_NAME.es[kind]} · sev ${sev} está debajo de tu mínimo (${min}). Registrada, sin orden.`,
  toastRuleOff: 'La regla está apagada: la alarma se registra y no se abre orden.',
  annAlarm: (kind: AlarmKind, sev: Sev) =>
    kind === 'temp_deviation'
      ? `Reefer CI2244: alarma por desvío de temperatura, severidad ${sev}.`
      : `Reefer CI2244: ${FAULT_LOG.es[kind]}, severidad ${sev}.`,
  annOpened: (wo: string, high: boolean) => `Se abrió sola la orden ${wo}, prioridad ${high ? 'alta' : 'normal'}.`,
  annCleared: (time: string) => `Alarma despejada a las ${dot(time)}`,
  annAssigned: (wo: string, time: string) => `La ${wo} quedó asignada a L. Cordero, bahía 3, agendada para las ${dot(time)}`,
  annStarted: (wo: string) => `La ${wo} está en proceso.`,
  annCompleted: (wo: string) => `La ${wo} quedó completada.`,
}

/** Nombre de la alarma en toasts y filas "Also open" (§10.6.6). */
export const FAULT_NAME: Bilingual<Record<AlarmKind, string>> = {
  en: { temp_deviation: 'Temp deviation', door_open: 'Door open while cooling', fuel_low: 'Fuel level low' },
  es: { temp_deviation: 'Desvío de temperatura', door_open: 'Puerta abierta con frío', fuel_low: 'Combustible bajo' },
}
/** Nombre de la alarma dentro de una línea de log (§10.6.7). */
export const FAULT_LOG: Bilingual<Record<AlarmKind, string>> = {
  en: { temp_deviation: 'temp deviation', door_open: 'door open while cooling', fuel_low: 'fuel level low' },
  es: { temp_deviation: 'desvío de temp.', door_open: 'puerta abierta con frío', fuel_low: 'combustible bajo' },
}

export const COPY: Bilingual<BridgeCopy> = { en: EN, es: ES }

// ---------- UI de producto (la WO). lang="en" en /es mientras FLAGS.productUiEs sea false ----------
const PRODUCT_EN = {
  unit: 'Unit',
  fault: 'Fault',
  snapshot: 'Snapshot',
  action: 'Operator action',
  opened: 'Opened',
  assigned: 'Assigned', // (WP1)
  unitValue: 'CI2244 · reefer trailer',
  faultValue: (kind: AlarmKind, sev: Sev) => `${FAULT_NAME.en[kind]} · sev ${sev}`,
  snapshotValue: (set: number, ret: number) => `set ${fmtTemp(set)} · return ${fmtTemp(ret)} · mode Continuous`,
  actionValue: OPERATOR_ACTION,
  openedValue: (time: string) => `${time} · by Rigsmith`,
  assignedValue: (time: string) => `L. Cordero · Bay 3 · ${time}`,
  footer: 'Opened by Rigsmith · typed by nobody',
  pillReefer: 'FROM REEFER FAULT',
  pillHigh: 'HIGH',
  pillNormal: 'NORMAL',
  techNote: 'Tech note · L. Cordero', // (WP1)
}
export type ProductCopy = typeof PRODUCT_EN
const PRODUCT_ES: ProductCopy = {
  unit: 'Unidad',
  fault: 'Falla',
  snapshot: 'Lecturas',
  action: 'Acción del operador',
  opened: 'Abierta',
  assigned: 'Asignada',
  unitValue: 'CI2244 · caja refrigerada',
  faultValue: (kind: AlarmKind, sev: Sev) => `${FAULT_NAME.es[kind]} · sev ${sev}`,
  snapshotValue: (set: number, ret: number) => `set ${fmtTemp(set)} · retorno ${fmtTemp(ret)} · modo Continuo`,
  actionValue: {
    temp_deviation: 'Revisar la unidad de inmediato',
    door_open: 'Cerrar la puerta',
    fuel_low: 'Puede seguir operando',
  },
  openedValue: (time: string) => `${time} · por Rigsmith`,
  assignedValue: (time: string) => `L. Cordero · Bahía 3 · ${time}`,
  footer: 'La abrió Rigsmith · nadie tecleó nada',
  pillReefer: 'POR FALLA DE REEFER',
  pillHigh: 'ALTA',
  pillNormal: 'NORMAL',
  techNote: 'Nota del técnico · L. Cordero',
}
export const PRODUCT: Bilingual<ProductCopy> = { en: PRODUCT_EN, es: PRODUCT_ES }

/** Nota del técnico: se muestra tal como la escribió (español, lang="es"); en EN va la traducción debajo. */
export const TECH_NOTE: Record<AlarmKind, { es: string; en: string }> = {
  temp_deviation: {
    es: 'Se cambió la bobina del clutch del compresor. La unidad ya baja temperatura; se reanudó el pre-enfriado.',
    en: 'Replaced the compressor clutch coil. Unit is pulling down; pre-cool resumed.',
  },
  door_open: {
    es: 'Se ajustó el sensor de la puerta trasera y se revisó el sello.',
    en: 'Adjusted the rear door sensor and checked the seal.',
  },
  fuel_low: { es: 'Se cargó diésel al reefer.', en: 'Fueled the reefer.' },
}
