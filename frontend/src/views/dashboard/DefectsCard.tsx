// Hueco B (§4.4.2 y la sección 6 de la fusión DVIR + walkaround): los
// defectos abiertos cuya unidad no tiene una OT viva de origen defect, del más
// viejo al más nuevo, con el talón punteado "+ WO" que la crea en un clic.
// El origen (App o ELD) no parte la tarjeta. Funciona sin cold_chain.
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createWorkOrder } from '../../api'
import { longDate } from '../../appDefects'
import { fmtInt, plural } from '../../cockpit/format'
import { useNav } from '../../cockpit/nav'
import { fmtAgeDays } from '../../cockpit/time'
import { woNo } from '../../cockpit/wo'
import { Btn, Icon, MetricLabel } from '../../components/cockpit'
import { usePerms } from '../../perms'
import { notifyErr, toast } from '../../toast'
import { SplitBar, type SplitSeg } from './SplitBar'
import { SECTION, announce, focusEl, titleId } from './dashData'
import {
  defectWoBody, fetchLiveWos, liveDefectWoFor, type DefectIntake, type DefectRow,
} from './defectIntake'

const TITLE = titleId(SECTION.defects)
const LIST_ID = 'dsh-defects-list'
const MAX_ROWS = 5
const NARROW_ROWS = 3
const PARTIAL_NOTE = 'Some defects couldn’t be loaded.'

/** La edad para lectores de pantalla: ", first reported 3 days ago". */
function spokenAge(days: number | null): string {
  if (days == null) return ', no report date'
  return days <= 0 ? ', first reported today' : `, first reported ${plural(days, 'day')} ago`
}

/** El chevron de "Show more" (Icon no lo trae: pedido a base). */
function ChevronDown() {
  return (
    <svg className="fx-ico" width={16} height={16} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

type DefectsCardProps = {
  intake: DefectIntake
  onOpenWo: (woId: number, el?: HTMLElement | null) => void
}

export function DefectsCard({ intake, onOpenWo }: DefectsCardProps) {
  const qc = useQueryClient()
  const nav = useNav()
  const { can } = usePerms()
  const canCreate = can('maint.edit')
  const [busy, setBusy] = useState<string | null>(null)
  const [all, setAll] = useState(false)

  // El título recibe el foco cuando no quedan filas (no entra en el orden de Tab).
  useEffect(() => { document.getElementById(TITLE)?.setAttribute('tabindex', '-1') }, [])

  const { state, rows, buckets } = intake
  const n = rows.length
  const shown = rows.slice(0, MAX_ROWS)
  const hiddenNarrow = Math.max(0, shown.length - NARROW_ROWS)
  // La columna ×N solo existe si alguna fila visible la usa (así las edades se alinean).
  const hasReps = shown.some((r) => r.reports > 1)

  const focusAfterCreate = (nextKey: string | null) => {
    // Espera a que la lista se vuelva a pintar sin las filas de la unidad.
    requestAnimationFrame(() => {
      const card = document.getElementById(SECTION.defects)
      const next = nextKey
        ? card?.querySelector<HTMLElement>(`[data-key="${CSS.escape(nextKey)}"] .dsh-hz-stub`)
        : null
      if (!focusEl(next)) focusEl(document.getElementById(TITLE))
    })
  }

  const create = async (row: DefectRow, el: HTMLElement) => {
    if (busy) return
    // La regla es por unidad: con la OT nueva salen todas las filas de la
    // unidad, así que el foco va a la fila siguiente de OTRA unidad.
    const at = rows.findIndex((r) => r.key === row.key)
    const next = rows.slice(at + 1).find((r) => r.unitKey !== row.unitKey)
      ?? rows.slice(0, Math.max(0, at)).reverse().find((r) => r.unitKey !== row.unitKey)
    const others = rows.filter((r) => r.key !== row.key && r.unitKey === row.unitKey).length
    setBusy(row.key)
    try {
      // Si otra persona (u otra pestaña) ya abrió una OT de defecto para la
      // unidad, no se duplica: se abre esa.
      const live = await fetchLiveWos()
      const existing = liveDefectWoFor(row.unit, [...live.wos, ...intake.wos])
      if (existing) {
        const msg = `${row.unit} already has an open defect work order: WO #${woNo(existing)}.`
        toast(msg)
        announce(msg)
        void qc.invalidateQueries({ queryKey: ['workorders'] })
        onOpenWo(existing.id, el)
        return
      }
      const wo = await createWorkOrder(defectWoBody(row.defect))
      // Las otras filas de la unidad también salen: se dice, para que nadie
      // crea que se perdieron.
      const msg = `WO #${woNo(wo)} opened for ${row.unit}.` + (others === 1
        ? ` ${row.unit}’s other defect also left this list.`
        : others > 1 ? ` ${row.unit}’s ${fmtInt(others)} other defects also left this list.` : '')
      toast.success(msg, { action: { label: 'Open', onClick: () => onOpenWo(wo.id) } })
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['workorders'] }),
        qc.invalidateQueries({ queryKey: ['defect-intake'] }),
      ])
      announce(msg)
      focusAfterCreate(next?.key ?? null)
    } catch (e) {
      notifyErr('Couldn’t create the work order', e)
    } finally {
      setBusy(null)
    }
  }

  let body
  if (state === 'loading') {
    body = (
      <>
        <div className="fx-metric-row dsh-hz-row">
          <span className="ck-skel ck-skel--value dsh-skel-v" />
        </div>
        <span className="ck-skel ck-skel--sub dsh-skel-ctx" />
        <div className="dsh-hz-tks dsh-hz-tks--skel" aria-hidden="true">
          <span className="ck-skel-row" />
          <span className="ck-skel-row" />
          <span className="ck-skel-row" />
        </div>
      </>
    )
  } else if (state === 'error') {
    body = (
      <>
        <div className="fx-metric-row dsh-hz-row">
          <p className="fx-metric-value">—</p>
        </div>
        <p className="fx-metric-context">Couldn’t load defects.</p>
        <div className="dsh-retry">
          <Btn kind="quiet" size="sm" onClick={intake.refetch}>Try again</Btn>
        </div>
      </>
    )
  } else if (n === 0) {
    body = (
      <>
        <div className="fx-metric-row dsh-hz-row">
          <p className="fx-metric-value">0<span className="sr-only"> defects without a work order</span></p>
        </div>
        <p className="fx-metric-context">Every reported defect has a work order.</p>
        {/* Sin el ELD, "todos tienen OT" puede no ser cierto: se avisa. */}
        {intake.partial && (
          <div className="dsh-hz-notes">
            <p className="fx-note fx-note--warn dsh-note">{PARTIAL_NOTE}</p>
          </div>
        )}
        <div className="fx-metric-foot">
          <span />
          <button type="button" className="fx-link-quiet dsh-foot-link" onClick={() => nav.navigate('defectos')}>
            Open Defects
          </button>
        </div>
      </>
    )
  } else {
    const segs: SplitSeg[] = [
      { key: 'over3', value: buckets.over3, label: 'Over 3 d', tone: 'm1' },
      { key: 'd1to3', value: buckets.d1to3, label: '1–3 d', tone: 'm2' },
      { key: 'today', value: buckets.today, label: 'Today', tone: 'hollow' },
    ]
    const barLabel = [
      `${fmtInt(buckets.over3)} over 3 days`,
      `${fmtInt(buckets.d1to3)} 1 to 3 days`,
      `${fmtInt(buckets.today)} today`,
      ...(buckets.undated ? [`${fmtInt(buckets.undated)} undated`] : []),
    ].join(', ')
    body = (
      <>
        <div className="fx-metric-row dsh-hz-row">
          <p className="fx-metric-value">
            {fmtInt(n)}<span className="sr-only"> {n === 1 ? 'defect' : 'defects'} without a work order</span>
          </p>
          {n - buckets.undated > 0 && (
            <SplitBar
              segments={segs}
              label={barLabel}
              extra={buckets.undated ? `+${fmtInt(buckets.undated)} undated` : undefined}
            />
          )}
        </div>
        {/* "View all" va en la línea de contexto (no en un pie propio): la tarjeta
            no crece una línea y la fila 2 del bento entra a 1024. */}
        <div className="dsh-hz-ctx">
          <p className="fx-metric-context">
            On {plural(intake.units, 'unit')}
            {intake.oldest != null && <> · oldest {fmtAgeDays(intake.oldest)}</>}
          </p>
          {n > MAX_ROWS && (
            // Defects no tiene todavía el filtro "Without WO" (E3): abre los
            // abiertos, así que el enlace no promete la misma cifra.
            <button
              type="button"
              className="fx-link-quiet dsh-hz-all"
              aria-label="See all in Defects: open defects"
              onClick={() => nav.navigate('defectos', { kind: 'defects-open' })}
            >
              See all in Defects
            </button>
          )}
        </div>
        <ol
          id={LIST_ID}
          className={'dsh-hz-tks' + (all ? ' is-all' : '') + (hasReps ? ' has-reps' : '')}
          aria-label="Defects without a work order, oldest first"
        >
          {shown.map((r) => {
            const isBusy = busy === r.key
            return (
              <li key={r.key} data-key={r.key} className={'dsh-hz-tk' + (canCreate ? '' : ' is-ro')}>
                <span className="dsh-hz-tk-unit">{r.unit || '—'}</span>
                {/* Sin ícono ni chip de origen por fila: la tarjeta no parte por origen. */}
                <span className="dsh-hz-tk-text" title={r.short !== r.text ? r.text : undefined}>
                  {r.short}
                </span>
                <span className="dsh-hz-tk-age" title={r.firstDay ? `First reported ${longDate(r.firstDay)}` : undefined}>
                  <span aria-hidden="true">{r.days == null ? '—' : fmtAgeDays(r.days)}</span>
                  <span className="sr-only">{spokenAge(r.days)}</span>
                </span>
                {hasReps && (
                  <span className="dsh-hz-tk-reps">
                    {r.reports > 1 && (
                      <>
                        <span aria-hidden="true" title={`Reported ${r.reports} times`}>×{fmtInt(r.reports)}</span>
                        <span className="sr-only">, reported {fmtInt(r.reports)} times</span>
                      </>
                    )}
                  </span>
                )}
                {canCreate && (
                  <button
                    type="button"
                    className="dsh-hz-stub"
                    data-tip="Create work order"
                    data-tip-pos="top"
                    aria-label={`Create work order for ${r.unit}: ${r.text}`}
                    aria-busy={isBusy || undefined}
                    aria-disabled={busy != null || undefined}
                    onClick={(e) => { void create(r, e.currentTarget) }}
                  >
                    {isBusy ? <span>Creating…</span> : <><Icon name="plus" size={16} /><span>WO</span></>}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
        {hiddenNarrow > 0 && (
          <button
            type="button"
            className="dsh-hz-more"
            aria-expanded={all}
            aria-controls={LIST_ID}
            onClick={() => setAll((v) => !v)}
          >
            <span>{all ? 'Show fewer' : `Show ${hiddenNarrow} more`}</span>
            <ChevronDown />
          </button>
        )}
        {(intake.partial || intake.truncated) && (
          <div className="dsh-hz-notes">
            {intake.partial && <p className="fx-note fx-note--warn dsh-note">{PARTIAL_NOTE}</p>}
            {intake.truncated && <p className="dsh-note-small">Matched against the latest 200 work orders.</p>}
          </div>
        )}
      </>
    )
  }

  return (
    <article
      className="fx-tile dsh-slot dsh-hz"
      id={SECTION.defects}
      aria-labelledby={TITLE}
      aria-busy={state === 'loading' || undefined}
    >
      <div className="dsh-hz-head">
        <MetricLabel icon="defects" id={TITLE}>Defects without a work order</MetricLabel>
      </div>
      {body}
    </article>
  )
}
