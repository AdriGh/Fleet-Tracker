// El Puente (spec §10.3–10.5): tipos, constantes, línea base, escenarios y guion.
// PURO: sin React ni DOM (lo importan reducer.ts y reducer.test.ts bajo node:test).
// Réplica de backend/app/core/reefer_wo.py + alerts.py (LOOP_SECONDS = 60):
// regla reefer_fault_wo, min_severity 2, prioridad high si sev ≥ 3, dedup por unidad + código
// mientras haya WO en open/assigned/in_progress/completed (§3).

export const SETPOINT = 34.0 // °F (pre-enfriado para producto)
export const ALARM_DEV = 8 // alarma derivada temp_deviation (default de los adapters OEM)
export const CLEAR_DEV = 7 // histéresis: se despeja ≤ setpoint+7 (41.0 °F)
export const WARM_DEV = 4 // "calentándose" > setpoint+4 (38.0 °F)
export const RANGE = [30, 56] as const // dominio del control
export const Y_DOMAIN = [26, 58] as const
export const SAMPLE_SEC = 120 // una muestra cada 2 min sim
export const WINDOW_SEC = 6 * 3600 // 6 h (2 h en mobile)
export const WINDOW_SEC_COMPACT = 2 * 3600
export const T0 = 7500 // 02:05:00 en segundos sim

export const ALARM_AT = SETPOINT + ALARM_DEV // 42.0
export const CLEAR_AT = SETPOINT + CLEAR_DEV // 41.0
export const WARM_AT = SETPOINT + WARM_DEV // 38.0
export const RET_START = 34.4 // retorno del cuadro inicial
export const RET_FINAL = 48.6 // retorno del cuadro final
export const CYCLE_SEC = 45 // lo que avanza el reloj sim en un ciclo de alertas del demo
export const FUEL_LOW = 20 // % (debajo: alarma "Fuel level low")
export const FUEL_START = 62
export const UNIT = 'CI2244'

export type Sev = 1 | 2 | 3
export type AlarmKind = 'temp_deviation' | 'door_open' | 'fuel_low'
export const ALARM_SEV: Record<AlarmKind, Sev> = { temp_deviation: 3, door_open: 2, fuel_low: 1 }
// UI de producto (inglés mientras FLAGS.productUiEs sea false); el par ES vive en copy.ts.
export const OPERATOR_ACTION: Record<AlarmKind, string> = {
  temp_deviation: 'Check reefer unit immediately',
  door_open: 'Close door',
  fuel_low: 'OK to run',
}
export type WoStatus = 'open' | 'assigned' | 'in_progress' | 'completed'
export const WO_STEPS: readonly WoStatus[] = ['open', 'assigned', 'in_progress', 'completed']
/** Estados "vivos" para el dedup de reefer_wo.py (_OPEN_STATUSES). */
export const OPEN_STATUSES: readonly WoStatus[] = ['open', 'assigned', 'in_progress', 'completed']
export type ScenarioId = 'compressor' | 'door' | 'fuel'

// Ciclo de vida de la WO en el tablero (reloj sim): agendada 3:30 a.m., completada 4:52 a.m.
export const SCHEDULE_ADD = 360 // agendar toma 6 min
export const SCHEDULED_FOR = 12600 // 3:30 a.m.
export const COMPLETED_AT = 17520 // 4:52 a.m.
export const JOB_SEC = COMPLETED_AT - SCHEDULED_FOR // 82 min de trabajo

// Línea base determinista (como core/reefer.py: ciclo de frío).
export const baseline = (t: number) => SETPOINT + 0.4 + 1.2 * Math.sin((t / 900) * Math.PI)
export const supplyOf = (ret: number, t: number) => ret - (1.5 + 0.9 * Math.abs(Math.sin((t / 900) * Math.PI)))

// ---------- Estado y acciones (§10.4) ----------
export interface Alarm {
  kind: AlarmKind
  severity: Sev
  raisedAt: number
  active: boolean
}
export interface WorkOrder {
  id: string
  kind: AlarmKind
  severity: Sev
  priority: 'high' | 'normal'
  status: WoStatus
  openedAt: number
  snapshot: { setpoint: number; ret: number; mode: 'Continuous' }
  assignedTo?: 'L. Cordero'
  bay?: 'Bay 3'
  scheduledFor?: number
  startedAt?: number
  completedAt?: number
}
export type LogKind =
  | 'alarm'
  | 'match'
  | 'below'
  | 'rule-off'
  | 'duplicate'
  | 'cleared'
  | 'assigned'
  | 'started'
  | 'completed'
export interface LogEntry {
  id: number
  at: number
  kind: LogKind
  alarm?: AlarmKind
  sev?: Sev
  min?: Sev
  wo?: string
}
// Extensión: `alarm` (nombre de la alarma en el toast "below") e `id` (= id del log que lo creó).
export type Toast = {
  kind: 'duplicate' | 'cleared-open' | 'below' | 'rule-off'
  wo?: string
  sev?: Sev
  min?: Sev
  at?: number
  alarm?: AlarmKind
  id: number
} | null
export type Phase = 'idle' | 'autoplay' | 'scenario' | 'free'
export interface BridgeState {
  clock: number
  ret: number
  door: 'closed' | 'open'
  fuel: number
  ruleOn: boolean
  minSev: Sev
  alarms: Alarm[]
  pending: AlarmKind[]
  wos: WorkOrder[]
  activeWo: string | null
  nextWoNum: number
  log: LogEntry[]
  toast: Toast
  phase: Phase
  loopClosedAt: number | null // epoch ms real del primer completado (para "Loop closed in m:ss")
  sessionStart: number | null // epoch ms real del fin del autoplay o primer input
  seq: number // extensión: contador monótono para ids de log/toast (sobrevive a RESET)
}
export type BridgeAction =
  | { type: 'SET_RETURN'; value: number }
  | { type: 'ADVANCE_CLOCK'; seconds: number }
  | { type: 'RAISE'; kind: 'door_open' | 'fuel_low' }
  | { type: 'ALERT_CYCLE' }
  | { type: 'SET_DOOR'; door: 'open' | 'closed' }
  | { type: 'SET_FUEL'; value: number }
  | { type: 'SET_RULE'; on: boolean }
  | { type: 'SET_MIN_SEV'; value: Sev }
  | { type: 'ADVANCE_WO'; id: string; now: number }
  | { type: 'SELECT_WO'; id: string }
  | { type: 'DISMISS_TOAST' }
  | { type: 'PHASE'; phase: Phase; now?: number }
  | { type: 'RESET'; mode: 'initial' | 'final' }

/** Estado del retorno: in-range (≤ +4) / warming (+4…+8) / alarm (≥ +8 o alarma activa). */
export type RetState = 'in-range' | 'warming' | 'alarm'
export function retState(ret: number, alarmActive: boolean): RetState {
  if (alarmActive || ret >= ALARM_AT) return 'alarm'
  if (ret > WARM_AT) return 'warming'
  return 'in-range'
}

// ---------- Guion del autoplay (§10.5, ms reales desde el arranque) ----------
export const AP = {
  cross: 1800, // cruza 42.0 → alarma (02:14:07)
  bead: 1900, // bead por el conduit (600 ms)
  flash: 2200, // la regla destella "MATCH · 3 ≥ 2"
  cycle: 2500, // ALERT_CYCLE → WO-2041 (02:14:52)
  hallmark: 3100, // sello + stepper en Open
  end: 4300, // PHASE free + hint
} as const
export const AP_CLOCK = { at1700: 8010, cross: 8047, cycle: 8092, end: 8280 } as const

const easeIn = (p: number) => p * p * p
const easeOut = (p: number) => 1 - (1 - p) ** 3
export const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2)
const clamp01 = (p: number) => (p < 0 ? 0 : p > 1 ? 1 : p)

/** Reloj sim y retorno del autoplay en el ms `ms` (0…4300). El salto 8047→8092 a los 2500 ms es el ALERT_CYCLE. */
export function autoplayFrame(ms: number): { clock: number; ret: number } {
  let clock: number
  if (ms <= 1700) clock = T0 + (AP_CLOCK.at1700 - T0) * clamp01(ms / 1700)
  else if (ms <= AP.cross) clock = AP_CLOCK.at1700 + (AP_CLOCK.cross - AP_CLOCK.at1700) * ((ms - 1700) / 100)
  else if (ms < AP.cycle) clock = AP_CLOCK.cross
  else clock = AP_CLOCK.cycle + (AP_CLOCK.end - AP_CLOCK.cycle) * clamp01((ms - AP.cycle) / (AP.end - AP.cycle))
  let ret: number
  if (ms <= 1700) ret = RET_START + 7 * easeIn(clamp01(ms / 1700))
  else if (ms <= AP.cross) ret = 41.4 + 0.6 * ((ms - 1700) / 100)
  else if (ms <= AP.bead) ret = ALARM_AT + 0.6 * ((ms - AP.cross) / 100)
  else ret = 42.6 + (RET_FINAL - 42.6) * easeOut(clamp01((ms - AP.bead) / (AP.end - AP.bead)))
  return { clock, ret }
}

// ---------- Reloj sim de los guiones "Break it" y de la devolución a banda ----------
/** Parada del reloj de un guion: [ms del guion, reloj sim al llegar]. */
export type ClockStop = readonly [ms: number, clock: number]

/**
 * Un paso del reloj sim de un guion, de `from` a `to` ms: avanza hacia la próxima parada en
 * proporción al tiempo que le queda (llega exacto a cada parada) y nunca retrocede. Mientras hay
 * un ciclo de alertas armado el driver NO llama a esta función (el reloj espera, como en el
 * autoplay); el ciclo suma sus 45 s y el paso siguiente recupera hasta la parada sin saltos.
 * Así toda WO / "LOGGED" / duplicado queda exactamente un ciclo (45 s ≤ 60 s) después de su alarma.
 */
export function stepClock(cur: number, stops: ReadonlyArray<ClockStop>, from: number, to: number): number {
  let c = cur
  let t = from
  for (const [at, target] of stops) {
    if (at <= t) continue
    if (to < at) return target > c ? c + ((target - c) * (to - t)) / (at - t) : c
    if (target > c) c = target
    t = at
  }
  return c
}

// ---------- Muestras del gráfico (historia determinista) ----------
export type Sample = { t: number; v: number }

/** Historia previa a T0: línea base que se funde suave con el retorno inicial (34.4) en los últimos 15 min. */
export function historyValue(t: number): number {
  const blend = clamp01((t - (T0 - 900)) / 900)
  const s = blend * blend * (3 - 2 * blend)
  return baseline(t) + (RET_START - baseline(T0)) * s
}

/** Muestras (múltiplos de SAMPLE_SEC) de la ventana de 6 h que termina en `clock` para el cuadro pedido. */
export function buildHistory(mode: 'initial' | 'final'): Sample[] {
  const out: Sample[] = []
  const from = Math.floor((T0 - WINDOW_SEC) / SAMPLE_SEC) * SAMPLE_SEC - SAMPLE_SEC
  for (let t = from; t <= T0; t += SAMPLE_SEC) out.push({ t, v: historyValue(t) })
  if (mode === 'final') {
    // Rampa del guion entre T0 y el cruce, muestreada como la grabaría el reefer.
    for (let ms = 0; ms <= AP.cycle; ms += 10) {
      const f = autoplayFrame(ms)
      const last = out[out.length - 1].t
      if (f.clock >= last + SAMPLE_SEC) out.push({ t: last + SAMPLE_SEC, v: f.ret })
    }
  }
  return out
}

/** Reloj sim → "02:14:07" (log mono, 24 h). */
export function logTime(t: number): string {
  const d = 86400
  const s = ((Math.floor(t) % d) + d) % d
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}

/** ms → "m:ss" (cierre "Loop closed in 0:48"). */
export function fmtElapsed(msElapsed: number): string {
  const s = Math.max(0, Math.round(msElapsed / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
