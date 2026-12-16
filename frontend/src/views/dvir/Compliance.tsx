// Pestaña Compliance (4.1): los paneles de la página DVIR de antes, con los
// números de siempre: "Top missing", la dona de % SAFE del mes y la
// tendencia. Salen de los reportes diarios (Daily reports); sin reportes, el
// estado vacío lo explica y manda a los DVIR de la app (pestaña DVIRs).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  getTrends, missingDrivers, monthSummary, recentBlocks,
} from '../../api'
import { Btn, PanelState, RefreshButton } from '../../components/cockpit'
import DriverModal from '../../components/DriverModal'
import MissingDrivers from '../../components/MissingDrivers'
import SafeDonut from '../../components/SafeDonut'
import TrendsChart from '../../components/TrendsChart'

export function Compliance({ onShowDaily, onShowDvirs }: {
  onShowDaily: () => void
  onShowDvirs: () => void
}) {
  const [driverModal, setDriverModal] = useState<string | null>(null)
  // La misma clave que Daily reports (orden por fecha de carga).
  const recentQ = useQuery({
    queryKey: ['recent-blocks', 'created_at'], queryFn: () => recentBlocks('created_at'),
  })
  const missingQ = useQuery({ queryKey: ['missing-drivers'], queryFn: missingDrivers })
  const summaryQ = useQuery({ queryKey: ['month-summary'], queryFn: monthSummary })
  const trendsQ = useQuery({ queryKey: ['trends'], queryFn: getTrends })

  const refresh = () => Promise.all([
    recentQ.refetch(), missingQ.refetch(), summaryQ.refetch(), trendsQ.refetch(),
  ])

  if (recentQ.isPending || recentQ.isError) {
    return (
      <section className="ck-panel dvx-panel" aria-label="Compliance">
        <PanelState status={recentQ.isPending ? 'loading' : 'error'} what="compliance"
          rows={5} error={recentQ.error} onRetry={() => { void recentQ.refetch() }} />
      </section>
    )
  }

  if ((recentQ.data ?? []).length === 0) {
    return (
      <div className="fx-empty dvx-empty">
        <p className="fx-empty-title">No daily reports yet</p>
        <p className="fx-empty-body">
          Compliance (missing DVIRs, % SAFE and the monthly trend) is measured
          on the daily reports you import from your ELD or create from files.
          DVIRs your drivers sign in the Rigsmith app are in the DVIRs tab.
        </p>
        <div className="dvx-empty-actions">
          <Btn kind="ink" onClick={onShowDaily}>Go to Daily reports</Btn>
          <Btn onClick={onShowDvirs}>View DVIRs</Btn>
        </div>
      </div>
    )
  }

  const summary = summaryQ.data
  return (
    <div className="dvx-comp">
      <div className="dvx-toolbar">
        <p className="fx-note">
          From your daily reports (ELD imports and files). DVIRs signed in the
          Rigsmith app are in the DVIRs tab.
        </p>
        <RefreshButton onRefresh={refresh} />
      </div>
      <div className="dvx-comp-grid">
        <section className="ck-panel dvx-panel" aria-labelledby="dvx-missing-h">
          <div className="ck-panel-head">
            <h2 className="ck-h2" id="dvx-missing-h">Top missing DVIR this month</h2>
          </div>
          <div className="ck-panel-body dvx-legacy">
            <PanelState status={missingQ.isPending ? 'loading' : missingQ.isError ? 'error' : 'ready'}
              what="missing DVIRs" rows={5} error={missingQ.error}
              onRetry={() => { void missingQ.refetch() }}>
              {missingQ.data && <MissingDrivers data={missingQ.data} onSelect={setDriverModal} />}
            </PanelState>
          </div>
        </section>

        <section className="ck-panel dvx-panel" aria-labelledby="dvx-safe-h">
          <div className="ck-panel-head">
            <h2 className="ck-h2" id="dvx-safe-h">Fleet SAFE this month</h2>
          </div>
          <div className="ck-panel-body dvx-legacy">
            <PanelState status={summaryQ.isPending ? 'loading' : summaryQ.isError ? 'error' : 'ready'}
              what="the monthly summary" rows={4} error={summaryQ.error}
              onRetry={() => { void summaryQ.refetch() }}>
              {summary && (
                <SafeDonut pct={summary.fleet_safe_pct}
                  caption={summary.month ? `${summary.n_blocks}-day average` : ''} />
              )}
            </PanelState>
          </div>
        </section>

        <section className="ck-panel dvx-panel dvx-comp-wide" aria-labelledby="dvx-trend-h">
          <div className="ck-panel-head">
            <h2 className="ck-h2" id="dvx-trend-h">Monthly trend</h2>
            <span className="ck-faint dvx-head-sub">Incidents per day (NO DVIR + Unsafe)</span>
          </div>
          <div className="ck-panel-body dvx-legacy">
            <PanelState status={trendsQ.isPending ? 'loading' : trendsQ.isError ? 'error' : 'ready'}
              what="the trend" rows={4} error={trendsQ.error}
              onRetry={() => { void trendsQ.refetch() }}>
              {trendsQ.data && <TrendsChart points={trendsQ.data.points} />}
            </PanelState>
          </div>
        </section>
      </div>

      {driverModal && (
        <DriverModal name={driverModal} onClose={() => setDriverModal(null)} />
      )}
    </div>
  )
}
