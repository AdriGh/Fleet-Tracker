// Host de Modals dentro de un drawer de vaul modal (§2.6 de la spec).
// Un Drawer modal de Radix atrapa el foco, pone pointer-events:none en body
// y bloquea el scroll afuera: una Modal portaleada a body no recibiría foco
// ni clics. Con este contexto, Modal se portalea DENTRO de Drawer.Content.
import { createContext } from 'react'

export interface ModalHost {
  container: HTMLElement | null      // el elemento de Drawer.Content (callback ref → estado)
  register: () => () => void         // la Modal se anota al montarse; devuelve la baja
}

export const ModalHostContext = createContext<ModalHost | null>(null)
