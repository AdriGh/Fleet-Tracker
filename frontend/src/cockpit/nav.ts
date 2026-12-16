// Navegación entre pantallas con un "intent" opcional (§2.9). App provee el
// contexto; la pantalla destino lee el intent en el inicializador de
// useState y llama consumeIntent() en un useEffect(() => …, []), así un
// remontaje (p. ej. al cerrar UnitProfile) no lo vuelve a aplicar.
//
// Fase 3 de la fusión DVIR + walkaround: Walkaround y Driver Workflows son
// parte de DVIR. navigate('walkaround') y navigate('workflows') siguen
// funcionando (guías, onboarding, la `section` del backend): App los traduce a
// DVIR con 'dvir-new' y con 'dvir-tab' en Form.
import { createContext, useContext } from 'react'
import type { WoStatus } from '../api'

/** Las pestañas de la página DVIR. */
export type DvirTab = 'dvirs' | 'compliance' | 'daily' | 'form'

export type NavIntent =
  | { kind: 'wo-filter'; origin?: 'reefer'; waiting?: boolean; status?: WoStatus }
  | { kind: 'reefer-unit'; unit: string }
  | { kind: 'wo-open'; id: number }          // paleta → Work Orders: abre el WoDrawer de esa WO
  | { kind: 'defects-unit'; unit: string }   // New DVIR → Defects, filtrado por esa unidad
  | { kind: 'dvir-new' }                     // DVIR: arranca New DVIR (alias de 'walkaround')
  | { kind: 'dvir-tab'; tab: DvirTab; unit?: string } // DVIR en esa pestaña ('form' = alias de 'workflows');
                                             // con `unit`, DVIRs filtrada por esa unidad (perfil)

export interface NavApi {
  navigate: (section: string, intent?: NavIntent) => void
  openUnit: (unit: string) => void          // = setProfileUnit (UnitProfilePage encima)
  /** Abre el detalle de un DVIR (cajón ancho) sobre la pantalla actual. */
  openDvir: (id: number) => void
  intent: NavIntent | null
  consumeIntent: () => void
}

export const NavContext = createContext<NavApi>({
  navigate: () => {}, openUnit: () => {}, openDvir: () => {}, intent: null,
  consumeIntent: () => {},
})

export const useNav = () => useContext(NavContext)

/** Las secciones viejas que ahora viven dentro de DVIR (7.3), y
 *  'dvir-daily' (la guía del ELD: DVIR en Daily reports). */
export function navAlias(section: string, intent?: NavIntent): { section: string; intent?: NavIntent } {
  if (section === 'walkaround') return { section: 'dvir', intent: { kind: 'dvir-new' } }
  if (section === 'workflows') return { section: 'dvir', intent: { kind: 'dvir-tab', tab: 'form' } }
  if (section === 'dvir-daily') return { section: 'dvir', intent: { kind: 'dvir-tab', tab: 'daily' } }
  return { section, intent }
}
