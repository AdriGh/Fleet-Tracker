// Navegación entre pantallas con un "intent" opcional (§2.9). App provee el
// contexto; la pantalla destino lee el intent en el inicializador de
// useState y llama consumeIntent() en un useEffect(() => …, []), así un
// remontaje (p. ej. al cerrar UnitProfile) no lo vuelve a aplicar.
import { createContext, useContext } from 'react'
import type { WoStatus } from '../api'

export type NavIntent =
  | { kind: 'wo-filter'; origin?: 'reefer'; waiting?: boolean; status?: WoStatus }
  | { kind: 'reefer-unit'; unit: string }
  | { kind: 'wo-open'; id: number }          // paleta → Work Orders: abre el WoDrawer de esa WO
  | { kind: 'defects-unit'; unit: string }   // walkaround → Defects, filtrado por esa unidad

export interface NavApi {
  navigate: (section: string, intent?: NavIntent) => void
  openUnit: (unit: string) => void          // = setProfileUnit (UnitProfilePage encima)
  intent: NavIntent | null
  consumeIntent: () => void
}

export const NavContext = createContext<NavApi>({
  navigate: () => {}, openUnit: () => {}, intent: null, consumeIntent: () => {},
})

export const useNav = () => useContext(NavContext)
