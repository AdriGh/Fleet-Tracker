// Navegación entre pantallas con un "intent" opcional (§2.9). App provee el
// contexto; la pantalla destino lee el intent en el inicializador de
// useState y llama consumeIntent() en un useEffect(() => …, []), así un
// remontaje (p. ej. al cerrar UnitProfile) no lo vuelve a aplicar.
//
// Fase 3 de la fusión DVIR + walkaround: Walkaround y Driver Workflows son
// parte de DVIR. navigate('walkaround') y navigate('workflows') siguen
// funcionando (guías, onboarding, la `section` del backend): App los traduce a
// DVIR con 'dvir-new' y con 'dvir-tab' en Form.
//
// Salir con trabajo sin guardar: New DVIR a mitad de una corrida y el editor
// de Form con cambios ponen un guard (setLeaveGuard). Mientras está, navegar
// a otra sección, abrir el perfil de una unidad o volver a DVIR desde el menú
// pregunta primero (confirmLeave), y el navegador avisa al cerrar o recargar.
import { createContext, useContext } from 'react'
import type { WoStatus } from '../api'

/** Las pestañas de la página DVIR. */
export type DvirTab = 'dvirs' | 'compliance' | 'daily' | 'form'

export type NavIntent =
  | { kind: 'wo-filter'; origin?: 'reefer'; waiting?: boolean; status?: WoStatus }
  | { kind: 'reefer-unit'; unit: string }
  | { kind: 'wo-open'; id: number }          // paleta → Work Orders: abre el WoDrawer de esa WO
  | { kind: 'defects-unit'; unit: string }   // New DVIR → Defects, filtrado por esa unidad
  | { kind: 'defects-open' }                 // Dashboard → Defects: los abiertos, en la ventana más larga
  | { kind: 'dvir-new' }                     // DVIR: arranca New DVIR (alias de 'walkaround')
  | { kind: 'dvir-tab'; tab: DvirTab; unit?: string } // DVIR en esa pestaña ('form' = alias de 'workflows');
                                             // con `unit`, DVIRs filtrada por esa unidad (perfil)

/** Lo que se pregunta antes de dejar una pantalla con trabajo sin guardar. */
export interface LeaveGuard {
  title: string
  body: string
  confirmLabel: string
  cancelLabel: string
}

export interface NavApi {
  navigate: (section: string, intent?: NavIntent) => void
  openUnit: (unit: string) => void          // = setProfileUnit (UnitProfilePage encima)
  /** Abre el detalle de un DVIR (cajón ancho) sobre la pantalla actual. */
  openDvir: (id: number) => void
  intent: NavIntent | null
  consumeIntent: () => void
  /** Pone (o quita, con null) el guard de la pantalla actual. */
  setLeaveGuard: (guard: LeaveGuard | null) => void
  /** Corre `run` enseguida si no hay guard; si hay, pregunta primero. */
  confirmLeave: (run: () => void) => void
}

export const NavContext = createContext<NavApi>({
  navigate: () => {}, openUnit: () => {}, openDvir: () => {}, intent: null,
  consumeIntent: () => {}, setLeaveGuard: () => {}, confirmLeave: (run) => run(),
})

export const useNav = () => useContext(NavContext)

/** Las secciones viejas que ahora viven dentro de DVIR (7.3), y
 *  'dvir-daily' / 'dvir-compliance' (la guía del ELD y el buscador). DVIR sin
 *  intent (el menú) vuelve a la pestaña DVIRs, también desde New DVIR. */
export function navAlias(section: string, intent?: NavIntent): { section: string; intent?: NavIntent } {
  if (section === 'walkaround') return { section: 'dvir', intent: { kind: 'dvir-new' } }
  if (section === 'workflows') return { section: 'dvir', intent: { kind: 'dvir-tab', tab: 'form' } }
  if (section === 'dvir-daily') return { section: 'dvir', intent: { kind: 'dvir-tab', tab: 'daily' } }
  if (section === 'dvir-compliance') return { section: 'dvir', intent: { kind: 'dvir-tab', tab: 'compliance' } }
  if (section === 'dvir' && !intent) return { section, intent: { kind: 'dvir-tab', tab: 'dvirs' } }
  return { section, intent }
}
