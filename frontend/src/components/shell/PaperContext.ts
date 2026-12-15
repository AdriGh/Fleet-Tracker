// Papel cuadriculado del fondo (§1.5 del spec): base expone cómo correr la
// grilla en vertical. App aplica el valor como `--grid-y` en línea sobre
// `.main-area` (fusion.css lo usa en `background-position`).
//
// Opcional: el Dashboard puede ajustarla para que ninguna línea mayor cruce
// el subtítulo ni el título de Shop floor (como `snapGrid` en la maqueta).
import { createContext, useContext, useEffect } from 'react'

export type PaperApi = {
  /** Corrimiento vertical de la grilla en px, o null para volver al default (-1 px). */
  setGridY: (px: number | null) => void
}

export const PaperContext = createContext<PaperApi>({ setGridY: () => {} })

export function usePaper(): PaperApi {
  return useContext(PaperContext)
}

/** Fija `--grid-y` mientras el componente está montado; al desmontarse vuelve al default. */
export function useGridY(px: number | null): void {
  const { setGridY } = usePaper()
  useEffect(() => {
    setGridY(px)
    return () => setGridY(null)
  }, [px, setGridY])
}
