// El Puente · columna BRIDGE (spec §10.6.4, §10.6.7, §10.7): la regla real "Reefer fault → work
// order" (switch, severidad mínima, captions), el dedup, la cota "≤ 60 s · un ciclo de alertas"
// y el log. En cada ciclo de alertas la tarjeta destella su veredicto (anillo ink 220 ms).
import { useEffect, useId, useRef } from 'react'
import { m } from 'motion/react'
import { DimensionLine } from '../../components/DimensionLine'
import { Segmented } from '../../components/Segmented'
import { cssEase, EASE } from '../../lib/motion'
import { eyebrow } from '../../ui'
import { logTime, type LogEntry, type Sev } from './model.ts'
import type { BridgeCopy } from './copy'
import type { Bridge } from './useBridge'

function logLine(t: BridgeCopy, e: LogEntry): string {
  switch (e.kind) {
    case 'alarm':
      return t.logAlarm(e.alarm!, e.sev!)
    case 'match':
      return t.logMatch(e.sev!, e.min!, e.wo!)
    case 'below':
      return t.logBelow(e.sev!, e.min!)
    case 'rule-off':
      return t.logRuleOff
    case 'duplicate':
      return t.logDup(e.wo!)
    case 'cleared':
      return t.logCleared
    case 'assigned':
      return t.logAssigned
    case 'started':
      return t.logStarted
    case 'completed':
      return t.logCompleted
  }
}

const LOG_TONE: Record<LogEntry['kind'], string> = {
  alarm: 'text-ink',
  match: 'font-semibold text-ink',
  below: 'text-muted',
  'rule-off': 'text-muted',
  duplicate: 'text-muted',
  cleared: 'text-ok-ink',
  assigned: 'text-ink-2',
  started: 'text-ink-2',
  completed: 'text-ok-ink',
}

const SEVS: Sev[] = [1, 2, 3]

export function BridgeRule({ bridge }: { bridge: Bridge }) {
  const { state, t, act, compact, reduced } = bridge
  const titleId = useId()
  const ring = useRef<HTMLSpanElement>(null)
  const verdict = useRef<HTMLSpanElement>(null)

  // Veredicto del ciclo: anillo ink 220 ms + sello mono "MATCH · 3 ≥ 2" (WAAPI: sin renders).
  useEffect(
    () =>
      bridge.bus.on((e) => {
        if (e.type === 'reset') {
          ring.current?.getAnimations().forEach((a) => a.cancel())
          verdict.current?.getAnimations().forEach((a) => a.cancel())
          return
        }
        if (e.type !== 'flash' || !ring.current || !verdict.current) return
        verdict.current.textContent = e.text
        ring.current.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], {
          duration: 220,
          easing: 'linear',
        })
        verdict.current.animate(
          [
            { opacity: 0, transform: 'translateY(-4px)' },
            { opacity: 1, transform: 'translateY(0)', offset: 0.12 },
            { opacity: 1, transform: 'translateY(0)', offset: 0.82 },
            { opacity: 0, transform: 'translateY(0)' },
          ],
          { duration: 1200, easing: cssEase(EASE.strike) },
        )
      }),
    [bridge.bus],
  )

  const levelName = (s: Sev) => t.levels[s]
  const log = state.log.slice(0, 4)

  return (
    <div className="flex h-full min-w-0 flex-col p-4">
      <p className={eyebrow}>{t.bridgeEyebrow}</p>
      <div className="relative mt-2.5 rounded-card border border-line-strong bg-surface p-3 shadow-plate">
        <span
          ref={ring}
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[3px] rounded-[19px] border-2 border-ink opacity-0"
        />
        <span
          ref={verdict}
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 right-3 z-10 whitespace-nowrap rounded-[4px] bg-ink px-1.5 py-[3px] font-mono text-[10px] font-semibold leading-none tracking-[0.06em] text-white opacity-0"
        />
        <div className="flex items-start justify-between gap-2">
          <p id={titleId} className="min-w-0 pt-[3px] text-ui font-semibold text-ink">
            {t.ruleTitle}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={state.ruleOn}
            aria-labelledby={titleId}
            onClick={() => act.setRule(!state.ruleOn)}
            className="-mr-1.5 -mt-1 inline-flex min-h-11 min-w-11 flex-none cursor-pointer flex-col items-center justify-center gap-1 rounded-btn px-1.5 pointer-fine:min-h-9"
          >
            <span
              aria-hidden="true"
              className={`relative h-5 w-9 flex-none rounded-full border ${state.ruleOn ? 'border-ink bg-ink' : 'border-control bg-surface-2'}`}
            >
              <span
                className={`absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-surface shadow-plate transition-transform duration-150 ease-out-soft ${state.ruleOn ? 'translate-x-[18px]' : 'translate-x-[2px] ring-1 ring-control'}`}
              />
            </span>
            <span aria-hidden="true" className="font-mono text-[9.5px] uppercase leading-none tracking-[0.1em] text-ink-2">
              {state.ruleOn ? t.ruleOn : t.ruleOff}
            </span>
          </button>
        </div>
        <div className={`mt-3 flex items-center justify-between gap-2 ${compact ? 'flex-wrap' : ''}`}>
          <span className="font-mono text-label uppercase text-faint">{t.severity}</span>
          {/* La selección va en ink (no brand): en el hero el rojo queda para CTA, alarma y la WO (§4.4.6).
              En táctil cada opción mide 44 px de alto (§10.9), también en tablet. */}
          <div
            className={`[&_[role=radio]>span.absolute]:bg-ink pointer-coarse:[&_[role=radio]]:min-h-11 ${compact ? 'w-full' : ''}`}
          >
            <Segmented<`${Sev}`>
              value={String(state.minSev) as `${Sev}`}
              onChange={(v) => act.setMinSev(Number(v) as Sev)}
              label={t.severityGroup}
              size={compact ? 'md' : 'sm'}
              className={compact ? 'w-full' : ''}
              options={SEVS.map((s) => ({
                value: String(s) as `${Sev}`,
                label: (
                  <>
                    <span aria-hidden="true" className="font-mono tnum">
                      {s}
                    </span>
                    <span className="sr-only">{`${s} · ${levelName(s)}`}</span>
                  </>
                ),
              }))}
            />
          </div>
        </div>
        <p className="mt-1.5 font-mono text-[11px] text-ink-2 tnum">
          ≥ {state.minSev} · {levelName(state.minSev)}
        </p>
        <p className="mt-2 text-[12px] leading-[1.35] text-muted">
          <span className="font-medium text-ink-2">{t.shipsOff}</span> {t.nextAlarm}
        </p>
      </div>
      <span className="mt-3 inline-flex min-h-8 max-w-full items-center self-start rounded-full border border-line-strong bg-surface px-2.5 py-1 font-mono text-[10.5px] leading-tight text-ink-2">
        {t.noDup}
      </span>
      <DimensionLine className="mt-3 -mx-1" label={<span className="text-[10.5px]">{t.cycle}</span>} />
      <ol
        aria-label={t.logLabel}
        className="mt-3 min-h-[60px] flex-1 overflow-hidden border-t border-line pt-1.5 font-mono text-[10.5px] leading-[1.35]"
        style={{ maskImage: 'linear-gradient(to bottom, black calc(100% - 14px), transparent)' }}
      >
        {log.map((e) => (
          <m.li
            key={e.id}
            initial={reduced ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.12, ease: EASE.strike }}
            className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 py-[3px]"
          >
            <span className="text-faint tnum">{logTime(e.at)}</span>
            <span className={LOG_TONE[e.kind]}>{logLine(t, e)}</span>
          </m.li>
        ))}
      </ol>
    </div>
  )
}
