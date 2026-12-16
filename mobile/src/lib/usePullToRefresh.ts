// Tirar para actualizar en My unit (iOS y Android; en web no hay gesto). Es
// la forma de ver ya lo que el taller acaba de cerrar sin salir de la
// pestaña. El indicador sigue mientras carga lo que se pidió al tirar y no
// aparece con las recargas solas (useRefreshOnReturn).
import { useCallback, useEffect, useState } from 'react'

/** `busy`: si algo de lo que recarga `refresh` sigue cargando. */
export function usePullToRefresh(refresh: () => void, busy: boolean):
  { refreshing: boolean; onRefresh: () => void } {
  const [pulled, setPulled] = useState(false)
  useEffect(() => {
    if (pulled && !busy) setPulled(false)
  }, [pulled, busy])
  const onRefresh = useCallback(() => {
    setPulled(true)
    refresh()
  }, [refresh])
  return { refreshing: pulled && busy, onRefresh }
}
