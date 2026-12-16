// La página DVIR (fase 3 de la fusión DVIR + walkaround, 4.1): una sola
// función. Cabecera con "New DVIR" (solo con dvir.inspect) y cuatro
// pestañas: DVIRs (los de la app, uno por renglón), Compliance (los paneles
// de antes), Daily reports (la página DVIR de antes, completa) y Form (el
// editor del formulario, antes Driver Workflows).
//
// New DVIR corre a pantalla completa dentro de DVIR (4.2). Se llega con el
// botón, con navigate('walkaround') (alias) o con el intent 'dvir-new'; a
// Form, con navigate('workflows') o 'dvir-tab'. Los intents también se
// aplican con la página ya abierta (p. ej. desde el buscador).
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getSetupStatus, recentBlocks } from '../api'
import { Btn, Icon, PageHead } from '../components/cockpit'
import { useNav, type DvirTab, type NavIntent } from '../cockpit/nav'
import { usePerms } from '../perms'
import { Compliance } from './dvir/Compliance'
import { DailyReports } from './dvir/DailyReports'
import { DvirList } from './dvir/DvirList'
import { DvirTabs } from './dvir/DvirTabs'
import { DVIR_TABS, panelId, tabId } from './dvir/tabs'
import NewDvir from './dvir/NewDvir'
import WorkflowsPage from './WorkflowsPage'
import '../styles/dvir-f3.css'

const isDvirIntent = (i: NavIntent | null): i is Extract<NavIntent, { kind: 'dvir-new' | 'dvir-tab' }> =>
  i?.kind === 'dvir-new' || i?.kind === 'dvir-tab'

export default function DvirPage() {
  const { can } = usePerms()
  const canInspect = can('dvir.inspect')
  const { intent, consumeIntent, confirmLeave } = useNav()
  const idBase = useId().replace(/:/g, '')
  // Form con cambios sin guardar: cambiar de pestaña o arrancar New DVIR
  // pregunta primero (el guard lo pone el editor), y las flechas de las
  // pestañas solo mueven el foco.
  const [formDirty, setFormDirty] = useState(false)
  // Al salir de New DVIR el foco va a la pestaña DVIRs (el botón que se
  // tocó ya no existe).
  const refocusTab = useRef(false)

  const [tab, setTab] = useState<DvirTab>(() => (intent?.kind === 'dvir-tab' ? intent.tab : 'dvirs'))
  const [newDvir, setNewDvir] = useState(() => intent?.kind === 'dvir-new')
  // La unidad del intent (perfil → "All DVIRs for this unit"): la lista
  // se remonta con el filtro puesto.
  const [listUnit, setListUnit] = useState(() => (intent?.kind === 'dvir-tab' ? intent.unit ?? '' : ''))
  const [listKey, setListKey] = useState(0)
  // New DVIR pedido estando ahí (el buscador, también tras "Leave without
  // submitting") arranca de cero; Form con cambios, tras "Discard changes",
  // vuelve a lo guardado. Si no, la corrida o los cambios seguían en
  // pantalla sin el aviso.
  const [newKey, setNewKey] = useState(0)
  const [formKey, setFormKey] = useState(0)
  // Un intent que llega con la página ya abierta (el buscador, una guía) se
  // aplica durante el render, sin un frame de más. La pantalla pedida
  // empieza arriba, como si llegara desde otra sección (App solo vuelve
  // arriba al cambiar la sección o el perfil).
  const [seen, setSeen] = useState<NavIntent | null>(intent)
  const [toTop, setToTop] = useState(0)
  if (intent !== seen) {
    setSeen(intent)
    if (isDvirIntent(intent)) setToTop((n) => n + 1)
    if (intent?.kind === 'dvir-new') { setNewDvir(true); setNewKey((k) => k + 1) }
    if (intent?.kind === 'dvir-tab') {
      setTab(intent.tab); setNewDvir(false)
      setListUnit(intent.unit ?? ''); setListKey((k) => k + 1)
      if (intent.tab === 'form' && formDirty) setFormKey((k) => k + 1)
    }
  }
  useLayoutEffect(() => { if (toTop) window.scrollTo(0, 0) }, [toTop])
  useEffect(() => {
    if (isDvirIntent(intent)) consumeIntent()
  }, [intent, consumeIntent])
  useEffect(() => {
    if (newDvir || !refocusTab.current) return
    refocusTab.current = false
    document.getElementById(tabId(idBase, tab))?.focus()
  }, [newDvir, tab, idBase])

  // "DVIRs from your ELD are listed by day in Daily reports" (hasta E2): si
  // la org tiene reportes diarios o un ELD conectado (la demo cuenta).
  const blocksQ = useQuery({
    queryKey: ['recent-blocks', 'created_at'], queryFn: () => recentBlocks('created_at'),
    enabled: tab === 'dvirs' && !newDvir,
  })
  const setupQ = useQuery({
    queryKey: ['setup-status'], queryFn: getSetupStatus,
    enabled: tab === 'dvirs' && !newDvir, staleTime: 5 * 60_000,
  })
  const eldLine = (blocksQ.data?.length ?? 0) > 0
    || !!setupQ.data?.steps.find((s) => s.key === 'eld')?.done

  if (newDvir) {
    return (
      <NewDvir key={newKey}
        onExit={() => { refocusTab.current = true; setNewDvir(false); setTab('dvirs') }}
        onShowForm={() => { refocusTab.current = true; setNewDvir(false); setTab('form') }}
      />
    )
  }

  const startNew = canInspect ? () => confirmLeave(() => setNewDvir(true)) : undefined
  const changeTab = (t: DvirTab) => { if (t !== tab) confirmLeave(() => setTab(t)) }
  // Los enlaces que cambian de pestaña (la nota del ELD, el vacío de
  // Compliance) no están en la pestaña nueva: el foco va a su pestaña.
  const showTab = (t: DvirTab) => { refocusTab.current = true; setTab(t) }
  const tabLabel = DVIR_TABS.find((t) => t.id === tab)?.label ?? ''

  return (
    <div className="page page-wide fx-page dvx">
      <PageHead
        title="DVIR"
        sub="Inspections your drivers sign in the Rigsmith app."
        actions={canInspect ? (
          <Btn kind="ink" icon={<Icon name="plus" size={18} />} onClick={startNew}>
            New DVIR
          </Btn>
        ) : undefined}
      />
      <DvirTabs value={tab} onChange={changeTab} idBase={idBase} manual={formDirty} />
      <div role="tabpanel" id={panelId(idBase)} aria-labelledby={tabId(idBase, tab)}
        className="dvx-tabpanel" data-tab={tab} aria-label={tabLabel ? undefined : 'DVIR'}>
        {tab === 'dvirs' && (
          <DvirList key={listKey} initialUnit={listUnit || undefined} eldLine={eldLine}
            onShowDaily={() => showTab('daily')} onNew={startNew} />
        )}
        {tab === 'compliance' && (
          <Compliance onShowDaily={() => showTab('daily')} onShowDvirs={() => showTab('dvirs')} />
        )}
        {tab === 'daily' && <DailyReports />}
        {tab === 'form' && <WorkflowsPage key={formKey} onDirtyChange={setFormDirty} />}
      </div>
    </div>
  )
}
