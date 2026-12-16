// Las pestañas de la página DVIR (4.1) y los ids que unen cada pestaña con
// su panel. Aparte de DvirTabs.tsx: un módulo con componentes solo exporta
// componentes (así el refresco en caliente de Vite sigue funcionando).
import type { DvirTab } from '../../cockpit/nav'

export const DVIR_TABS: { id: DvirTab; label: string }[] = [
  { id: 'dvirs', label: 'DVIRs' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'daily', label: 'Daily reports' },
  { id: 'form', label: 'Form' },
]

export const tabId = (base: string, t: DvirTab) => `${base}-tab-${t}`
export const panelId = (base: string) => `${base}-panel`
