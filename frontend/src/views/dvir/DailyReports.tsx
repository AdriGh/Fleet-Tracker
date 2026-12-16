// Pestaña Daily reports (4.1, V1): la página DVIR de antes, completa. Los
// reportes por empresa y día, "Create DVIR Report" (archivos), "Import from
// ELD", la vista previa, "Copy day", el Excel y el borrado. Import y la
// papelera solo con fleet.edit (el backend da 403 al resto); crear desde
// archivos queda para cualquiera, como hoy.
import { useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteBlock, getBlock, recentBlocks,
  type BlockDetail, type RecentBlock, type RecentSort,
} from '../../api'
import { copyBlock } from '../../clipboard'
import { notifyErr, notifyOk } from '../../toast'
import { usePerms } from '../../perms'
import CreateReportModal from '../../components/CreateReportModal'
import EldPreviewModal from '../../components/EldPreviewModal'
import PreviewTable from '../../components/PreviewTable'
import RecentBlocks from '../../components/RecentBlocks'
import {
  Btn, ConfirmDialog, Icon, PanelState, RefreshButton,
} from '../../components/cockpit'

// V1: "Recent DVIRs" pasó a llamarse "Daily reports". La nota se ve hasta
// que la persona la cierra (en este navegador).
const NOTE_KEY = 'dvx-daily-renamed-seen'

const ImportIcon = (
  <svg className="fx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
  </svg>
)
const CopyIcon = (
  <svg className="fx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>
)

export function DailyReports() {
  const qc = useQueryClient()
  const { can } = usePerms()
  const canFleet = can('fleet.edit')
  const [sort, setSort] = useState<RecentSort>('created_at')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [eldOpen, setEldOpen] = useState(false)
  const [toDelete, setToDelete] = useState<RecentBlock | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [noteSeen, setNoteSeen] = useState(() => localStorage.getItem(NOTE_KEY) === '1')

  const recentQ = useQuery({
    queryKey: ['recent-blocks', sort],
    queryFn: () => recentBlocks(sort),
    placeholderData: keepPreviousData,
  })
  const blockQ = useQuery({
    queryKey: ['block', selectedId],
    queryFn: () => getBlock(selectedId as number),
    enabled: selectedId != null,
  })
  const selected: BlockDetail | null = selectedId != null ? (blockQ.data ?? null) : null
  const blocks = recentQ.data ?? []

  const invalidateCompliance = () => {
    void qc.invalidateQueries({ queryKey: ['missing-drivers'] })
    void qc.invalidateQueries({ queryKey: ['month-summary'] })
    void qc.invalidateQueries({ queryKey: ['trends'] })
  }

  async function handleCreated() {
    setSort('created_at')
    invalidateCompliance()
    try {
      const r = await recentBlocks('created_at')
      qc.setQueryData(['recent-blocks', 'created_at'], r)
      void qc.invalidateQueries({ queryKey: ['recent-blocks'] })
      if (r[0]) setSelectedId(r[0].id)
    } catch {
      void qc.invalidateQueries({ queryKey: ['recent-blocks'] })
    }
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    try {
      await deleteBlock(toDelete.id)
      if (selectedId === toDelete.id) setSelectedId(null)
      void qc.invalidateQueries({ queryKey: ['recent-blocks'] })
      invalidateCompliance()
      notifyOk('Report deleted', `${toDelete.company} · ${toDelete.date_label}`)
      setToDelete(null)
    } catch (e) {
      notifyErr('Could not delete the report', e)
    } finally {
      setDeleting(false)
    }
  }

  const [copied, setCopied] = useState(false)
  async function copyDay() {
    if (!selected) return
    try {
      await copyBlock(selected.columns, selected.groups, selected.date_label)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      notifyOk('Day copied to clipboard')
    } catch (e) {
      notifyErr('Could not copy', e)
    }
  }

  const listStatus = recentQ.isPending ? 'loading'
    : recentQ.isError && !recentQ.data ? 'error'
      : blocks.length === 0 ? 'empty' : 'ready'

  return (
    <div className="dvx-daily">
      {!noteSeen && (
        <div className="fx-note dvx-note" role="note">
          <p>
            <b>“Recent DVIRs” is now called Daily reports.</b> Same reports by
            company and day, same Excel. The DVIRs your drivers sign in the
            Rigsmith app are in the DVIRs tab.
          </p>
          <Btn kind="quiet" onClick={() => {
            localStorage.setItem(NOTE_KEY, '1')
            setNoteSeen(true)
          }}>
            Got it
          </Btn>
        </div>
      )}

      <div className="dvx-toolbar">
        <p className="fx-note">One report per company and day, from your ELD or from files.</p>
        <span className="dvx-toolbar-actions">
          <RefreshButton onRefresh={() => Promise.all([
            recentQ.refetch(), selectedId != null ? blockQ.refetch() : null,
          ])} />
          {canFleet && (
            <Btn icon={ImportIcon} onClick={() => setEldOpen(true)}
              title="Import DVIRs and activity for one day from your ELD (beta)">
              Import from ELD
            </Btn>
          )}
          <Btn kind="ink" icon={<Icon name="plus" size={18} />} onClick={() => setCreateOpen(true)}>
            Create DVIR Report
          </Btn>
        </span>
      </div>

      {recentQ.isError && recentQ.data && (
        <p className="fx-note fx-note--warn" role="status">
          Couldn’t refresh the reports. Showing what was loaded before.
        </p>
      )}

      <section className="ck-panel dvx-panel" aria-labelledby="dvx-daily-h">
        <div className="ck-panel-head">
          <h2 className="ck-h2" id="dvx-daily-h">Daily reports</h2>
          <span className="ck-faint dvx-head-sub">Sort by any metric</span>
        </div>
        <PanelState status={listStatus} what="daily reports" rows={6} error={recentQ.error}
          onRetry={() => { void recentQ.refetch() }}
          empty={{
            title: 'No daily reports yet',
            body: canFleet
              ? 'Create the first one from files with “Create DVIR Report”, or import a day with “Import from ELD”.'
              : 'Create the first one from files with “Create DVIR Report”.',
          }}>
          <RecentBlocks blocks={blocks} sort={sort} onSort={setSort}
            onSelect={setSelectedId} onDelete={setToDelete}
            selectedId={selectedId} canDelete={canFleet} />
        </PanelState>
      </section>

      <section className="ck-panel dvx-panel" aria-labelledby="dvx-prev-h">
        <div className="ck-panel-head">
          <h2 className="ck-h2" id="dvx-prev-h">Preview</h2>
          {selected && (
            <>
              <span className="ck-faint dvx-head-sub">
                {selected.company} · {selected.date_label}
              </span>
              <span className="dvx-head-end">
                <Btn icon={CopyIcon} onClick={copyDay}>
                  {copied ? 'Copied' : 'Copy day'}
                </Btn>
              </span>
            </>
          )}
        </div>
        <div className="ck-panel-body dvx-legacy">
          {selectedId == null ? (
            <p className="fx-note">Choose a day in Daily reports to see its report here.</p>
          ) : (
            <PanelState status={blockQ.isPending ? 'loading' : blockQ.isError ? 'error' : 'ready'}
              what="this report" rows={6} error={blockQ.error}
              onRetry={() => { void blockQ.refetch() }}>
              {selected && (
                <PreviewTable columns={selected.columns} groups={selected.groups}
                  dateLabel={selected.date_label} />
              )}
            </PanelState>
          )}
        </div>
      </section>

      {createOpen && (
        <CreateReportModal onClose={() => setCreateOpen(false)} onCreated={handleCreated} />
      )}
      {eldOpen && (
        <EldPreviewModal onClose={() => setEldOpen(false)} onImported={handleCreated} />
      )}
      <ConfirmDialog
        open={toDelete != null}
        className="dvx-modal"
        title="Delete this daily report?"
        body={toDelete && (
          <p>
            <b>{toDelete.company} · {toDelete.date_label}</b> leaves Daily
            reports and the compliance numbers. This can’t be undone.
          </p>
        )}
        confirmLabel="Delete report"
        cancelLabel="Keep it"
        tone="danger"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
